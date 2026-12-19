"""Check and apply verified TokieEditor release updates."""
import hashlib
import json
import logging
import os
import platform
import re
import shutil
import sys
import tempfile
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
import zipfile
from pathlib import Path, PurePosixPath, PureWindowsPath

from build_info import APP_VERSION, CORE_HASH
from desktop_update import (version_tuple, extract_portable, schedule_portable,
                            stage_portable_delta, stage_delta_bundle, RangeUnavailable, validate_inventory, file_hash, verify_staged)
from portable_index import read_remote_index
from update_releases import ReleaseClient, trusted_open, atomic_json

REPO = "ShigureRune/TokieEditor"
RELEASE_API = f"https://api.github.com/repos/{REPO}/releases/latest"
RELEASE_PREFIX = f"https://github.com/{REPO}/releases/download/"
RAW_PREFIX = f"https://raw.githubusercontent.com/{REPO}/"
MAX_MANIFEST = 2 * 1024 * 1024
MAX_FILE = 64 * 1024 * 1024
MAX_CORE_ZIP = 1024 * 1024 * 1024
MAX_RESOURCES = 500
CHUNK = 1024 * 1024


def data_dir():
    if sys.platform == "win32":
        base = os.environ.get("LOCALAPPDATA") or os.environ.get("APPDATA")
        return (Path(base) if base else Path.home() / "AppData" / "Local") / "TokieEditor"
    base = os.environ.get("XDG_DATA_HOME")
    return (Path(base) if base else Path.home() / ".local" / "share") / "tokieeditor"


def platform_key():
    machine = platform.machine().lower()
    arch = {"x86_64": "x64", "amd64": "x64", "aarch64": "arm64", "arm64": "arm64"}.get(machine)
    system = platform.system()
    name = "windows" if system == "Windows" else "linux" if system == "Linux" else ""
    return f"{name}-{arch}" if name and arch else ""


def valid_relative_path(value):
    if not isinstance(value, str) or not value or "\\" in value or "\x00" in value:
        return False
    posix, windows = PurePosixPath(value), PureWindowsPath(value)
    if posix.is_absolute() or windows.is_absolute() or windows.drive:
        return False
    if any(part in ("", ".", "..") for part in value.split("/")):
        return False
    root = value.split("/", 1)[0]
    if root in {"index.html", "manifest.webmanifest", "sw.js", "icon.svg"}:
        return "/" not in value
    return root in {"engine", "ui", "assets", "presets"}


def digest_file(path):
    digest = hashlib.sha256()
    with path.open("rb") as stream:
        for chunk in iter(lambda: stream.read(CHUNK), b""):
            digest.update(chunk)
    return digest.hexdigest()


def download(url, destination, limit, expected_size=None, expected_sha256=None, open_url=None):
    request = urllib.request.Request(url, headers={"User-Agent": "TokieEditor-Updater", "Accept": "application/octet-stream"})
    digest, total = hashlib.sha256(), 0
    with (open_url or urllib.request.urlopen)(request, timeout=30) as response, destination.open("wb") as output:
        while True:
            chunk = response.read(CHUNK)
            if not chunk:
                break
            total += len(chunk)
            if total > limit or (expected_size is not None and total > expected_size):
                raise RuntimeError("更新ファイルが上限を超えました")
            output.write(chunk)
            digest.update(chunk)
    if expected_size is not None and total != expected_size:
        raise RuntimeError("更新ファイルのサイズが一致しません")
    if expected_sha256 and digest.hexdigest() != expected_sha256:
        raise RuntimeError("更新ファイルのSHA-256が一致しません")
    return total


class UpdateManager:
    def __init__(self, bundled_root):
        self.bundled_root = Path(bundled_root).resolve()
        self.root = data_dir() / "updates"
        self.pointer = self.root / "active-assets.json"
        self.lock = threading.RLock()
        self.manifest = None
        self.state = {"phase": "idle", "currentVersion": APP_VERSION, "latestVersion": "", "available": False, "coreUpdate": False, "changedFiles": 0, "downloaded": 0, "total": 0, "message": "", "error": ""}
        self.thread = None
        self.releases = ReleaseClient(self.root / "release-cache.json")
        self.settings_file = self.root / "settings.json"
        self.settings = self._load_settings()
        self.prepared = None
        self.pending_exit = False
        self.stop_event = threading.Event()

    def _load_settings(self):
        defaults = {"checkOnStartup": True, "periodic": True, "intervalMinutes": 60,
                    "channel": "stable", "autoDownload": False, "notifications": True}
        try:
            data = json.loads(self.settings_file.read_text(encoding="utf-8"))
            return self.validate_settings({**defaults, **data})
        except (OSError, ValueError, TypeError):
            return defaults

    @staticmethod
    def validate_settings(data):
        keys = {"checkOnStartup", "periodic", "intervalMinutes", "channel", "autoDownload", "notifications"}
        if not isinstance(data, dict) or set(data) != keys:
            raise ValueError("更新設定が不正です")
        if any(type(data[k]) is not bool for k in keys - {"intervalMinutes", "channel"}):
            raise ValueError("更新設定が不正です")
        if type(data["intervalMinutes"]) is not int or not 15 <= data["intervalMinutes"] <= 10080 or data["channel"] not in ("stable", "preview"):
            raise ValueError("更新設定が不正です")
        return data

    def save_settings(self, data):
        data = self.validate_settings(data)
        with self.lock:
            if self.state["phase"] in {"checking", "downloading", "installing", "restarting"}:
                raise RuntimeError("更新処理が完了してから設定を変更してください")
            atomic_json(self.settings_file, data)
            if data["channel"] != self.settings["channel"]:
                self.manifest = None
                self.pending_exit = False
                self.prepared = None
                self.state.update(phase="idle", available=False, latestVersion="")
            self.settings = dict(data)
        return dict(self.settings)

    def start_monitor(self):
        def monitor():
            if self.settings["checkOnStartup"]:
                self.check()
            last = time.monotonic()
            while not self.stop_event.wait(15):
                if self.settings["periodic"] and self.state["phase"] == "error" and self.releases.retry_at and time.time() >= self.releases.retry_at:
                    self.check()
                if self.settings["periodic"] and time.monotonic() - last >= self.settings["intervalMinutes"] * 60:
                    self.check()
                    last = time.monotonic()
        threading.Thread(target=monitor, name="update-monitor", daemon=True).start()

    def close(self):
        self.stop_event.set()

    def history(self):
        try:
            rows = json.loads((self.root / "history.json").read_text(encoding="utf-8"))
            return [row for row in rows if isinstance(row, dict)] if isinstance(rows, list) else []
        except (OSError, ValueError):
            return []

    def display_history(self):
        rows = self.history()
        for path in (self.root / "results").glob("*.json"):
            try:
                row = json.loads(path.read_text(encoding="utf-8"))
                if isinstance(row, dict) and isinstance(row.get("at"), str):
                    rows.append(row)
            except (OSError, ValueError):
                continue
        return sorted(rows, key=lambda row: row.get("at", ""))[-200:]

    def record(self, event, version="", detail=""):
        import datetime
        with self.lock:
            rows = self.history()
            try:
                rows.append({"at": datetime.datetime.now(datetime.timezone.utc).isoformat(), "event": event,
                             "version": version, "detail": str(detail)[:500]})
                atomic_json(self.root / "history.json", rows[-200:])
            except OSError:
                logging.exception("Could not persist update history")

    def recover_prepared(self, manifest):
        try:
            pointer = json.loads((self.root / "prepared.json").read_text(encoding="utf-8"))
            root = Path(pointer["path"]).resolve()
            if pointer["version"] != manifest["version"] or not root.is_relative_to(self.root.resolve()) or not root.parent.parent.name.startswith("desktop-"):
                return False
            verify_staged(root, manifest["platforms"]["windows-x64"])
            marker = json.loads((root / ".tokie-desktop.json").read_text(encoding="utf-8"))
            if marker != {"format": "onedir-v1", "version": manifest["version"]}:
                return False
            self.prepared = (root, manifest["version"])
            return True
        except (OSError, ValueError, KeyError, TypeError, RangeUnavailable):
            return False

    def assets_root(self):
        roots = self.asset_roots()
        return roots[0]

    def asset_roots(self):
        roots = []
        try:
            data = json.loads(self.pointer.read_text(encoding="utf-8"))
            version = data.get("version")
            if version_tuple(version) < version_tuple(APP_VERSION):
                raise ValueError("Stale asset overlay")
            version_root = (self.root / "versions").resolve()
            for _ in range(512):
                if not re.fullmatch(r"\d+\.\d+\.\d+", version or ""):
                    break
                folder = (version_root / version).resolve()
                if not folder.is_relative_to(version_root) or not folder.is_dir():
                    break
                roots.append(folder / "assets")
                metadata = json.loads((folder / "overlay.json").read_text(encoding="utf-8"))
                version = metadata.get("parentVersion")
        except (OSError, ValueError, TypeError, json.JSONDecodeError):
            roots = []
        roots.append(self.bundled_root)
        return roots

    def asset_file(self, relative):
        if not valid_relative_path(relative):
            return None
        for root in self.asset_roots():
            candidate = (root / relative).resolve()
            if candidate.is_relative_to(root.resolve()) and candidate.is_file():
                return candidate
        return None

    def status(self):
        with self.lock:
            return dict(self.state)

    def _manifest(self):
        release = self.releases.release(self.settings["channel"])
        tag = release.get("tag_name", "")
        version = tag.removeprefix("v") if isinstance(tag, str) else ""
        version_tuple(version)
        if version_tuple(version) <= version_tuple(APP_VERSION):
            return {"schema": 2, "version": version}
        if any(a.get("name") == "TokieEditor-Update.json" for a in release.get("assets", [])):
            return self.releases.manifest(release)
        if getattr(sys, "frozen", False):
            raise RuntimeError("正式な更新マニフェストがありません")
        # New releases contain one portable ZIP with its inventory embedded.
        portable = next((item for item in release.get("assets", [])
                         if item.get("name") == "TokieEditor-Windows.zip"), None)
        if portable:
            url = portable.get("browser_download_url")
            expected = RELEASE_PREFIX + urllib.parse.quote(tag, safe="") + "/TokieEditor-Windows.zip"
            size, digest = portable.get("size"), portable.get("digest", "")
            if url != expected or type(size) is not int or not 0 < size <= MAX_CORE_ZIP or not isinstance(digest, str) or not re.fullmatch(r"sha256:[0-9a-f]{64}", digest):
                raise RuntimeError("GitHub ZIPのサイズまたはSHA-256を確認できません")
            core = {"url": url, "size": size, "sha256": digest[7:], "format": "onedir-v1"}
            if version_tuple(version) > version_tuple(APP_VERSION):
                try:
                    core["entries"] = read_remote_index(url, size, version)
                except (OSError, ValueError, KeyError, zipfile.BadZipFile) as exc:
                    logging.info("ZIP range index unavailable; full ZIP fallback: %s", exc)
            return {"schema": 1, "version": version, "coreHash": digest[7:],
                    "platforms": {"windows-x64": core}, "files": []}
        asset = next((item for item in release.get("assets", []) if item.get("name") == "update-manifest.json"), None)
        if not asset or not isinstance(asset.get("browser_download_url"), str) or not asset["browser_download_url"].startswith(RELEASE_PREFIX):
            raise RuntimeError("更新マニフェストがリリースにありません")
        if type(asset.get("size")) is not int or not 0 < asset["size"] <= MAX_MANIFEST:
            raise RuntimeError("更新マニフェストのサイズが不正です")
        with urllib.request.urlopen(urllib.request.Request(asset["browser_download_url"], headers={"User-Agent": "TokieEditor-Updater"}), timeout=20) as response:
            payload = response.read(MAX_MANIFEST + 1)
        if len(payload) != asset["size"] or len(payload) > MAX_MANIFEST:
            raise RuntimeError("更新マニフェストのサイズ検証に失敗しました")
        manifest = json.loads(payload)
        if manifest.get("schema") != 1 or manifest.get("version") != version or not re.fullmatch(r"[0-9a-f]{64}", manifest.get("coreHash", "")) or not isinstance(manifest.get("files"), list) or len(manifest["files"]) > MAX_RESOURCES:
            raise RuntimeError("更新マニフェストの形式が不正です")
        seen, total = set(), 0
        for item in manifest["files"]:
            if not isinstance(item, dict):
                raise RuntimeError("更新ファイル情報が不正です")
            path, digest, size, url = item.get("path"), item.get("sha256"), item.get("size"), item.get("url")
            expected_url = RAW_PREFIX + urllib.parse.quote(tag, safe="") + "/" + urllib.parse.quote(path, safe="/") if isinstance(path, str) else ""
            if not valid_relative_path(path) or path in seen or not re.fullmatch(r"[0-9a-f]{64}", digest or "") or type(size) is not int or not 0 < size <= MAX_FILE or url != expected_url:
                raise RuntimeError("更新ファイルの検証に失敗しました")
            seen.add(path)
            total += size
            if total > 512 * 1024 * 1024:
                raise RuntimeError("更新内容が大きすぎます")
        core = manifest.get("platforms", {}).get(platform_key()) if isinstance(manifest.get("platforms"), dict) else None
        if core is not None:
            if not isinstance(core, dict) or not isinstance(core.get("url"), str) or not core["url"].startswith(RELEASE_PREFIX) or type(core.get("size")) is not int or not 0 < core["size"] <= MAX_CORE_ZIP or not re.fullmatch(r"[0-9a-f]{64}", core.get("sha256", "")):
                raise RuntimeError("アプリ本体の更新情報が不正です")
        return manifest

    def check(self):
        with self.lock:
            if self.state["phase"] in {"checking", "downloading", "installing", "restarting", "queued"}:
                return dict(self.state)
            self.state.update(phase="checking", message="公式リリースを確認しています…", error="")
        self.thread = threading.Thread(target=self._check_worker, daemon=True)
        self.thread.start()
        return self.status()

    def _check_worker(self):
        try:
            manifest = self._manifest()
            if self.prepared and self.prepared[1] == manifest["version"]:
                with self.lock:
                    self.state.update(phase="ready", available=True, latestVersion=manifest["version"])
                return
            if self.prepared:
                self.prepared = None
            if version_tuple(manifest["version"]) <= version_tuple(APP_VERSION):
                with self.lock:
                    self.manifest = None
                    self.state.update(phase="current", latestVersion=manifest["version"],
                                      available=False, coreUpdate=False, changedFiles=0,
                                      message="現在のバージョンが最新です", error="")
                return
            if manifest.get("schema") != 2:
                raise RuntimeError("正式な更新マニフェストがありません")
            changed = []
            for item in manifest["files"]:
                path = self.asset_file(item["path"])
                if path is None or path.stat().st_size != item["size"] or digest_file(path) != item["sha256"]:
                    changed.append(item)
            core = manifest.get("platforms", {}).get(platform_key())
            frozen = bool(getattr(sys, "frozen", False))
            core_update = bool(core and frozen and (core.get("format") == "onedir-v1" or manifest.get("coreHash") != CORE_HASH))
            available = bool(changed or core_update)
            changed_count, download_size, kind, removed = len(changed), sum(i["size"] for i in changed), "差分更新", 0
            if core and core.get("format") == "onedir-v1" and core.get("entries"):
                inventory = validate_inventory(core)
                root = Path(sys.executable).resolve().parent if frozen else self.bundled_root
                different = []
                for entry, relative in inventory:
                    path = (root / relative).resolve()
                    if not path.is_relative_to(root) or not path.is_file() or path.stat().st_size != entry["size"] or file_hash(path) != entry["sha256"]:
                        different.append((entry, relative))
                changed_count = len(different)
                download_size = sum(e["compressedSize"] for e, _ in different)
                delta = core.get("delta")
                if delta and delta["baseVersion"] == APP_VERSION and delta["size"] < core["size"]:
                    kind, download_size = "差分更新", delta["size"]
                elif changed_count > 32:
                    kind, download_size = "本体更新", core["size"]
                else:
                    kind = "差分更新"
                try:
                    previous = json.loads((root / ".tokie-installed-index.json").read_text(encoding="utf-8"))
                    removed = len(set(previous) - {e["path"] for e, _ in inventory})
                except (OSError, ValueError, TypeError):
                    pass
                download_size = min(core["size"], download_size)
            with self.lock:
                self.manifest = manifest
                self.state.update(phase="available" if available else "current", currentVersion=APP_VERSION, latestVersion=manifest["version"], available=available, coreUpdate=core_update, changedFiles=changed_count, removedFiles=removed, downloadBytes=download_size, updateKind=kind, releaseDate=manifest.get("releaseDate", ""), notes=manifest.get("notes", ""), releaseUrl=manifest.get("releaseUrl", ""), message=(f"v{manifest['version']} の更新があります" if available else "最新版です"), error="")
            if available and frozen and not self.prepared and self.recover_prepared(manifest):
                with self.lock:
                    self.state.update(phase="ready", message="検証済みの更新を利用できます")
            if available:
                self.record("available", manifest["version"])
                if self.settings["autoDownload"] and frozen and not self.prepared:
                    self.prepare()
        except Exception as exc:
            logging.exception("Update check failed")
            with self.lock:
                self.manifest = None
                self.state.update(phase="error", message="アップデートを確認できませんでした", error=str(exc)[:400])

    def prepare(self, defer=False):
        with self.lock:
            if self.state["phase"] not in {"available", "ready", "queued"} or not self.manifest:
                raise RuntimeError("先にアップデートを確認してください")
            if self.prepared:
                if defer:
                    self.pending_exit = True
                    self.state.update(phase="queued", message="終了時の更新を予約しました")
                return self.status()
            if defer:
                self.pending_exit = True
            self.state.update(phase="downloading", message="更新ファイルを取得しています…", error="")
            self.thread = threading.Thread(target=self._apply_worker, args=(self.manifest, True, defer), daemon=True)
            self.thread.start()
            return self.status()

    def cancel_queue(self):
        with self.lock:
            self.pending_exit = False
            if self.state["phase"] == "queued":
                self.state.update(phase="ready", message="更新予約を解除しました")
            return self.status()

    def finish_on_exit(self):
        with self.lock:
            if not self.pending_exit or not self.prepared:
                return False
            staged, version = self.prepared
            schedule_portable(staged, version, self.root.parent, self.manifest["platforms"]["windows-x64"])
            self.pending_exit = False
            self.record("scheduled-on-exit", version)
            return True

    def apply(self):
        with self.lock:
            if self.state["phase"] not in {"available", "ready", "queued"} or not self.manifest:
                raise RuntimeError("先にアップデートを確認してください")
            if self.prepared:
                staged, version = self.prepared
                schedule_portable(staged, version, self.root.parent, self.manifest["platforms"]["windows-x64"])
                self.pending_exit = False
                self.state.update(phase="restarting", message="更新のため再起動します…")
                self.record("scheduled", version)
                return self.status()
            if self.thread and self.thread.is_alive():
                raise RuntimeError("アップデート処理中です")
            manifest = self.manifest
            self.state.update(phase="downloading", downloaded=0, total=sum(i["size"] for i in manifest["files"]), message="変更された画面ファイルを取得しています…", error="")
        self.thread = threading.Thread(target=self._apply_worker, args=(manifest,), daemon=True)
        self.thread.start()
        return self.status()

    def _apply_worker(self, manifest, prepare_only=False, defer=False):
        stage = None
        installed_version_dir = None
        old_pointer = None
        try:
            if version_tuple(manifest["version"]) <= version_tuple(APP_VERSION):
                raise ValueError("Downgrades and same-version updates are prohibited")
            core = manifest.get("platforms", {}).get(platform_key())
            if getattr(sys, "frozen", False) and sys.platform == "win32":
                if not core or core.get("format") != "onedir-v1":
                    raise ValueError("Windows portable update package required")
                self.root.mkdir(parents=True, exist_ok=True)
                stage = Path(tempfile.mkdtemp(prefix="desktop-", dir=self.root))
                try:
                    delta = core.get("delta")
                    if delta and delta["baseVersion"] == APP_VERSION and delta["size"] < core["size"]:
                        archive = stage / "delta.zip"
                        download(delta["url"], archive, MAX_CORE_ZIP, delta["size"], delta["sha256"], trusted_open)
                        try:
                            extracted = stage_delta_bundle(core, Path(sys.executable).resolve().parent, stage / "bundle", manifest["version"], archive)
                        except RangeUnavailable:
                            shutil.rmtree(stage / "bundle", ignore_errors=True)
                            extracted = stage_portable_delta(core, Path(sys.executable).resolve().parent, stage / "delta", manifest["version"], trusted_open)
                    else:
                        extracted = stage_portable_delta(core, Path(sys.executable).resolve().parent,
                                                         stage / "delta", manifest["version"], trusted_open)
                except RangeUnavailable:
                    archive = stage / "core.zip"
                    download(core["url"], archive, MAX_CORE_ZIP, core["size"], core["sha256"], trusted_open)
                    extracted = extract_portable(archive, stage / "unpacked", manifest["version"])
                    (extracted / ".tokie-update-index.json").unlink(missing_ok=True)
                if prepare_only:
                    with self.lock:
                        atomic_json(self.root / "prepared.json", {"path": str(extracted), "version": manifest["version"]})
                        self.prepared = (extracted, manifest["version"])
                        self.pending_exit = defer
                        self.state.update(phase="queued" if defer else "ready", message="更新ファイルを検証しました")
                    stage = None
                    self.record("prepared", manifest["version"])
                    return
                schedule_portable(extracted, manifest["version"], self.root.parent, core)
                stage = None  # The detached helper needs the staged folder.
                with self.lock:
                    self.state.update(phase="restarting", message="更新を適用するため再起動しています…")
                logging.info("Scheduled portable update to %s", manifest["version"])
                self.record("scheduled", manifest["version"])
                return
            old_pointer = self.pointer.read_text(encoding="utf-8") if self.pointer.exists() else None
            versions = self.root / "versions"
            versions.mkdir(parents=True, exist_ok=True)
            stage = Path(tempfile.mkdtemp(prefix=".update-", dir=versions))
            parent_version = None
            try:
                parent_version = json.loads(self.pointer.read_text(encoding="utf-8")).get("version")
            except (OSError, ValueError, TypeError):
                pass
            if not re.fullmatch(r"\d+\.\d+\.\d+", parent_version or ""):
                parent_version = None
            assets_stage = stage / "assets"
            assets_stage.mkdir()
            total_downloaded = 0
            for item in manifest["files"]:
                target = assets_stage / item["path"]
                target.parent.mkdir(parents=True, exist_ok=True)
                current = self.asset_file(item["path"])
                if current is None or current.stat().st_size != item["size"] or digest_file(current) != item["sha256"]:
                    download(item["url"], target, MAX_FILE, item["size"], item["sha256"])
                    total_downloaded += item["size"]
                    with self.lock:
                        self.state.update(downloaded=total_downloaded, message=f"更新ファイルを取得中… ({len(list(assets_stage.rglob('*')))}件)")
            core = manifest.get("platforms", {}).get(platform_key())
            core_update = bool(core and getattr(sys, "frozen", False) and manifest.get("coreHash") != CORE_HASH)
            if core_update:
                raise RuntimeError("この環境では検証付きのポータブル更新を使用してください")
            (stage / "overlay.json").write_text(json.dumps({"parentVersion": parent_version}), encoding="utf-8")
            version_dir = versions / manifest["version"]
            if version_dir.exists():
                shutil.rmtree(version_dir, ignore_errors=True)
            stage.rename(version_dir)
            stage = None
            installed_version_dir = version_dir
            pointer_tmp = self.pointer.with_suffix(".json.part")
            pointer_tmp.write_text(json.dumps({"version": manifest["version"]}), encoding="utf-8")
            pointer_tmp.replace(self.pointer)
            with self.lock:
                self.state.update(phase="installed", message="更新を適用しました。ページを再読み込みしています…", error="")
        except Exception as exc:
            logging.exception("Update installation failed")
            self.pending_exit = False
            if installed_version_dir and old_pointer is None:
                self.pointer.unlink(missing_ok=True)
            elif installed_version_dir and old_pointer is not None:
                self.pointer.write_text(old_pointer, encoding="utf-8")
            if installed_version_dir:
                shutil.rmtree(installed_version_dir, ignore_errors=True)
            with self.lock:
                self.state.update(phase="error", message="アップデートを適用できませんでした", error=str(exc)[:400])
        finally:
            if stage and stage.exists():
                shutil.rmtree(stage, ignore_errors=True)
