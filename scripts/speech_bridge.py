"""Local Tokie editor and optional AquesTalkPlayer CLI adapter."""
import sys

# The console worker also serves MCP over stdio in portable builds.
if __name__ == "__main__" and sys.argv[1:] == ["--mcp"]:
    from thumbnail_mcp import main as mcp_main
    mcp_main()
    raise SystemExit(0)

import argparse
import os
from speech_cli import voicevox, voicevox_speakers, yukkuri_linux
import json
import mimetypes
import subprocess
from win_process import hidden_run, hidden_popen
import tempfile
import threading
import time
import urllib.error
import webbrowser
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from render_jobs import JobManager, MAX_DOC, MAX_FILE
from voicevox_manager import VoicevoxManager
from update_manager import UpdateManager
from build_info import APP_VERSION
from desktop_window import default_desktop, run_desktop, report_start_error, profile_path, choose_aquestalk
from speech_settings import load_player, save_player, load_presets, save_presets
from pathlib import Path
from urllib.parse import urlsplit, unquote

ROOT = Path(sys._MEIPASS) if getattr(sys, "frozen", False) else Path(__file__).resolve().parent.parent
HOST, PORT = "127.0.0.1", int(os.environ.get("TOKIE_PORT", "8765"))
ORIGIN = f"http://{HOST}:{PORT}"

from thumbnail_bridge import ThumbnailBridge
thumbnail_bridge = ThumbnailBridge(os.environ.get("TOKIE_THUMBNAIL_BRIDGE_TOKEN"))
editor_bridge = ThumbnailBridge(os.environ.get("TOKIE_MCP_TOKEN"), operations=("status", "project", "items", "frame", "preview_edit", "edit", "seek", "history", "preview_json", "apply_json", "command"))
LIMIT = 32 * 1024 * 1024

def validate_update_apply(payload, jobs=None):
    if (not isinstance(payload, dict) or set(payload) != {"confirmed", "unsaved", "rendering"}
            or payload["confirmed"] is not True or payload["unsaved"] is not False or payload["rendering"] is not False):
        raise ValueError("未保存の編集や書き出しを確認してください")
    if jobs and jobs.active():
        raise RuntimeError("書き出し中は更新できません")


class DesktopHTTPServer(ThreadingHTTPServer):
    allow_reuse_address = False

    def server_bind(self):
        if sys.platform == "win32":
            import socket
            self.socket.setsockopt(socket.SOL_SOCKET, socket.SO_EXCLUSIVEADDRUSE, 1)
        super().server_bind()

def parse_request(data):
    if not isinstance(data, dict) or set(data) != {"voice", "text"}:
        raise ValueError("invalid request")
    voice, text = data["voice"], data["text"]
    if voice not in ("reimu", "marisa") or not isinstance(text, str) or not text.strip() or len(text) > 5000 or "\x00" in text:
        raise ValueError("invalid voice or text")
    return voice, text.strip()

def synthesize(exe, preset, text):
    with tempfile.TemporaryDirectory(prefix="tokie-voice-") as directory:
        source = Path(directory) / "speech.txt"
        output = Path(directory) / "speech.wav"
        try:
            with source.open("w", encoding="cp932", newline="\r\n") as stream:
                stream.write(text.replace("\r\n", "\n").replace("\r", "\n"))
        except UnicodeEncodeError as exc:
            raise ValueError("AquesTalkPlayerのSJISで表せない文字が含まれています") from exc
        result = hidden_run([str(exe), "/F", str(source), "/P", preset, "/W", str(output)],
                                cwd=str(exe.parent), shell=False, timeout=100,
                                stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        if result.returncode or not output.is_file():
            raise RuntimeError("AquesTalkPlayer error: " + str(result.returncode))
        if not 44 <= output.stat().st_size <= LIMIT:
            raise RuntimeError("invalid WAV size")
        data = output.read_bytes()
        if data[:4] != b"RIFF" or data[8:12] != b"WAVE":
            raise RuntimeError("invalid WAV header")
        return data

def static_file(raw, asset_root=ROOT):
    rel = unquote(urlsplit(raw).path).lstrip("/") or "index.html"
    allowed = rel in {"index.html", "sw.js", "manifest.webmanifest", "icon.svg"}
    allowed = allowed or (rel.split("/")[0] in {"engine", "ui", "assets", "presets"} and Path(rel).suffix in {".js", ".css", ".svg", ".png", ".json"})
    if not allowed:
        return None
    roots = asset_root if isinstance(asset_root, (list, tuple)) else [asset_root]
    for root in roots:
        base = Path(root).resolve()
        p = (base / rel).resolve()
        if p.is_relative_to(base) and p.is_file():
            return p
    return None

def serve(exe, presets, linux_voices=None, converter=None, dictionary=None, render_options=None, open_browser=True, desktop=False):
    jobs=JobManager(render_options) if render_options is not None else None
    voicevox_manager = VoicevoxManager()
    updates = UpdateManager(ROOT)
    maintenance = threading.RLock()
    linux_voices = linux_voices or {}
    class Handler(BaseHTTPRequestHandler):
        def log_message(self, *args):
            pass
        def allowed_host(self):
            return self.headers.get("Host") == f"{HOST}:{PORT}"
        def send_data(self, status, data, typ):
            self.send_response(status)
            self.send_header("Content-Type", typ)
            self.send_header("Content-Length", str(len(data)))
            self.send_header("Cache-Control", "no-store")
            self.send_header("X-Content-Type-Options", "nosniff")
            self.end_headers()
            self.wfile.write(data)
        def send_json(self, status, obj):
            self.send_data(status, json.dumps(obj, ensure_ascii=False).encode("utf-8"), "application/json; charset=utf-8")
        def do_GET(self):
            if not self.allowed_host():
                self.send_json(403, {"error": "host"})
                return
            if self.path == "/api/render/capabilities":
                self.send_json(200,{"enabled":jobs is not None})
                return
            if self.path == "/api/voicevox/manage/status":
                self.send_json(200, voicevox_manager.status())
                return
            if self.path == "/api/voicevox/manage/info":
                self.send_json(200, voicevox_manager.info())
                return
            if self.path == "/api/update/status":
                status = updates.status()
                status["currentVersion"] = APP_VERSION
                self.send_json(200, status)
                return
            if self.path == "/api/update/settings":
                self.send_json(200, updates.settings)
                return
            if self.path == "/api/update/history":
                self.send_json(200, updates.display_history())
                return
            if self.path.startswith("/api/render/download/"):
                if not jobs:
                    self.send_json(403,{"error":"render disabled"});return
                try:
                    with jobs.lock:
                        path=jobs.download(self.path.rsplit("/",1)[-1])
                        with path.open("rb") as source:
                            self.send_response(200)
                            self.send_header("Content-Type","video/mp4" if path.suffix==".mp4" else "video/webm")
                            self.send_header("Content-Disposition",'attachment; filename="'+path.name+'"')
                            self.send_header("Content-Length",str(path.stat().st_size))
                            self.send_header("Cache-Control","no-store")
                            self.send_header("Referrer-Policy","no-referrer")
                            self.end_headers()
                            while True:
                                chunk=source.read(1024*1024)
                                if not chunk:break
                                self.wfile.write(chunk)
                except ValueError as exc:self.send_json(400,{"error":str(exc)})
                except OSError:pass
                return
            if self.path == "/api/voicevox/speakers":
                try:
                    self.send_json(200, voicevox_speakers())
                except (ValueError, RuntimeError, OSError):
                    self.send_json(502, {"error": "VOICEVOX unavailable"})
                return
            if self.path == "/api/yukkuri/voices":
                voices = [{"id": "reimu", "name": "ゆっくり霊夢 (" + presets["reimu"] + ")"}, {"id": "marisa", "name": "ゆっくり魔理沙 (" + presets["marisa"] + ")"}] if exe or linux_voices else []
                if not exe:
                    voices = [v for v in voices if v["id"] in linux_voices]
                self.send_json(200, voices)
                return
            if self.path == "/api/yukkuri/settings":
                self.send_json(200, {"configured": bool(exe), "presets": presets})
                return
            p = static_file(self.path, updates.asset_roots())
            if p is None:
                self.send_json(404, {"error": "not found"})
                return
            typ = mimetypes.guess_type(p.name)[0] or "application/octet-stream"
            if p.suffix in {".js", ".css", ".html", ".json", ".webmanifest"}:
                typ += "; charset=utf-8"
            content = p.read_bytes()
            if desktop and p.name == "index.html":
                content = content.replace(b'<html lang="ja">', b'<html lang="ja" class="tokieDesktop">', 1)
            self.send_data(200, content, typ)
        def do_POST(self):
            nonlocal exe
            if self.path == "/api/thumbnail-bridge":
                try:
                    size = int(self.headers.get("Content-Length", "0"))
                    if not 0 < size <= 262144:
                        raise ValueError("Invalid request size")
                    self.connection.settimeout(5)
                    body = self.rfile.read(size)
                    if len(body) != size:
                        raise ValueError("Incomplete request")
                    origin = self.headers.get("Origin")
                    if (not self.allowed_host() or origin not in (None, ORIGIN)
                            or self.headers.get_content_type() != "application/json"
                            or not thumbnail_bridge.authorized(self.headers.get("X-Tokie-Thumbnail-Token"))):
                        self.send_json(403, {"error": "bridge disabled or unauthorized"})
                        return
                    result = thumbnail_bridge.handle(json.loads(body))
                    self.send_json(200, result)
                except (ValueError, TypeError, UnicodeError) as exc:
                    self.send_json(400, {"error": str(exc)[:200]})
                return
            if self.path == "/api/editor-bridge":
                try:
                    size = int(self.headers.get("Content-Length", "0"))
                    if not 0 < size <= 8 * 1024 * 1024:
                        raise ValueError("Invalid request size")
                    self.connection.settimeout(5)
                    body = self.rfile.read(size)
                    if len(body) != size:
                        raise ValueError("Incomplete request")
                    origin = self.headers.get("Origin")
                    if (not self.allowed_host() or origin not in (None, ORIGIN)
                            or self.headers.get_content_type() != "application/json"
                            or not editor_bridge.authorized(self.headers.get("X-Tokie-Editor-Token"))):
                        self.send_json(403, {"error": "bridge disabled or unauthorized"})
                        return
                    result = editor_bridge.handle(json.loads(body))
                    self.send_json(200, result)
                except (ValueError, TypeError, UnicodeError) as exc:
                    self.send_json(400, {"error": str(exc)[:200]})
                return
            if self.path == "/api/yukkuri/settings":
                if not desktop or not self.allowed_host() or self.headers.get("Origin") != ORIGIN or self.headers.get_content_type() != "application/json":
                    self.send_json(403, {"error": "origin or route"})
                    return
                try:
                    size = int(self.headers.get("Content-Length", "0"))
                    if not 0 < size <= 4096:
                        raise ValueError("invalid request")
                    updated = save_presets(json.loads(self.rfile.read(size)))
                    presets.update(updated)
                    self.send_json(200, {"presets": presets})
                except (ValueError, OSError, TypeError) as exc:
                    self.send_json(400, {"error": str(exc)[:300]})
                return
            if self.path == "/api/yukkuri/configure":
                if not desktop or not self.allowed_host() or self.headers.get("Origin") != ORIGIN or self.headers.get_content_type() != "application/json":
                    self.send_json(403, {"error": "origin or route"})
                    return
                try:
                    size = int(self.headers.get("Content-Length", "0"))
                    if not 0 < size <= 1024 or json.loads(self.rfile.read(size)) != {}:
                        raise ValueError("invalid request")
                    selected = choose_aquestalk()
                    if selected:
                        exe = save_player(selected)
                    self.send_json(200, {"configured": bool(selected)})
                except (ValueError, OSError, RuntimeError) as exc:
                    self.send_json(400, {"error": str(exc)[:300]})
                return
            if self.path.startswith("/api/render/"):
                self.render_post();return
            manager_routes = {"/api/voicevox/manage/install", "/api/voicevox/manage/cancel", "/api/voicevox/manage/start", "/api/voicevox/manage/stop"}
            if self.path in {"/api/update/check", "/api/update/apply", "/api/update/prepare", "/api/update/queue", "/api/update/cancel", "/api/update/settings"}:
                if not self.allowed_host() or self.headers.get("Origin") != ORIGIN or self.headers.get_content_type() != "application/json":
                    self.send_json(403, {"error": "origin or route"})
                    return
                try:
                    size = int(self.headers.get("Content-Length", "0"))
                    if not 0 < size <= 4096:
                        raise ValueError("invalid body size")
                    payload = json.loads(self.rfile.read(size) or b"{}")
                    with maintenance:
                        if self.path.endswith("/settings"):
                            result = updates.save_settings(payload)
                        elif self.path.endswith("/apply"):
                            validate_update_apply(payload, jobs)
                            if not updates.prepared:
                                raise RuntimeError("先に更新ファイルを取得してください")
                            result = updates.apply()
                        elif self.path.endswith("/prepare"):
                            if payload != {"confirmed": True}:
                                raise ValueError("更新確認が必要です")
                            result = updates.prepare()
                        elif self.path.endswith("/queue"):
                            if payload != {"confirmed": True}:
                                raise ValueError("更新予約の確認が必要です")
                            result = updates.prepare(defer=True)
                        else:
                            if payload != {}:
                                raise ValueError("invalid request")
                            result = updates.check() if self.path.endswith("/check") else updates.cancel_queue()
                    self.send_json(200, result)
                    if self.path.endswith("/apply"):
                        def stop_after_update():
                            while True:
                                phase = updates.status().get("phase")
                                if phase in {"restarting", "error", "installed"}:
                                    if phase == "restarting":
                                        server.shutdown()
                                    return
                                time.sleep(0.25)
                        threading.Thread(target=stop_after_update, daemon=True).start()
                except (ValueError, TypeError):
                    self.send_json(400, {"error": "invalid input"})
                except (RuntimeError, OSError, urllib.error.URLError) as exc:
                    self.send_json(400, {"error": str(exc)[:300]})
                return
            if self.path in manager_routes:
                if not self.allowed_host() or self.headers.get("Origin") != ORIGIN or self.headers.get_content_type() != "application/json":
                    self.send_json(403, {"error": "origin or route"})
                    return
                try:
                    size = int(self.headers.get("Content-Length", "0"))
                    if not 0 < size <= 4096:
                        raise ValueError("invalid body size")
                    payload = json.loads(self.rfile.read(size))
                    if self.path.endswith("/install"):
                        if not isinstance(payload, dict) or set(payload) != {"consent"}:
                            raise ValueError("invalid request")
                        result = voicevox_manager.install(payload["consent"])
                    elif payload != {}:
                        raise ValueError("invalid request")
                    elif self.path.endswith("/cancel"):
                        result = voicevox_manager.cancel()
                    elif self.path.endswith("/start"):
                        result = voicevox_manager.start()
                    else:
                        result = voicevox_manager.stop()
                    self.send_json(200, result)
                except (ValueError, TypeError):
                    self.send_json(400, {"error": "invalid input"})
                except (RuntimeError, OSError, urllib.error.URLError) as exc:
                    self.send_json(400, {"error": str(exc)[:300]})
                return
            if not self.allowed_host() or self.headers.get("Origin") != ORIGIN or self.path not in {"/api/yukkuri/synthesis", "/api/voicevox/synthesis"} or self.headers.get_content_type() != "application/json":
                self.send_json(403, {"error": "origin or route"})
                return
            if self.path == "/api/yukkuri/synthesis" and not exe and not linux_voices:
                self.send_json(503, {"error": "AquesTalk not configured"})
                return
            try:
                size = int(self.headers.get("Content-Length", "0"))
                if not 0 < size <= 65536:
                    raise ValueError("invalid body size")
                payload = json.loads(self.rfile.read(size))
                if self.path == "/api/voicevox/synthesis":
                    if not isinstance(payload, dict) or set(payload) not in ({"voice", "text"},{"voice", "text", "options"}):
                        raise ValueError("invalid request")
                    data = voicevox(payload["voice"], payload["text"], payload.get("options"))
                else:
                    voice, text = parse_request(payload)
                    if exe:
                        data = synthesize(exe, presets[voice], text)
                    elif voice in linux_voices:
                        data = yukkuri_linux(text, linux_voices[voice], converter, dictionary)
                    else:
                        raise ValueError("voice unavailable")
            except (ValueError, UnicodeError) as exc:
                self.send_json(400, {"error": str(exc)[:300]})
                return
            except (RuntimeError, OSError, subprocess.TimeoutExpired):
                self.send_json(502, {"error": "local speech engine synthesis failed"})
                return
            self.send_data(200, data, "audio/wav")
        def render_post(self):
            if not jobs or not self.allowed_host() or self.headers.get("Origin")!=ORIGIN:
                self.send_json(403,{"error":"render disabled or invalid origin"});return
            try:
                size=int(self.headers.get("Content-Length","0"))
                route=self.path.split("/")
                if len(route)==6 and route[3]=="upload":
                    if self.headers.get_content_type()!="application/octet-stream" or not 0<size<=MAX_FILE:raise ValueError("invalid upload")
                    self.connection.settimeout(60)
                    result=jobs.upload(route[4],route[5],size,self.rfile)
                else:
                    if self.headers.get_content_type()!="application/json" or not 0<size<=MAX_DOC:raise ValueError("invalid request")
                    self.connection.settimeout(60)
                    payload=json.loads(self.rfile.read(size))
                    if self.path=="/api/render/create":
                        with maintenance:
                            if updates.status().get("phase") in {"installing", "restarting"}:
                                raise RuntimeError("更新処理中は書き出しを開始できません")
                            result=jobs.create(payload)
                    elif isinstance(payload,dict) and set(payload)=={"token"} and self.path in ("/api/render/start","/api/render/status","/api/render/cancel","/api/render/discard"):
                        action=self.path.rsplit("/",1)[-1]
                        result=getattr(jobs,action)(payload["token"])
                    else:raise ValueError("invalid render route")
                self.send_json(200,result)
            except (ValueError,TypeError,KeyError,OSError,RuntimeError) as exc:
                self.send_json(400,{"error":str(exc)[:500]})
    server = DesktopHTTPServer((HOST, PORT), Handler)
    url = ORIGIN + "/"
    print(url, flush=True)
    try:
        if desktop:
            updates.start_monitor()
        if desktop:
            def on_close(safety):
                if not updates.pending_exit:
                    return True
                if not isinstance(safety, dict) or safety.get("unsaved") is not False or safety.get("rendering") is not False or (jobs and jobs.active()):
                    return False
                return updates.finish_on_exit()
            run_desktop(server, url, on_close=on_close, needs_safety=lambda: updates.pending_exit)
        else:
            if open_browser:
                webbrowser.open_new_tab(url)
            server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        updates.close()
        server.server_close()
        if jobs:jobs.close()
        voicevox_manager.close()

if __name__ == "__main__":
    if len(sys.argv) >= 3 and sys.argv[1] == "--run-render-module":
        import runpy
        module = sys.argv[2]
        if module not in {"render_browser", "render_project"}:
            raise SystemExit("Invalid render module")
        sys.argv = [module, *sys.argv[3:]]
        runpy.run_module(module, run_name="__main__", alter_sys=True)
        raise SystemExit
    if getattr(sys, "frozen", False):
        from desktop_log import initialize
        initialize()
    if len(sys.argv) == 3 and sys.argv[1] == "--desktop-update-helper":
        from desktop_update import run_helper
        try:
            run_helper(sys.argv[2])
        except Exception:
            import logging
            logging.exception("Desktop update helper exited with an error")
            raise SystemExit(1)
        raise SystemExit
    # PyInstaller windowed builds do not provide standard output streams.
    if getattr(sys, "frozen", False) and sys.platform == "win32" and (sys.stdout is None or sys.stderr is None):
        log_dir = profile_path().parent
        log_dir.mkdir(parents=True, exist_ok=True)
        log = (log_dir / "desktop.log").open("a", encoding="utf-8", buffering=1)
        if sys.stdout is None:
            sys.stdout = log
        if sys.stderr is None:
            sys.stderr = log
    parser = argparse.ArgumentParser()
    parser.add_argument("--aquestalk", type=Path)
    parser.add_argument("--reimu", default="れいむ")
    parser.add_argument("--marisa", default="まりさ")
    parser.add_argument("--f1", type=Path)
    parser.add_argument("--f2", type=Path)
    parser.add_argument("--converter", type=Path)
    parser.add_argument("--dictionary", type=Path)
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--no-browser", action="store_true", help="start the local server without opening a browser")
    mode.add_argument("--browser", action="store_true", help="open in the default browser instead of the desktop window")
    mode.add_argument("--desktop", action="store_true", help="open the Windows WebView2 desktop window")
    parser.add_argument("--render", action="store_true", help="enable local GUI render jobs")
    for key in ("font","bold-font","ag-psd","chromium"):parser.add_argument("--"+key,type=Path)
    args = parser.parse_args()
    exe = args.aquestalk.resolve() if args.aquestalk else (load_player() if sys.platform == "win32" else None)
    if exe and (not exe.is_file() or exe.name.lower() != "aquestalkplayer.exe"):
        parser.error("select installed AquesTalkPlayer.exe")
    linux_voices = {v: p.resolve() for v, p in [("reimu", args.f1), ("marisa", args.f2)] if p}
    if linux_voices and (exe or not sys.platform.startswith("linux")):
        parser.error("Linux SDK mode is separate from Windows Player mode")
    if any(not p.is_file() for p in linux_voices.values()):
        parser.error("SDK file not found")
    if bool(args.converter) != bool(args.dictionary):
        parser.error("converter and dictionary must be supplied together")
    if args.converter and (not args.converter.is_file() or not args.dictionary.is_dir()):
        parser.error("converter or dictionary not found")
    if args.desktop and sys.platform != "win32":
        parser.error("--desktop is currently Windows-only")
    desktop = args.desktop or (default_desktop(getattr(sys, "frozen", False), sys.platform) and not (args.no_browser or args.browser))
    try:
        presets = (load_presets() if sys.platform == "win32" else None) or {"reimu": args.reimu, "marisa": args.marisa}
        serve(exe, presets, linux_voices, args.converter, args.dictionary, {k:getattr(args,k) for k in ("font","bold_font","ag_psd","chromium")} if args.render else None, not args.no_browser and not desktop, desktop=desktop)
    except Exception as exc:
        if desktop:
            report_start_error(exc)
        raise
