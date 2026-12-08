"""Local Tokie editor and optional AquesTalkPlayer CLI adapter."""
import argparse
import json
import mimetypes
import subprocess
import tempfile
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path
from urllib.parse import urlsplit, unquote

ROOT = Path(__file__).resolve().parent.parent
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

def static_file(raw):
    rel = unquote(urlsplit(raw).path).lstrip("/") or "index.html"
    p = (ROOT / rel).resolve()
    if not p.is_relative_to(ROOT) or not p.is_file():
        return None
    allowed = rel in {"index.html", "sw.js", "manifest.webmanifest", "icon.svg"}
    allowed = allowed or (rel.split("/")[0] in {"engine", "ui", "assets", "presets"} and p.suffix in {".js", ".css", ".svg", ".png", ".json"})
    return p if allowed else None

def serve(exe, presets):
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
            if self.path == "/api/yukkuri/voices":
                voices = [{"id": "reimu", "name": "ゆっくり霊夢 (AquesTalk1 f1)"}, {"id": "marisa", "name": "ゆっくり魔理沙 (AquesTalk1 f2)"}] if exe else []
                self.send_json(200, voices)
                return
            p = static_file(self.path)
            if p is None:
                self.send_json(404, {"error": "not found"})
                return
            typ = mimetypes.guess_type(p.name)[0] or "application/octet-stream"
            if p.suffix in {".js", ".css", ".html", ".json", ".webmanifest"}:
                typ += "; charset=utf-8"
            self.send_data(200, p.read_bytes(), typ)
        def do_POST(self):
            if not self.allowed_host() or self.headers.get("Origin") != ORIGIN or self.path != "/api/yukkuri/synthesis" or self.headers.get_content_type() != "application/json":
                self.send_json(403, {"error": "origin or route"})
                return
            if not exe:
                self.send_json(503, {"error": "AquesTalkPlayer not configured"})
                return
            try:
                size = int(self.headers.get("Content-Length", "0"))
                if not 0 < size <= 65536:
                    raise ValueError("invalid body size")
                voice, text = parse_request(json.loads(self.rfile.read(size)))
                data = synthesize(exe, presets[voice], text)
            except (ValueError, UnicodeError):
                self.send_json(400, {"error": "invalid input"})
                return
            except (RuntimeError, OSError, subprocess.TimeoutExpired):
                self.send_json(502, {"error": "AquesTalkPlayer synthesis failed; verify presets"})
                return
            self.send_data(200, data, "audio/wav")
    server = HTTPServer((HOST, PORT), Handler)
    print(ORIGIN + "/")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()

if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--aquestalk", type=Path)
    parser.add_argument("--reimu", default="れいむ")
    parser.add_argument("--marisa", default="まりさ")
    args = parser.parse_args()
    exe = args.aquestalk.resolve() if args.aquestalk else None
    if exe and (not exe.is_file() or exe.name.lower() != "aquestalkplayer.exe"):
        parser.error("select installed AquesTalkPlayer.exe")
    serve(exe, {"reimu": args.reimu, "marisa": args.marisa})
