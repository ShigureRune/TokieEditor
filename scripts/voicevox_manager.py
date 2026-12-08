"""Download and manage the official CPU VOICEVOX Engine release."""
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
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path, PurePosixPath, PureWindowsPath

RELEASE_API = "https://api.github.com/repos/VOICEVOX/voicevox_engine/releases/latest"
DOWNLOAD_PREFIX = "https://github.com/VOICEVOX/voicevox_engine/releases/download/"
MAX_ARCHIVE_SIZE = 4 * 1024 * 1024 * 1024
MAX_EXPANDED_SIZE = 16 * 1024 * 1024 * 1024
CHUNK_SIZE = 1024 * 1024


def user_data_dir():
    if sys.platform == "win32":
        base = os.environ.get("LOCALAPPDATA") or os.environ.get("APPDATA")
        return Path(base) / "TokieEditor" / "voicevox" if base else Path.home() / "AppData" / "Local" / "TokieEditor" / "voicevox"
    base = os.environ.get("XDG_DATA_HOME")
    return (Path(base) if base else Path.home() / ".local" / "share") / "tokieeditor" / "voicevox"


def platform_asset_name(version):
    system = platform.system()
    machine = platform.machine().lower()
    arch = {"x86_64": "x64", "amd64": "x64", "aarch64": "arm64", "arm64": "arm64"}.get(machine)
    if system == "Windows" and arch == "x64":
        return f"voicevox_engine-windows-cpu-{version}.7z.001"
    if system == "Linux" and arch in ("x64", "arm64"):
        return f"voicevox_engine-linux-cpu-{arch}-{version}.7z.001"
    return None


def safe_archive_names(archive):
    infos = archive.list()
    total = 0
    for info in infos:
        name = str(info.filename).replace("\\", "/").rstrip("/")
        posix = PurePosixPath(name)
        windows = PureWindowsPath(name)
        if not name or posix.is_absolute() or windows.is_absolute() or windows.drive or any(part in ("", ".", "..") for part in name.split("/")):
            raise ValueError("VOICEVOX配布アーカイブに不正なパスがあります")
        size = getattr(info, "uncompressed", 0) or 0
        if type(size) is not int or size < 0:
            raise ValueError("VOICEVOX配布アーカイブのサイズ情報が不正です")
        total += size
        if total > MAX_EXPANDED_SIZE:
            raise ValueError("展開後のサイズが上限を超えています")
    return total


class VoicevoxManager:
    def __init__(self):
        self.root = user_data_dir()
        self.versions = self.root / "versions"
        self.active_file = self.root / "active.json"
        self.lock = threading.RLock()
        self.cancel_event = threading.Event()
        self.release_cache = None
        self.release_cache_time = 0
        self.process = None
        self.log_handle = None
        self.external_connected = False
        self.installed = self._load_active()
        self.state = {"phase": "installed" if self.installed else "idle", "message": "" if self.installed else "", "downloaded": 0, "total": 0, "version": self.installed["version"] if self.installed else "", "error": ""}

    def _load_active(self):
        try:
            data = json.loads(self.active_file.read_text(encoding="utf-8"))
            version = data.get("version")
            executable = data.get("executable")
            if not isinstance(version, str) or not re.fullmatch(r"\d+\.\d+\.\d+", version):
                return None
            if not isinstance(executable, str):
                return None
            path = (self.versions / version / executable).resolve()
            if not path.is_relative_to(self.versions.resolve()) or not path.is_file():
                return None
            return {"version": version, "path": path}
        except (OSError, ValueError, TypeError, json.JSONDecodeError):
            return None

    def _release(self, refresh=False):
        with self.lock:
            if self.release_cache and not refresh and time.time() - self.release_cache_time < 3600:
                return self.release_cache
        req = urllib.request.Request(RELEASE_API, headers={"Accept": "application/vnd.github+json", "User-Agent": "TokieEditor"})
        with urllib.request.urlopen(req, timeout=20) as response:
            raw = response.read(4 * 1024 * 1024 + 1)
        if len(raw) > 4 * 1024 * 1024:
            raise RuntimeError("GitHubのリリース情報が大きすぎます")
        release = json.loads(raw)
        version = str(release.get("tag_name", "")).removeprefix("v")
        if not re.fullmatch(r"\d+\.\d+\.\d+", version):
            raise RuntimeError("VOICEVOXの安定版リリースを確認できません")
        name = platform_asset_name(version)
        asset = next((a for a in release.get("assets", []) if a.get("name") == name), None) if name else None
        if not asset:
            raise RuntimeError("このOS・CPU向けのVOICEVOX CPU版が見つかりません")
        digest = asset.get("digest", "")
        url = asset.get("browser_download_url", "")
        size = asset.get("size")
        if not re.fullmatch(r"sha256:[0-9a-f]{64}", digest) or not url.startswith(DOWNLOAD_PREFIX) or type(size) is not int or not 0 < size <= MAX_ARCHIVE_SIZE:
            raise RuntimeError("公式配布情報の検証に失敗しました")
        info = {"version": version, "name": name, "url": url, "size": size, "sha256": digest[7:]}
        with self.lock:
            self.release_cache = info
            self.release_cache_time = time.time()
        return info

    def info(self):
        try:
            release = self._release()
            return {"supported": True, "version": release["version"], "size": release["size"], "installedVersion": self.installed["version"] if self.installed else "", "error": ""}
        except (OSError, ValueError, RuntimeError, urllib.error.URLError) as exc:
            return {"supported": platform_asset_name("0.0.0") is not None, "installedVersion": self.installed["version"] if self.installed else "", "error": str(exc)[:300]}

    def status(self):
        with self.lock:
            if self.process is not None and self.process.poll() is not None:
                self.process = None
                if self.state["phase"] == "running":
                    self.state.update(phase="installed", message="VOICEVOX Engineが停止しました")
                if self.log_handle:
                    self.log_handle.close()
                    self.log_handle = None
            running = (self.process is not None and self.process.poll() is None) or self.external_connected
            result = dict(self.state)
            result.update(installed=bool(self.installed), installedVersion=self.installed["version"] if self.installed else "", running=running, externallyManaged=self.external_connected)
            return result

    def install(self, consent):
        if consent is not True:
            raise ValueError("VOICEVOXと音声ライブラリの利用規約を確認してください")
        release = self._release()
        with self.lock:
            if self.state["phase"] in ("downloading", "extracting", "starting"):
                raise RuntimeError("VOICEVOXの導入処理はすでに進行中です")
            if self.process is not None and self.process.poll() is None:
                raise RuntimeError("更新する前に、起動中のVOICEVOX Engineを停止してください")
            self.cancel_event.clear()
            self.state = {"phase": "downloading", "message": "公式配布元からダウンロード中…", "downloaded": 0, "total": release["size"], "version": release["version"], "error": ""}
        threading.Thread(target=self._install_worker, args=(release,), daemon=True).start()
        return self.status()

    def cancel(self):
        with self.lock:
            if self.state["phase"] not in ("downloading", "extracting"):
                return self.status()
            self.cancel_event.set()
            self.state["message"] = "中止しています…"
        return self.status()

    def _install_worker(self, release):
        self.root.mkdir(parents=True, exist_ok=True)
        download_dir = self.root / "downloads"
        download_dir.mkdir(parents=True, exist_ok=True)
        archive_path = download_dir / (release["name"] + ".part")
        final_archive = download_dir / release["name"]
        stage = Path(tempfile.mkdtemp(prefix="install-", dir=str(self.root)))
        try:
            if shutil.disk_usage(self.root).free < release["size"] + 8 * 1024 * 1024 * 1024:
                raise RuntimeError("空き容量が不足しています。ダウンロードと展開用に約10GB以上を確保してください")
            req = urllib.request.Request(release["url"], headers={"User-Agent": "TokieEditor", "Accept": "application/octet-stream"})
            digest = hashlib.sha256()
            downloaded = 0
            with urllib.request.urlopen(req, timeout=60) as response, archive_path.open("wb") as output:
                final_host = urllib.parse.urlparse(response.geturl()).hostname
                if final_host not in ("github.com", "release-assets.githubusercontent.com", "objects.githubusercontent.com"):
                    raise RuntimeError("VOICEVOX配布元への接続先を確認できません")
                while True:
                    if self.cancel_event.is_set():
                        raise InterruptedError("ダウンロードを中止しました")
                    chunk = response.read(CHUNK_SIZE)
                    if not chunk:
                        break
                    downloaded += len(chunk)
                    if downloaded > release["size"] or downloaded > MAX_ARCHIVE_SIZE:
                        raise RuntimeError("ダウンロードサイズが公式情報と一致しません")
                    output.write(chunk)
                    digest.update(chunk)
                    with self.lock:
                        self.state["downloaded"] = downloaded
            if self.cancel_event.is_set():
                raise InterruptedError("ダウンロードを中止しました")
            if downloaded != release["size"] or digest.hexdigest() != release["sha256"]:
                raise RuntimeError("VOICEVOX配布ファイルのサイズまたはSHA-256が一致しません")
            archive_path.replace(final_archive)
            with self.lock:
                self.state.update(phase="extracting", message="安全性を確認して展開中…")
            import py7zr
            with py7zr.SevenZipFile(final_archive, mode="r") as archive:
                expanded_size = safe_archive_names(archive)
                if shutil.disk_usage(self.root).free < expanded_size + 1024 * 1024 * 1024:
                    raise RuntimeError("展開用の空き容量が不足しています。不要なファイルを削除してください")
                with self.lock:
                    self.state["message"] = "展開中（約" + format(expanded_size / 1024 / 1024 / 1024, ".1f") + "GB）…"
                archive.extractall(path=stage)
            executable_name = "run.exe" if platform.system() == "Windows" else "run"
            executable = next((p for p in stage.rglob(executable_name) if p.is_file()), None)
            if executable is None:
                raise RuntimeError("展開したVOICEVOX Engineの起動ファイルが見つかりません")
            relative = executable.relative_to(stage)
            self.versions.mkdir(parents=True, exist_ok=True)
            destination = self.versions / release["version"]
            if destination.exists():
                shutil.rmtree(destination)
            stage.replace(destination)
            installed_path = destination / relative
            if platform.system() == "Linux":
                installed_path.chmod(installed_path.stat().st_mode | 0o111)
            self.root.mkdir(parents=True, exist_ok=True)
            temp_active = self.root / "active.json.part"
            temp_active.write_text(json.dumps({"version": release["version"], "executable": str(relative)}, ensure_ascii=False), encoding="utf-8")
            temp_active.replace(self.active_file)
            with self.lock:
                self.installed = {"version": release["version"], "path": installed_path}
                self.state.update(phase="installed", message="VOICEVOX Engineを導入しました。起動できます", error="")
            self.start()
        except InterruptedError as exc:
            with self.lock:
                self.state.update(phase="idle", message=str(exc), error="")
        except Exception as exc:
            with self.lock:
                self.state.update(phase="error", message="VOICEVOXの導入に失敗しました", error=str(exc)[:500])
        finally:
            try:
                archive_path.unlink(missing_ok=True)
                final_archive.unlink(missing_ok=True)
                if stage.exists():
                    shutil.rmtree(stage, ignore_errors=True)
            except OSError:
                pass

    def start(self):
        with self.lock:
            if self.process is not None and self.process.poll() is None:
                return self.status()
            if self.installed is None:
                self.installed = self._load_active()
            if self.installed is None:
                raise RuntimeError("VOICEVOX Engineを先に導入してください")
        try:
            with urllib.request.urlopen("http://127.0.0.1:50021/speakers", timeout=1) as response:
                speakers = json.loads(response.read(4 * 1024 * 1024))
            if isinstance(speakers, list) and speakers:
                with self.lock:
                    self.external_connected = True
                    self.state.update(phase="running", message="起動済みのVOICEVOX Engineに接続しました", error="")
                return self.status()
        except (OSError, ValueError, urllib.error.URLError):
            pass
        log_path = self.root / "engine.log"
        self.root.mkdir(parents=True, exist_ok=True)
        log = log_path.open("ab")
        try:
            creationflags = getattr(subprocess, "CREATE_NO_WINDOW", 0) if platform.system() == "Windows" else 0
            process = subprocess.Popen([str(self.installed["path"]), "--host", "127.0.0.1", "--port", "50021"], cwd=str(self.installed["path"].parent), stdin=subprocess.DEVNULL, stdout=log, stderr=subprocess.STDOUT, shell=False, creationflags=creationflags)
        except Exception:
            log.close()
            raise
        with self.lock:
            self.process = process
            self.external_connected = False
            self.log_handle = log
            self.state.update(phase="starting", message="VOICEVOX Engineを起動しています…", error="")
        threading.Thread(target=self._wait_ready, args=(process,), daemon=True).start()
        return self.status()

    def _wait_ready(self, process):
        deadline = time.time() + 120
        while time.time() < deadline and process.poll() is None:
            try:
                with urllib.request.urlopen("http://127.0.0.1:50021/speakers", timeout=1) as response:
                    speakers = json.loads(response.read(4 * 1024 * 1024))
                if isinstance(speakers, list) and speakers:
                    with self.lock:
                        if self.process is process:
                            self.state.update(phase="running", message="VOICEVOX Engineに接続しました", error="")
                    return
            except (OSError, ValueError, urllib.error.URLError):
                pass
            time.sleep(0.5)
        with self.lock:
            if self.process is process and self.state["phase"] == "starting":
                self.state.update(phase="error", message="VOICEVOX Engineに接続できません", error="engine.logを確認してください")

    def stop(self):
        with self.lock:
            process = self.process
            if process is None or process.poll() is not None:
                return self.status()
            process.terminate()
        try:
            process.wait(timeout=8)
        except subprocess.TimeoutExpired:
            process.kill()
            process.wait(timeout=5)
        with self.lock:
            self.process = None
            self.external_connected = False
            self.state.update(phase="installed" if self.installed else "idle", message="VOICEVOX Engineを停止しました")
            if self.log_handle:
                self.log_handle.close()
                self.log_handle = None
        return self.status()

    def close(self):
        try:
            self.stop()
        except (OSError, RuntimeError, subprocess.SubprocessError):
            pass
