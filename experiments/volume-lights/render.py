"""Run from a checkout with Playwright, Chromium/Edge and WebGL2."""
import json
import sys
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "tests"))
from test_audio_patch_browser import browser_path

out = ROOT / "output/volume-lights"
out.mkdir(parents=True, exist_ok=True)
with sync_playwright() as pw:
    args = ["--enable-gpu", "--use-angle=d3d11"] if sys.platform == "win32" else ["--enable-gpu"]
    browser = pw.chromium.launch(headless=True, executable_path=browser_path(), args=args)
    page = browser.new_page(viewport=dict(width=1160, height=1040))
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)

    def serve(route):
        path = (ROOT / route.request.url.split("https://local.invalid/")[-1]).resolve()
        if ROOT in path.parents and path.is_file():
            route.fulfill(path=str(path))
        else:
            route.abort()

    page.route("**/*", serve)
    page.goto("https://local.invalid/experiments/volume-lights/index.html", timeout=90000)
    data = page.evaluate("window.result")
    assert data and not errors, str(errors)[:1600]
    page.locator("main").screenshot(path=out/"comparison.png")
    (out/"gpu.json").write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf8")
    print(data["gpu"])
    print([(r["medianMs"], r["samples"]) for r in data["timing"]])
    browser.close()
