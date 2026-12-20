"""Windows portable-folder update transaction and startup acknowledgement."""
import ctypes
import datetime
import hashlib
import json
import logging
import os
from pathlib import Path, PurePosixPath, PureWindowsPath
import re
import secrets
import shutil
import stat
import subprocess
import sys
import tempfile
import time
import urllib.error
import urllib.request
import zipfile
import zlib
from contextlib import contextmanager
from update_versions import version_tuple

MARKER = ".tokie-desktop.json"
MAX_EXPANDED = 1024 * 1024 * 1024


class RangeUnavailable(Exception):
    """The release server does not support byte-range downloads."""


def file_hash(path):
    digest = hashlib.sha256()
    with path.open("rb") as stream:
        for chunk in iter(lambda: stream.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def validate_inventory(core):
    entries = core.get("entries")
    if not isinstance(entries, list) or not 0 < len(entries) <= 100000:
        raise RangeUnavailable("No portable file inventory")
    seen, total, validated = set(), 0, []
    for entry in entries:
        if not isinstance(entry, dict):
            raise ValueError("Invalid portable file inventory")
        name = entry.get("path", "")
        if not isinstance(name, str):
            raise ValueError("Invalid portable file path")
        parts = name.split("/")
        if (parts[0] != "TokieEditor" or len(parts) < 2 or "\\" in name
                or any(p in ("", ".", "..") or ":" in p or p.endswith((" ", "."))
                       or PureWindowsPath(p).is_reserved() for p in parts)):
            raise ValueError("Invalid portable file path")
        key = name.casefold()
        size, compressed, offset, method = (entry.get(k) for k in ("size", "compressedSize", "offset", "method"))
        digest = entry.get("sha256", "")
        if (key in seen or any(type(v) is not int or v < 0 for v in (size, compressed, offset))
                or size > 256 * 1024 * 1024 or compressed > 256 * 1024 * 1024
                or offset + compressed > core["size"] or method not in (0, 8)
                or not re.fullmatch(r"[0-9a-f]{64}", digest)):
            raise ValueError("Invalid portable file inventory")
        seen.add(key)
        total += size
        if total > MAX_EXPANDED:
            raise ValueError("Portable inventory exceeds limits")
        validated.append((entry, Path(*parts[1:])))
    return validated


def stage_portable_delta(core, installed, destination, version, open_url=None):
    """Reuse matching installed files and fetch changed ZIP members by byte range."""
    installed, destination = Path(installed).resolve(), Path(destination)
    prepared = []
    for entry, relative in validate_inventory(core):
        local = (installed / relative).resolve()
        reuse = (local.is_relative_to(installed) and local.is_file()
                 and local.stat().st_size == entry["size"] and file_hash(local) == entry["sha256"])
        prepared.append((entry, relative, local, reuse))
    if sum(not row[3] for row in prepared) > 32:
        raise RangeUnavailable("Full archive is more efficient")
    root = destination / "TokieEditor"
    for entry, relative, local, reuse in prepared:
        target = root / relative
        target.parent.mkdir(parents=True, exist_ok=True)
        if reuse:
            shutil.copyfile(local, target)
            if target.stat().st_size != entry["size"] or file_hash(target) != entry["sha256"]:
                raise ValueError("Installed file changed while copying")
        else:
            size, compressed, offset = entry["size"], entry["compressedSize"], entry["offset"]
            if compressed:
                request = urllib.request.Request(core["url"], headers={
                    "User-Agent": "TokieEditor-Updater", "Range": f"bytes={offset}-{offset + compressed - 1}"})
                try:
                    response = (open_url or urllib.request.urlopen)(request, timeout=30)
                except urllib.error.HTTPError as exc:
                    if exc.code in (400, 405, 416, 501):
                        raise RangeUnavailable("Server does not support ZIP ranges") from exc
                    raise
                with response:
                    if response.status != 206:
                        raise RangeUnavailable("Server does not support ranges")
                    expected = f"bytes {offset}-{offset + compressed - 1}/{core['size']}"
                    if response.headers.get("Content-Range") != expected:
                        raise ValueError("Invalid ZIP byte range")
                    data = response.read(compressed + 1)
                if len(data) != compressed:
                    raise ValueError("Incomplete ZIP byte range")
            else:
                data = b""
            if entry["method"] == 8:
                decoder = zlib.decompressobj(-15)
                data = decoder.decompress(data, size + 1)
                if not decoder.eof or decoder.unconsumed_tail or decoder.unused_data:
                    raise ValueError("Invalid compressed ZIP member")
            if len(data) != size or hashlib.sha256(data).hexdigest() != entry["sha256"]:
                raise ValueError("Portable file SHA-256 mismatch")
            target.write_bytes(data)
    marker = json.loads((root / MARKER).read_text(encoding="utf-8"))
    if marker != {"format": "onedir-v1", "version": version} or not (root / "TokieEditor.exe").is_file() or not (root / "_internal").is_dir():
        raise ValueError("Invalid portable application")
    return root


def stage_delta_bundle(core, installed, destination, version, archive):
    installed, root = Path(installed).resolve(), Path(destination) / "TokieEditor"
    with zipfile.ZipFile(archive) as bundle:
        names = bundle.namelist()
        if len(names) != len(set(names)):
            raise ValueError("Duplicate delta entries")
        metadata = json.loads(bundle.read("delta.json"))
        if metadata.get("version") != version or metadata.get("baseVersion") != core["delta"]["baseVersion"]:
            raise ValueError("Delta version mismatch")
        for entry, relative in validate_inventory(core):
            source = (installed / relative).resolve()
            target = root / relative
            target.parent.mkdir(parents=True, exist_ok=True)
            if source.is_relative_to(installed) and source.is_file() and source.stat().st_size == entry["size"] and file_hash(source) == entry["sha256"]:
                shutil.copyfile(source, target)
            else:
                name = "files/" + entry["path"]
                if name not in names:
                    raise RangeUnavailable("Delta base differs from installed files")
                info = bundle.getinfo(name)
                if stat.S_ISLNK(info.external_attr >> 16) or info.file_size != entry["size"]:
                    raise ValueError("Invalid delta member")
                with bundle.open(info) as src, target.open("xb") as dst:
                    shutil.copyfileobj(src, dst, 1024 * 1024)
            if target.stat().st_size != entry["size"] or file_hash(target) != entry["sha256"]:
                raise ValueError("Delta file verification failed")
    verify_staged(root, core)
    marker = json.loads((root / MARKER).read_text(encoding="utf-8"))
    if marker != {"format": "onedir-v1", "version": version}:
        raise ValueError("Delta marker mismatch")
    return root


def extract_portable(archive, destination, version):
    """Extract only a single portable root, rejecting traversal and links."""
    destination = Path(destination)
    seen, total = set(), 0
    with zipfile.ZipFile(archive) as source:
        for entry in source.infolist():
            name = entry.filename.rstrip("/")
            parts = name.split("/")
            if (not name or parts[0] != "TokieEditor" or "\\" in name
                    or PurePosixPath(name).is_absolute() or PureWindowsPath(name).drive
                    or any(p in ("", ".", "..") or ":" in p or p.endswith((" ", ".")) or PureWindowsPath(p).is_reserved() for p in parts)
                    or stat.S_ISLNK(entry.external_attr >> 16)):
                raise ValueError("Invalid portable archive path")
            key = name.casefold()
            if key in seen:
                raise ValueError("Duplicate portable archive path")
            seen.add(key)
            total += entry.file_size
            if total > MAX_EXPANDED or len(seen) > 100000:
                raise ValueError("Portable archive exceeds limits")
            target = destination.joinpath(*parts)
            if entry.is_dir():
                target.mkdir(parents=True, exist_ok=True)
            else:
                target.parent.mkdir(parents=True, exist_ok=True)
                with source.open(entry) as src, target.open("xb") as dst:
                    shutil.copyfileobj(src, dst, 1024 * 1024)
    root = destination / "TokieEditor"
    marker = json.loads((root / MARKER).read_text(encoding="utf-8"))
    if marker != {"format": "onedir-v1", "version": version} or not (root / "TokieEditor.exe").is_file() or not (root / "_internal").is_dir():
        raise ValueError("Invalid portable application")
    return root


def verify_staged(root, core):
    root = Path(root).resolve()
    inventory = validate_inventory(core)
    expected = {relative.as_posix().casefold() for _, relative in inventory}
    for path in root.rglob("*"):
        if path.is_symlink() or not path.resolve().is_relative_to(root):
            raise ValueError("更新フォルダーにリンクがあります")
        if path.is_file() and path.relative_to(root).as_posix().casefold() not in expected:
            raise ValueError("更新フォルダーに未知のファイルがあります")
    for entry, relative in inventory:
        path = root / relative
        if path.is_symlink() or not path.resolve().is_relative_to(root) or not path.is_file() or path.stat().st_size != entry["size"] or file_hash(path) != entry["sha256"]:
            raise ValueError("取得済み更新ファイルの検証に失敗しました")


def schedule_portable(staged, version, data_root, core=None):
    from build_info import APP_VERSION
    if sys.platform != "win32" or not getattr(sys, "frozen", False):
        raise RuntimeError("Portable updates require the Windows desktop application")
    if version_tuple(version) <= version_tuple(APP_VERSION):
        raise ValueError("Downgrades and same-version updates are prohibited")
    root = Path(sys.executable).resolve().parent
    marker = json.loads((root / MARKER).read_text(encoding="utf-8"))
    if marker != {"format": "onedir-v1", "version": APP_VERSION}:
        raise ValueError("Portable installation marker mismatch")
    # The helper must run outside the directory it replaces.
    helper = Path(tempfile.mkdtemp(prefix="tokie-helper-"))
    try:
        shutil.copytree(root, helper / "app")
        plan = {"root": str(root), "staged": str(Path(staged).resolve()), "version": version,
                "parent": os.getpid(), "token": secrets.token_hex(24), "data": str(Path(data_root).resolve())}
        if core:
            plan["inventory"] = {"size": core["size"], "entries": core["entries"]}
        plan_path = helper / "plan.json"
        plan_path.write_text(json.dumps(plan), encoding="utf-8")
        env = {**os.environ, "PYINSTALLER_RESET_ENVIRONMENT": "1"}
        subprocess.Popen([str(helper / "app/TokieEditor.exe"), "--desktop-update-helper", str(plan_path)],
                         cwd=str(helper), env=env, creationflags=subprocess.CREATE_NO_WINDOW, close_fds=True)
    except Exception:
        shutil.rmtree(helper, ignore_errors=True)
        raise


def wait_for_parent(pid):
    kernel = ctypes.windll.kernel32
    kernel.OpenProcess.restype = ctypes.c_void_p
    handle = kernel.OpenProcess(0x00100000, False, pid)
    if handle:
        try:
            if kernel.WaitForSingleObject(ctypes.c_void_p(handle), 120000) != 0:
                raise RuntimeError("Application did not exit")
        finally:
            kernel.CloseHandle(ctypes.c_void_p(handle))


def acknowledge(version):
    receipt = os.environ.get("TOKIE_START_RECEIPT")
    token = os.environ.get("TOKIE_START_TOKEN")
    if receipt and token and os.environ.get("TOKIE_START_VERSION") == version:
        path = Path(receipt)
        path.write_text(json.dumps({"token": token, "version": version}), encoding="utf-8")


@contextmanager
def update_lock(data, root):
    data.mkdir(parents=True, exist_ok=True)
    name = hashlib.sha256(str(root).casefold().encode()).hexdigest()[:24]
    with (data / ("update-" + name + ".lock")).open("a+b") as lock:
        lock.seek(0)
        if os.name == "nt":
            import msvcrt
            try:
                msvcrt.locking(lock.fileno(), msvcrt.LK_NBLCK, 1)
            except OSError as exc:
                raise RuntimeError("別の更新処理が実行中です") from exc
        else:
            import fcntl
            fcntl.flock(lock.fileno(), fcntl.LOCK_EX | fcntl.LOCK_NB)
        try:
            yield
        finally:
            lock.seek(0)
            if os.name == "nt":
                msvcrt.locking(lock.fileno(), msvcrt.LK_UNLCK, 1)
            else:
                fcntl.flock(lock.fileno(), fcntl.LOCK_UN)


def preserve_user_folders(root, incoming):
    # Preserve user-created files alongside the application as well as the
    # standard user folders. Managed runtime directories are replaced as a unit.
    managed = {"_internal", "licenses", "tokieeditor.exe", "tokieworker.exe", ".tokie-desktop.json",
               ".tokie-update-index.json", ".tokie-installed-index.json", "version.txt", "readme.txt"}
    for source in root.iterdir():
        if source.name.casefold() in managed:
            continue
        if source.is_symlink() or not source.resolve().is_relative_to(root.resolve()):
            raise ValueError("ユーザーフォルダーのリンクを確認してください")
        paths = [source, *source.rglob("*")] if source.is_dir() else [source]
        for path in paths:
            if path.is_symlink() or not path.resolve().is_relative_to(source.resolve()):
                raise ValueError("ユーザーフォルダーにリンクがあります")
            target = incoming / path.relative_to(root)
            if path.is_dir():
                target.mkdir(parents=True, exist_ok=True)
            elif path.is_file():
                if target.exists():
                    if not target.is_file() or file_hash(target) != file_hash(path):
                        raise ValueError("ユーザーファイルと更新ファイルが競合しています")
                else:
                    target.parent.mkdir(parents=True, exist_ok=True)
                    shutil.copy2(path, target)


def run_helper(plan_path):
    plan = json.loads(Path(plan_path).read_text(encoding="utf-8"))
    with update_lock(Path(plan["data"]).resolve(), Path(plan["root"]).resolve()):
        return _run_helper(plan_path)


def record_update_result(data, identifier, event, version, detail=""):
    try:
        directory = data / "updates" / "results"
        directory.mkdir(parents=True, exist_ok=True)
        target = directory / (identifier + ".json")
        temporary = target.with_suffix(".part")
        temporary.write_text(json.dumps({"at": datetime.datetime.now(datetime.timezone.utc).isoformat(),
                                         "event": event, "version": version, "detail": detail}), encoding="utf-8")
        temporary.replace(target)
    except OSError:
        logging.exception("Could not save update result")


def rename_update_directory(source, destination, timeout=10):
    """Retry transient Windows sharing failures without replacing existing data."""
    deadline = time.monotonic() + timeout
    while True:
        try:
            source.rename(destination)
            return
        except OSError as exc:
            if (os.name != "nt" or getattr(exc, "winerror", None) not in (5, 32, 33)
                    or destination.exists() or time.monotonic() >= deadline):
                raise
            time.sleep(0.25)


def _run_helper(plan_path):
    plan = json.loads(Path(plan_path).read_text(encoding="utf-8"))
    root, staged, data = (Path(plan[k]).resolve() for k in ("root", "staged", "data"))
    data.mkdir(parents=True, exist_ok=True)
    logging.basicConfig(filename=data / "desktop.log", level=logging.INFO,
                        format="%(asctime)s %(levelname)s %(message)s", encoding="utf-8", force=True)
    version = plan["version"]
    current = json.loads((root / MARKER).read_text(encoding="utf-8"))
    if version_tuple(version) <= version_tuple(current["version"]):
        raise ValueError("Downgrade blocked")
    if json.loads((staged / MARKER).read_text(encoding="utf-8")) != {"format": "onedir-v1", "version": version}:
        raise ValueError("Staged version mismatch")
    wait_for_parent(int(plan["parent"]))
    suffix = secrets.token_hex(8)
    incoming = root.with_name(root.name + ".incoming-" + suffix)
    backup = root.with_name(root.name + ".previous-" + suffix)
    failed = root.with_name(root.name + ".failed-" + suffix)
    receipt = data / ("startup-" + suffix + ".json")
    process = None
    moved = False
    try:
        shutil.copytree(staged, incoming)
        if plan.get("inventory"):
            verify_staged(incoming, plan["inventory"])
        preserve_user_folders(root, incoming)
        rename_update_directory(root, backup)
        moved = True
        rename_update_directory(incoming, root)
        env = {**os.environ, "PYINSTALLER_RESET_ENVIRONMENT": "1",
               "TOKIE_START_RECEIPT": str(receipt), "TOKIE_START_TOKEN": plan["token"],
               "TOKIE_START_VERSION": version}
        process = subprocess.Popen([str(root / "TokieEditor.exe")], cwd=str(root), env=env)
        deadline = time.monotonic() + 90
        while time.monotonic() < deadline and process.poll() is None:
            if receipt.exists():
                try:
                    if json.loads(receipt.read_text(encoding="utf-8")) == {"token": plan["token"], "version": version}:
                        logging.info("Desktop update %s confirmed; backup at %s", version, backup)
                        receipt.unlink(missing_ok=True)
                        record_update_result(data, suffix, "installed", version)
                        return
                except (OSError, ValueError):
                    pass
            time.sleep(0.25)
        raise RuntimeError("Updated desktop did not acknowledge startup")
    except Exception:
        logging.exception("Desktop update failed; restoring previous installation")
        record_update_result(data, suffix, "failed", version, "起動または更新処理に失敗しました")
        if process and process.poll() is None:
            process.terminate()
            process.wait(timeout=15)
        if moved:
            if root.exists():
                rename_update_directory(root, failed)
            rename_update_directory(backup, root)
            subprocess.Popen([str(root / "TokieEditor.exe")], cwd=str(root),
                             env={**os.environ, "PYINSTALLER_RESET_ENVIRONMENT": "1"})
            record_update_result(data, suffix, "rolled-back", version, "旧版を復元しました")
        raise
