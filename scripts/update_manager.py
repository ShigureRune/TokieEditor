"""Check and apply verified TokieEditor release updates."""
import hashlib
import json
import os
import platform
import re
import shutil
import subprocess
import sys
import tempfile
import threading
import urllib.error
import urllib.parse
import urllib.request
import zipfile
from pathlib import Path, PurePosixPath, PureWindowsPath

from build_info import APP_VERSION, CORE_HASH

REPO = "ShigureRune/TokieEditor"
RELEASE_API = f"https://api.github.com/repos/{REPO}/releases/latest"
RELEASE_PREFIX = f"https://github.com/{REPO}/releases/download/"
RAW_PREFIX = f"https://raw.githubusercontent.com/{REPO}/"
MAX_MANIFEST = 2 * 1024 * 1024
MAX_FILE = 64 * 1024 * 1024
MAX_CORE_ZIP = 128 * 1024 * 1024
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


def download(url, destination, limit, expected_size=None, expected_sha256=None):
    request = urllib.request.Request(url, headers={"User-Agent": "TokieEditor-Updater", "Accept": "application/octet-stream"})
    digest, total = hashlib.sha256(), 0
    with urllib.request.urlopen(request, timeout=30) as response, destination.open("wb") as output:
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

    def assets_root(self):
        roots = self.asset_roots()
        return roots[0]

    def asset_roots(self):
        roots = []
        try:
            data = json.loads(self.pointer.read_text(encoding="utf-8"))
            version = data.get("version")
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
        request = urllib.request.Request(RELEASE_API, headers={"Accept": "application/vnd.github+json", "User-Agent": "TokieEditor-Updater"})
        with urllib.request.urlopen(request, timeout=20) as response:
            raw = response.read(MAX_MANIFEST + 1)
        if len(raw) > MAX_MANIFEST:
            raise RuntimeError("GitHubのリリース情報が大きすぎます")
        release = json.loads(raw)
        tag = release.get("tag_name", "")
        version = tag.removeprefix("v") if isinstance(tag, str) else ""
        if not re.fullmatch(r"\d+\.\d+\.\d+", version) or release.get("draft") or release.get("prerelease"):
            raise RuntimeError("安定版リリースを確認できません")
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
            if self.state["phase"] in {"checking", "downloading", "installing", "restarting"}:
                return dict(self.state)
            self.state.update(phase="checking", message="公式リリースを確認しています…", error="")
        self.thread = threading.Thread(target=self._check_worker, daemon=True)
        self.thread.start()
        return self.status()

    def _check_worker(self):
        try:
            manifest = self._manifest()
            changed = []
            for item in manifest["files"]:
                path = self.asset_file(item["path"])
                if path is None or path.stat().st_size != item["size"] or digest_file(path) != item["sha256"]:
                    changed.append(item)
            core = manifest.get("platforms", {}).get(platform_key())
            frozen = bool(getattr(sys, "frozen", False))
            core_update = bool(core and frozen and manifest.get("coreHash") != CORE_HASH)
            available = bool(changed or core_update)
            with self.lock:
                self.manifest = manifest
                self.state.update(phase="available" if available else "current", currentVersion=APP_VERSION, latestVersion=manifest["version"], available=available, coreUpdate=core_update, changedFiles=len(changed), message=(f"v{manifest['version']} の更新があります" if available else "最新版です"), error="")
        except Exception as exc:
            with self.lock:
                self.manifest = None
                self.state.update(phase="error", message="アップデートを確認できませんでした", error=str(exc)[:400])

    def apply(self):
        with self.lock:
            if self.state["phase"] != "available" or not self.manifest:
                raise RuntimeError("先にアップデートを確認してください")
            if self.thread and self.thread.is_alive():
                raise RuntimeError("アップデート処理中です")
            manifest = self.manifest
            self.state.update(phase="downloading", downloaded=0, total=sum(i["size"] for i in manifest["files"]), message="変更された画面ファイルを取得しています…", error="")
        self.thread = threading.Thread(target=self._apply_worker, args=(manifest,), daemon=True)
        self.thread.start()
        return self.status()

    def _apply_worker(self, manifest):
        stage = None
        installed_version_dir = None
        old_pointer = None
        try:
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
                with self.lock:
                    self.state.update(phase="installing", message="アプリ本体を取得しています…", total=total_downloaded + core["size"])
                archive = stage / "core.zip"
                download(core["url"], archive, MAX_CORE_ZIP, core["size"], core["sha256"])
                executable_name = "TokieEditor.exe" if sys.platform == "win32" else "TokieEditor"
                with zipfile.ZipFile(archive) as zipped:
                    entries = zipped.infolist()
                    if len(entries) != 1 or entries[0].filename != executable_name or entries[0].file_size > 128 * 1024 * 1024:
                        raise RuntimeError("アプリ本体ZIPの内容が不正です")
                    source = stage / (executable_name + ".new")
                    with zipped.open(entries[0]) as src, source.open("wb") as dst:
                        shutil.copyfileobj(src, dst, CHUNK)
                if not source.stat().st_size:
                    raise RuntimeError("アプリ本体が空です")
            (stage / "overlay.json").write_text(json.dumps({"parentVersion": parent_version}), encoding="utf-8")
            version_dir = versions / manifest["version"]
            if version_dir.exists():
                shutil.rmtree(version_dir, ignore_errors=True)
            stage.rename(version_dir)
            stage = None
            installed_version_dir = version_dir
            if core_update:
                try:
                    executable_name = "TokieEditor.exe" if sys.platform == "win32" else "TokieEditor"
                    self._schedule_core(version_dir / (executable_name + ".new"), manifest["version"])
                except Exception:
                    shutil.rmtree(version_dir, ignore_errors=True)
                    raise
                (version_dir / "core.zip").unlink(missing_ok=True)
                (version_dir / (executable_name + ".new")).unlink(missing_ok=True)
                with self.lock:
                    self.state.update(phase="restarting", message="更新を適用するためアプリを再起動しています…")
                return
            pointer_tmp = self.pointer.with_suffix(".json.part")
            pointer_tmp.write_text(json.dumps({"version": manifest["version"]}), encoding="utf-8")
            pointer_tmp.replace(self.pointer)
            with self.lock:
                self.state.update(phase="installed", message="更新を適用しました。ページを再読み込みしています…", error="")
        except Exception as exc:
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

    def _schedule_core(self, source, version):
        executable = Path(sys.executable).resolve()
        staged = executable.with_name(executable.name + ".new")
        shutil.copyfile(source, staged)
        staged.chmod(staged.stat().st_mode | 0o111)
        environment = os.environ.copy()
        environment.update({"TOKIE_UPDATE_PARENT": str(os.getpid()), "TOKIE_UPDATE_SOURCE": str(staged), "TOKIE_UPDATE_TARGET": str(executable), "TOKIE_UPDATE_POINTER": str(self.pointer), "TOKIE_UPDATE_VERSION": version})
        if sys.platform == "win32":
            script = r'''$parent = [int]$env:TOKIE_UPDATE_PARENT
$source = $env:TOKIE_UPDATE_SOURCE
$target = $env:TOKIE_UPDATE_TARGET
$pointer = $env:TOKIE_UPDATE_POINTER
$version = $env:TOKIE_UPDATE_VERSION
while (Get-Process -Id $parent -ErrorAction SilentlyContinue) { Start-Sleep -Milliseconds 400 }
$backup = $target + ".previous"
$pointerBackup = $pointer + ".previous"
try {
  if (Test-Path -LiteralPath $target) { Move-Item -LiteralPath $target -Destination $backup -Force }
  if (Test-Path -LiteralPath $pointer) { Copy-Item -LiteralPath $pointer -Destination $pointerBackup -Force }
  Move-Item -LiteralPath $source -Destination $target -Force
  [System.IO.File]::WriteAllText($pointer + ".part", ('{"version":"' + $version + '"}'))
  Move-Item -LiteralPath ($pointer + ".part") -Destination $pointer -Force
  $newProcess = Start-Process -FilePath $target -PassThru
  Start-Sleep -Seconds 5
  $newProcess.Refresh()
  if ($newProcess.HasExited) { throw "updated app exited during startup" }
} catch {
  if (Test-Path -LiteralPath $backup) { Move-Item -LiteralPath $backup -Destination $target -Force }
  if (Test-Path -LiteralPath $pointerBackup) { Move-Item -LiteralPath $pointerBackup -Destination $pointer -Force } else { Remove-Item -LiteralPath $pointer -Force -ErrorAction SilentlyContinue }
  if (Test-Path -LiteralPath $target) { Start-Process -FilePath $target }
  exit 1
}'''
            subprocess.Popen(["powershell.exe", "-NoProfile", "-NonInteractive", "-Command", script], env=environment, creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0), close_fds=True)
        elif sys.platform.startswith("linux"):
            script = '''while kill -0 "$TOKIE_UPDATE_PARENT" 2>/dev/null; do sleep 0.4; done
backup="$TOKIE_UPDATE_TARGET.previous"
cp -p "$TOKIE_UPDATE_TARGET" "$backup" 2>/dev/null || true
pointer_backup="$TOKIE_UPDATE_POINTER.previous"
cp -p "$TOKIE_UPDATE_POINTER" "$pointer_backup" 2>/dev/null || true
if mv -f "$TOKIE_UPDATE_SOURCE" "$TOKIE_UPDATE_TARGET"; then
  chmod +x "$TOKIE_UPDATE_TARGET"
  printf '{"version":"%s"}' "$TOKIE_UPDATE_VERSION" > "$TOKIE_UPDATE_POINTER.part"
  mv -f "$TOKIE_UPDATE_POINTER.part" "$TOKIE_UPDATE_POINTER"
  nohup "$TOKIE_UPDATE_TARGET" >/dev/null 2>&1 </dev/null & newpid=$!
  sleep 5
  if ! kill -0 "$newpid" 2>/dev/null; then
    mv -f "$backup" "$TOKIE_UPDATE_TARGET"
    if [ -f "$pointer_backup" ]; then mv -f "$pointer_backup" "$TOKIE_UPDATE_POINTER"; else rm -f "$TOKIE_UPDATE_POINTER"; fi
    nohup "$TOKIE_UPDATE_TARGET" >/dev/null 2>&1 </dev/null &
  fi
fi'''
            subprocess.Popen(["/bin/sh", "-c", script], env=environment, start_new_session=True, close_fds=True)
        else:
            raise RuntimeError("このOSではアプリ本体の自動更新に対応していません")
