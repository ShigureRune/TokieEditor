"""Loopback IPC between the Tokie desktop page and its stdio MCP server."""
from collections import deque
import json
import os
from pathlib import Path
import re
import secrets
import sys
import tempfile
import threading
import time


HOST = "127.0.0.1"
PORT = 8765
ORIGIN = f"http://{HOST}:{PORT}"
MAX_JSON = 1024 * 1024
MAX_MEDIA = 256 * 1024 * 1024
MAX_OUTPUT = 2 * 1024 * 1024 * 1024
MEDIA_EXTENSIONS = frozenset({
    ".psd", ".mp3", ".wav", ".ogg", ".m4a", ".aac", ".flac", ".opus",
    ".mp4", ".webm", ".mov", ".m4v", ".mkv", ".avi", ".ogv",
    ".png", ".jpg", ".jpeg", ".webp", ".gif", ".avif", ".bmp", ".svg",
})
MCP_TOOLS = frozenset({
    "tokie_status", "tokie_project", "tokie_list_items", "tokie_get_item",
    "tokie_preview_edit", "tokie_apply_edit", "tokie_import_media",
    "tokie_set_playhead", "tokie_undo", "tokie_redo", "tokie_render_video",
})


class BridgeError(ValueError):
    pass


def auth_token_path():
    configured = os.environ.get("TOKIE_MCP_TOKEN_PATH")
    if configured:
        return Path(configured).expanduser()
    if os.name == "nt":
        root = Path(os.environ.get("APPDATA", Path.home() / "AppData" / "Roaming"))
        return root / "TokieEditor" / "mcp-token"
    root = Path(os.environ.get("XDG_CONFIG_HOME", Path.home() / ".config"))
    return root / "tokieeditor" / "mcp-token"


def load_or_create_auth_token():
    path = auth_token_path()
    path.parent.mkdir(parents=True, exist_ok=True)
    if path.is_symlink():
        raise RuntimeError("Tokie MCP認証ファイルがシンボリックリンクです。安全のため起動できません。")
    try:
        descriptor = os.open(path, os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o600)
    except FileExistsError:
        token = path.read_text(encoding="ascii").strip()
    else:
        token = secrets.token_urlsafe(32)
        with os.fdopen(descriptor, "w", encoding="ascii") as target:
            target.write(token + "\n")
        try:
            path.chmod(0o600)
        except OSError:
            pass
    if not re.fullmatch(r"[A-Za-z0-9_-]{40,100}", token):
        raise RuntimeError("Tokie MCP認証ファイルが不正です。削除してTokieEditorを再起動してください。")
    return token


def _safe_media_name(name):
    if not isinstance(name, str) or not name or len(name) > 240:
        raise BridgeError("素材ファイル名が不正です。")
    from urllib.parse import unquote
    name = unquote(name)
    if Path(name).name != name or "/" in name or "\\" in name or "\x00" in name:
        raise BridgeError("素材ファイル名にパスを含められません。")
    if Path(name).suffix.lower() not in MEDIA_EXTENSIONS:
        raise BridgeError("Tokieが読み込める素材形式を指定してください。")
    return name


class TokieMcpBridge:
    """Local request queue with one-time media blobs and safe video outputs."""

    def __init__(self):
        self.token = load_or_create_auth_token()
        self.lock = threading.RLock()
        self.sessions = {}
        self.queues = {}
        self.pending = {}
        self.blobs = {}
        self.temp = tempfile.TemporaryDirectory(prefix="tokie-mcp-")
        self.root = Path(self.temp.name)

    def authorized(self, header):
        prefix = "Bearer "
        return isinstance(header, str) and header.startswith(prefix) and secrets.compare_digest(header[len(prefix):], self.token)

    def register(self):
        session = secrets.token_urlsafe(24)
        now = time.monotonic()
        with self.lock:
            self._reap(now)
            self.sessions[session] = {"lastSeen": now, "lastFocused": 0.0, "focused": False, "visible": True}
            self.queues[session] = deque()
        return session

    def _reap(self, now):
        expired = [sid for sid, state in self.sessions.items() if now - state["lastSeen"] > 240]
        for sid in expired:
            self.sessions.pop(sid, None)
            self.queues.pop(sid, None)
        for request_id, request in list(self.pending.items()):
            if now - request["created"] > 1200:
                request["error"] = "Tokie MCP操作がタイムアウトしました。"
                request["event"].set()
                self.pending.pop(request_id, None)
        for blob_id, blob in list(self.blobs.items()):
            if now - blob["created"] > 900:
                blob["path"].unlink(missing_ok=True)
                self.blobs.pop(blob_id, None)

    def heartbeat(self, session, focused=False, visible=True):
        if not isinstance(session, str):
            raise BridgeError("Tokie MCPセッションが無効です。")
        now = time.monotonic()
        with self.lock:
            self._reap(now)
            state = self.sessions.get(session)
            if not state:
                raise BridgeError("Tokie MCPセッションの有効期限が切れました。")
            state["lastSeen"] = now
            state["focused"] = bool(focused)
            state["visible"] = bool(visible)
            if state["focused"] and state["visible"]:
                state["lastFocused"] = now
        return {"ok": True}

    def next_request(self, session, focused=False, visible=True):
        self.heartbeat(session, focused, visible)
        with self.lock:
            queue = self.queues.get(session)
            return queue.popleft() if queue else None

    def active_session(self):
        now = time.monotonic()
        with self.lock:
            self._reap(now)
            sessions = [(sid, state) for sid, state in self.sessions.items()
                        if now - state["lastSeen"] <= 180]
            if not sessions:
                raise BridgeError("TokieEditorを起動し、編集画面を開いてください。")
            focused = [(sid, state) for sid, state in sessions if state["focused"]]
            candidates = focused or sessions
            return max(candidates, key=lambda item: item[1]["lastFocused"] or item[1]["lastSeen"])[0]

    def submit(self, tool, arguments, timeout=None):
        if tool not in MCP_TOOLS or not isinstance(arguments, dict):
            raise BridgeError("Tokie MCPツールの入力が不正です。")
        session = self.active_session()
        request_id = secrets.token_urlsafe(18)
        event = threading.Event()
        request = {"id": request_id, "tool": tool, "arguments": arguments}
        blob_id = arguments.get("blobId") if tool == "tokie_import_media" else None
        with self.lock:
            if blob_id is not None:
                blob = self.blobs.get(blob_id)
                if not blob:
                    raise BridgeError("取り込む素材データが見つかりません。")
                blob["session"] = session
            self.pending[request_id] = {"event": event, "session": session, "created": time.monotonic(), "result": None, "error": None}
            self.queues[session].append(request)
        wait_seconds = timeout if timeout is not None else (1200 if tool == "tokie_render_video" else 120)
        try:
            if not event.wait(wait_seconds):
                raise BridgeError("Tokie MCP操作がタイムアウトしました。Tokieの状態を確認してください。")
            with self.lock:
                pending = self.pending.get(request_id)
                if not pending:
                    raise BridgeError("Tokie MCP操作の応答が失われました。")
                if pending["error"]:
                    raise BridgeError(str(pending["error"])[:1000])
                result = pending["result"]
                if len(json.dumps(result, ensure_ascii=False).encode("utf-8")) > MAX_JSON:
                    raise BridgeError("Tokie MCPの応答が大きすぎます。検索結果を絞ってください。")
                return result
        finally:
            with self.lock:
                self.pending.pop(request_id, None)
                if blob_id:
                    blob = self.blobs.pop(blob_id, None)
                    if blob:
                        blob["path"].unlink(missing_ok=True)

    def complete(self, session, request_id, result=None, error=None):
        if not isinstance(request_id, str) or (error is not None and not isinstance(error, str)):
            raise BridgeError("Tokie MCP応答が不正です。")
        with self.lock:
            pending = self.pending.get(request_id)
            if not pending or pending["session"] != session:
                raise BridgeError("Tokie MCP要求が見つからないか、別セッションです。")
            pending["result"] = result
            pending["error"] = error
            pending["event"].set()
        return {"ok": True}

    def store_blob(self, name, mime, size, stream):
        name = _safe_media_name(name)
        if type(size) is not int or not 0 < size <= MAX_MEDIA:
            raise BridgeError("素材は1〜256MiBの範囲で指定してください。")
        if not isinstance(mime, str) or len(mime) > 120 or "\r" in mime or "\n" in mime:
            raise BridgeError("素材の種類が不正です。")
        blob_id = secrets.token_urlsafe(24)
        path = self.root / (blob_id + Path(name).suffix.lower())
        try:
            with path.open("xb") as target:
                remaining = size
                while remaining:
                    chunk = stream.read(min(1024 * 1024, remaining))
                    if not chunk:
                        raise BridgeError("素材の転送が途中で終わりました。")
                    target.write(chunk)
                    remaining -= len(chunk)
        except Exception:
            path.unlink(missing_ok=True)
            raise
        with self.lock:
            self._reap(time.monotonic())
            self.blobs[blob_id] = {"path": path, "name": name, "mime": mime or "application/octet-stream", "size": size, "created": time.monotonic(), "session": None}
        return {"blobId": blob_id, "name": name, "sizeBytes": size}

    def blob_for_session(self, session, blob_id):
        with self.lock:
            self._reap(time.monotonic())
            blob = self.blobs.get(blob_id)
            if not blob or blob["session"] != session:
                raise BridgeError("素材データが見つからないか、別セッションです。")
            return {k: blob[k] for k in ("path", "name", "mime", "size")}

    def save_output(self, session, filename, size, stream):
        filename = unquote_filename(filename)
        if not isinstance(size, int) or not 0 < size <= MAX_OUTPUT:
            raise BridgeError("書き出し動画は1B〜2GiBの範囲で指定してください。")
        with self.lock:
            self._reap(time.monotonic())
            state = self.sessions.get(session)
            if not state or time.monotonic() - state["lastSeen"] > 240:
                raise BridgeError("Tokie MCPセッションが無効です。")
        output = Path.home() / "Videos" / "TokieEditor"
        output.mkdir(parents=True, exist_ok=True)
        path = output / filename
        try:
            with path.open("xb") as target:
                remaining = size
                while remaining:
                    chunk = stream.read(min(1024 * 1024, remaining))
                    if not chunk:
                        raise BridgeError("書き出し動画の転送が途中で終わりました。")
                    target.write(chunk)
                    remaining -= len(chunk)
        except Exception:
            path.unlink(missing_ok=True)
            raise
        return {"path": str(path), "filename": filename, "sizeBytes": size}

    def close(self):
        with self.lock:
            for pending in self.pending.values():
                pending["error"] = "Tokie MCPブリッジを終了しました。"
                pending["event"].set()
            self.pending.clear()
            self.sessions.clear()
            self.queues.clear()
            self.blobs.clear()
        self.temp.cleanup()


def unquote_filename(value):
    from urllib.parse import unquote
    if not isinstance(value, str):
        raise BridgeError("出力ファイル名が不正です。")
    name = unquote(value)
    if len(name) > 120 or Path(name).name != name or "/" in name or "\\" in name or name.endswith((" ", ".")):
        raise BridgeError("出力先フォルダは指定できません。ファイル名のみ指定してください。")
    if not re.fullmatch(r"[\w .()\-]{1,110}\.(?:mp4|webm)", name, flags=re.IGNORECASE | re.UNICODE):
        raise BridgeError("MP4またはWebMのファイル名を指定してください。")
    return name


def resolve_media_path(raw_path):
    if not isinstance(raw_path, str) or not raw_path.strip():
        raise BridgeError("素材の絶対パスを指定してください。")
    path = Path(raw_path).expanduser().resolve(strict=True)
    if not path.is_file():
        raise BridgeError("素材ファイルが見つかりません。")
    extension = path.suffix.lower()
    if extension not in MEDIA_EXTENSIONS:
        raise BridgeError("Tokieが読み込める素材形式ではありません。")
    configured = os.environ.get("TOKIE_MCP_MEDIA_DIRS")
    if configured:
        roots = [Path(value).expanduser().resolve() for value in configured.split(os.pathsep) if value.strip()]
    else:
        home = Path.home()
        roots = [home / name for name in ("Downloads", "Videos", "Desktop", "Documents")]
        roots = [root.resolve() for root in roots if root.exists()]
    if not any(path.is_relative_to(root) for root in roots):
        raise BridgeError("素材はDownloads/Videos/Desktop/Documents内に置くか、TOKIE_MCP_MEDIA_DIRSを設定してください。")
    size = path.stat().st_size
    if not 0 < size <= MAX_MEDIA:
        raise BridgeError("素材は1〜256MiBの範囲で指定してください。")
    return path, size
