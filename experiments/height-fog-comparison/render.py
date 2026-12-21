import functools
import http.server
import os
import threading
from pathlib import Path

from playwright.sync_api import sync_playwright
from PIL import Image, ImageChops

root = Path(__file__).resolve().parents[2]
out = root / "output" / "height-fog-comparison"
out.mkdir(parents=True, exist_ok=True)

class Handler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass

server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(Handler, directory=str(root)))
threading.Thread(target=server.serve_forever, daemon=True).start()
try:
    with sync_playwright() as pw:
        edge = Path(os.environ.get("ProgramFiles(x86)", "C:/Program Files (x86)")) / "Microsoft/Edge/Application/msedge.exe"
        executable = None if Path(pw.chromium.executable_path).is_file() else str(edge) if edge.is_file() else None
        browser = pw.chromium.launch(executable_path=executable, args=["--enable-unsafe-swiftshader"])
        try:
            page = browser.new_page(viewport={"width": 960, "height": 520}, device_scale_factor=1)
            errors = []
            page.on("pageerror", lambda error: errors.append(str(error)))
            page.on("console", lambda msg: errors.append(msg.text) if msg.type == "error" and "Shader Error" in msg.text else None)
            page.goto(f"http://127.0.0.1:{server.server_port}/experiments/height-fog-comparison/index.html")
            page.wait_for_function("window.ready === true", timeout=60000)
            page.locator("canvas").screenshot(path=str(out / "comparison-canvas.png"), timeout=60000)
            page.screenshot(path=str(out / "comparison.png"), full_page=True)
            if errors:
                raise RuntimeError(str(errors))
            with Image.open(out / "comparison-canvas.png") as image:
                left = image.crop((0, 0, 480, 450)).convert("RGB")
                right = image.crop((480, 0, 960, 450)).convert("RGB")
                difference = ImageChops.difference(left, right)
                if not difference.getbbox():
                    raise RuntimeError("Shadow comparison produced identical panels")
                difference.point(lambda v: min(255, v * 8)).save(out / "difference-8x.png")
        finally:
            browser.close()
finally:
    server.shutdown()
