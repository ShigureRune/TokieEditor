"""Local Tokie editor and optional AquesTalkPlayer CLI adapter."""
import argparse
import sys
from speech_cli import voicevox, voicevox_speakers, yukkuri_linux
import json
import mimetypes
import subprocess
import tempfile
import threading
import time
import urllib.error
import webbrowser
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from render_jobs import JobManager, MAX_DOC, MAX_FILE
from tokie_mcp_bridge import TokieMcpBridge, BridgeError, MAX_JSON as MCP_MAX_JSON, MAX_MEDIA as MCP_MAX_MEDIA, MAX_OUTPUT as MCP_MAX_OUTPUT
from voicevox_manager import VoicevoxManager
from update_manager import UpdateManager
from build_info import APP_VERSION
from pathlib import Path
from urllib.parse import urlsplit, unquote

ROOT = Path(sys._MEIPASS) if getattr(sys, "frozen", False) else Path(__file__).resolve().parent.parent
HOST, PORT = "127.0.0.1", 8765
ORIGIN = f"http://{HOST}:{PORT}"
LIMIT = 32 * 1024 * 1024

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
        source.write_text(text, encoding="utf-8-sig")
        result = subprocess.run([str(exe), "/F", str(source), "/P", preset, "/W", str(output)],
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

def serve(exe, presets, linux_voices=None, converter=None, dictionary=None, render_options=None, open_browser=True):
    jobs=JobManager(render_options) if render_options is not None else None
    mcp_bridge = TokieMcpBridge()
    voicevox_manager = VoicevoxManager()
    updates = UpdateManager(ROOT)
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
        def send_file(self, status, path, typ):
            path = Path(path)
            self.send_response(status)
            self.send_header("Content-Type", typ)
            self.send_header("Content-Length", str(path.stat().st_size))
            self.send_header("Cache-Control", "no-store")
            self.send_header("X-Content-Type-Options", "nosniff")
            self.send_header("Cross-Origin-Resource-Policy", "same-origin")
            self.end_headers()
            with path.open("rb") as source:
                while True:
                    chunk = source.read(1024 * 1024)
                    if not chunk:
                        break
                    self.wfile.write(chunk)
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
                voices = [{"id": "reimu", "name": "ゆっくり霊夢 (AquesTalk1 f1)"}, {"id": "marisa", "name": "ゆっくり魔理沙 (AquesTalk1 f2)"}] if exe or linux_voices else []
                if not exe:
                    voices = [v for v in voices if v["id"] in linux_voices]
                self.send_json(200, voices)
                return
            p = static_file(self.path, updates.asset_roots())
            if p is None:
                self.send_json(404, {"error": "not found"})
                return
            typ = mimetypes.guess_type(p.name)[0] or "application/octet-stream"
            if p.suffix in {".js", ".css", ".html", ".json", ".webmanifest"}:
                typ += "; charset=utf-8"
            self.send_data(200, p.read_bytes(), typ)
        def do_POST(self):
            if self.path.startswith("/api/mcp/"):
                self.mcp_post();return
            if self.path.startswith("/api/render/"):
                self.render_post();return
            manager_routes = {"/api/voicevox/manage/install", "/api/voicevox/manage/cancel", "/api/voicevox/manage/start", "/api/voicevox/manage/stop"}
            if self.path in {"/api/update/check", "/api/update/apply"}:
                if not self.allowed_host() or self.headers.get("Origin") != ORIGIN or self.headers.get_content_type() != "application/json":
                    self.send_json(403, {"error": "origin or route"})
                    return
                try:
                    size = int(self.headers.get("Content-Length", "0"))
                    if size > 1024:
                        raise ValueError("invalid body size")
                    payload = json.loads(self.rfile.read(size) or b"{}")
                    if payload != {}:
                        raise ValueError("invalid request")
                    result = updates.check() if self.path.endswith("/check") else updates.apply()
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
            except (ValueError, UnicodeError):
                self.send_json(400, {"error": "invalid input"})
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
                    if self.path=="/api/render/create":result=jobs.create(payload)
                    elif isinstance(payload,dict) and set(payload)=={"token"} and self.path in ("/api/render/start","/api/render/status","/api/render/cancel","/api/render/discard"):
                        action=self.path.rsplit("/",1)[-1]
                        result=getattr(jobs,action)(payload["token"])
                    else:raise ValueError("invalid render route")
                self.send_json(200,result)
            except (ValueError,TypeError,KeyError,OSError,RuntimeError) as exc:
                self.send_json(400,{"error":str(exc)[:500]})
        def mcp_json(self, maximum=MCP_MAX_JSON):
            size = int(self.headers.get("Content-Length", "0"))
            if not 0 < size <= maximum or self.headers.get_content_type() != "application/json":
                raise BridgeError("MCP要求のサイズまたは形式が不正です。")
            payload = json.loads(self.rfile.read(size))
            if not isinstance(payload, dict):
                raise BridgeError("MCP要求はJSONオブジェクトにしてください。")
            return payload
        def mcp_page_request(self):
            return self.allowed_host() and self.headers.get("Origin") == ORIGIN
        def mcp_post(self):
            if not self.allowed_host():
                self.send_json(403, {"error": "host"});return
            try:
                if self.path == "/api/mcp/blob":
                    if not mcp_bridge.authorized(self.headers.get("Authorization")) or self.headers.get_content_type() != "application/octet-stream":
                        raise BridgeError("Tokie MCP認証に失敗しました。")
                    size = int(self.headers.get("Content-Length", "0"))
                    if not 0 < size <= MCP_MAX_MEDIA:
                        raise BridgeError("素材は1〜256MiBの範囲で指定してください。")
                    result = mcp_bridge.store_blob(self.headers.get("X-Tokie-Mcp-Filename", ""), self.headers.get("X-Tokie-Mcp-Mime", "application/octet-stream"), size, self.rfile)
                    self.send_json(200, result);return
                if self.path == "/api/mcp/call":
                    if not mcp_bridge.authorized(self.headers.get("Authorization")):
                        raise BridgeError("Tokie MCP認証に失敗しました。")
                    payload = self.mcp_json()
                    if set(payload) != {"tool", "arguments"}:
                        raise BridgeError("Tokie MCP要求の項目が不正です。")
                    result = mcp_bridge.submit(payload["tool"], payload["arguments"])
                    self.send_json(200, result);return
                if self.path == "/api/mcp/output":
                    if not self.mcp_page_request() or self.headers.get_content_type() != "application/octet-stream":
                        raise BridgeError("MCP出力要求のOriginまたは形式が不正です。")
                    size = int(self.headers.get("Content-Length", "0"))
                    if not 0 < size <= MCP_MAX_OUTPUT:
                        raise BridgeError("動画書き出しサイズを確認してください。")
                    result = mcp_bridge.save_output(self.headers.get("X-Tokie-Mcp-Session", ""), self.headers.get("X-Tokie-Mcp-Filename", ""), size, self.rfile)
                    self.send_json(200, result);return
                if self.path not in {"/api/mcp/session", "/api/mcp/heartbeat", "/api/mcp/next", "/api/mcp/complete", "/api/mcp/blob/read"} or not self.mcp_page_request():
                    raise BridgeError("MCPページ要求のOriginまたはルートが不正です。")
                payload = self.mcp_json()
                if self.path == "/api/mcp/session":
                    if payload:
                        raise BridgeError("MCPセッション要求が不正です。")
                    result = {"sessionId": mcp_bridge.register()}
                elif self.path in {"/api/mcp/heartbeat", "/api/mcp/next"}:
                    if set(payload) != {"sessionId", "focused", "visible"} or type(payload["focused"]) is not bool or type(payload["visible"]) is not bool:
                        raise BridgeError("MCPセッション情報が不正です。")
                    if self.path.endswith("/next"):
                        result = {"request": mcp_bridge.next_request(payload["sessionId"], payload["focused"], payload["visible"])}
                    else:
                        result = mcp_bridge.heartbeat(payload["sessionId"], payload["focused"], payload["visible"])
                elif self.path == "/api/mcp/complete":
                    if set(payload) - {"sessionId", "requestId", "result", "error"} or not {"sessionId", "requestId"} <= set(payload) or ("error" in payload and not isinstance(payload["error"], str)):
                        raise BridgeError("MCP応答の項目が不正です。")
                    result = mcp_bridge.complete(payload["sessionId"], payload["requestId"], payload.get("result"), payload.get("error"))
                else:
                    if set(payload) != {"sessionId", "blobId"}:
                        raise BridgeError("MCP素材要求の項目が不正です。")
                    blob = mcp_bridge.blob_for_session(payload["sessionId"], payload["blobId"])
                    self.send_file(200, blob["path"], blob["mime"]);return
                self.send_json(200, result)
            except (ValueError, TypeError, KeyError, OSError, json.JSONDecodeError) as exc:
                self.send_json(400, {"error": str(exc)[:500]})
    server = ThreadingHTTPServer((HOST, PORT), Handler)
    url = ORIGIN + "/"
    print(url, flush=True)
    if open_browser:
        webbrowser.open_new_tab(url)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()
        if jobs:jobs.close()
        voicevox_manager.close()
        mcp_bridge.close()

if __name__ == "__main__":
    if len(sys.argv) > 1 and sys.argv[1] == "--render-worker":
        if len(sys.argv) < 3 or sys.argv[2] not in {"ffmpeg", "browser"}:
            sys.stderr.write("Tokie render worker requires 'ffmpeg' or 'browser'.\n")
            raise SystemExit(2)
        backend = sys.argv[2]
        if backend == "browser":
            from render_browser import main as render_main
            script_name = "render_browser.py"
        else:
            from render_project import main as render_main
            script_name = "render_project.py"
        sys.argv = [script_name, *sys.argv[3:]]
        render_main()
        raise SystemExit(0)
    parser = argparse.ArgumentParser()
    parser.add_argument("--aquestalk", type=Path)
    parser.add_argument("--reimu", default="れいむ")
    parser.add_argument("--marisa", default="まりさ")
    parser.add_argument("--f1", type=Path)
    parser.add_argument("--f2", type=Path)
    parser.add_argument("--converter", type=Path)
    parser.add_argument("--dictionary", type=Path)
    parser.add_argument("--no-browser", action="store_true", help="start the local server without opening a browser")
    parser.add_argument("--render", action="store_true", help="enable local GUI render jobs")
    parser.add_argument("--no-render", action="store_true", help="disable local GUI render jobs in the desktop build")
    parser.add_argument("--mcp", action="store_true", help="run the local MCP stdio server for Codex")
    for key in ("font","bold-font","ag-psd","chromium"):parser.add_argument("--"+key,type=Path)
    args = parser.parse_args()
    if args.mcp:
        from tokie_mcp_server import run_stdio
        run_stdio()
        raise SystemExit(0)
    exe = args.aquestalk.resolve() if args.aquestalk else None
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
    render_enabled = not args.no_render and (args.render or getattr(sys, "frozen", False))
    serve(exe, {"reimu": args.reimu, "marisa": args.marisa}, linux_voices, args.converter, args.dictionary, {k:getattr(args,k) for k in ("font","bold_font","ag_psd","chromium")} if render_enabled else None, not args.no_browser)
