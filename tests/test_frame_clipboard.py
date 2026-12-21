import os
import shutil
import unittest
from importlib.util import find_spec

from test_screen_container_browser import render_browser
from test_audio_patch_browser import browser_path


class FrameClipboardTests(unittest.TestCase):
    def test_png_clipboard(self):
        if not find_spec("playwright") or not shutil.which("ffmpeg"):
            if os.environ.get("TOKIE_REQUIRE_BROWSER_TEST") == "1":
                self.fail("Playwright and FFmpeg required")
            self.skipTest("optional Chromium integration")
        from playwright.sync_api import sync_playwright
        with sync_playwright() as pw:
            browser = pw.chromium.launch(headless=True, executable_path=browser_path())
            try:
                context = browser.new_context(permissions=["clipboard-read", "clipboard-write"])
                page = context.new_page()

                def serve(route):
                    path = render_browser.local_static(route.request.url.split("127.0.0.1:8765/", 1)[-1].split("?")[0])
                    if path:
                        route.fulfill(path=str(path))
                    else:
                        route.abort()

                page.route("**/*", serve)
                page.goto(render_browser.render_url())
                page.locator(".wsMenu summary").filter(has_text="ツール").click()
                page.get_by_text("現在のフレームをPNGとしてコピー").click()
                import time
                types = []
                for _ in range(75):
                    page.wait_for_timeout(200)
                    types = page.evaluate("async()=> (await navigator.clipboard.read()).flatMap(i=>i.types)")
                    if "image/png" in types:
                        break
                self.assertIn("image/png", types)
                result = page.evaluate("""async()=>{
                  const items=await navigator.clipboard.read();
                  const b=await items.find(i=>i.types.includes('image/png')).getType('image/png');
                  const img=await createImageBitmap(b),c=document.createElement('canvas');
                  c.width=img.width;c.height=img.height;
                  const ctx=c.getContext('2d');ctx.drawImage(img,0,0);
                  return [b.type,img.width,img.height,ctx.getImageData(0,0,1,1).data[3]];
                }""")
                self.assertEqual(result, ["image/png", 1920, 1080, 0])
            finally:
                browser.close()
