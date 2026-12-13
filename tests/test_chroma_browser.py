"""Verify the real DOM SVG chroma mask against an underlying background."""
import io
import os
import unittest
from pathlib import Path

class ChromaBrowserTest(unittest.TestCase):
    def test_dom_color_key(self):
        try:
            from playwright.sync_api import sync_playwright
            from PIL import Image
        except ImportError:
            if os.environ.get("TOKIE_REQUIRE_BROWSER_TEST") == "1":self.fail("Playwright and Pillow required")
            self.skipTest("optional Chromium integration test")
        root=Path(__file__).resolve().parent.parent
        with sync_playwright() as pw:
            browser=pw.chromium.launch(headless=True)
            try:
                page=browser.new_page(viewport={"width":160,"height":80})
                page.set_content('<body style="margin:0;background:#0000ff"><div id="source" style="display:flex;width:160px;height:80px"><div style="width:80px;background:#00ff00"></div><div style="width:80px;background:#ff0000"></div></div></body>')
                page.add_script_tag(path=str(root/"engine/visual-filters.js"))
                page.evaluate("""()=>{document.querySelector('#source').style.filter=TokieVisualFilters.css({chroma:TokieVisualFilters.defaults('chroma')},160);}""")
                im=Image.open(io.BytesIO(page.screenshot())).convert("RGB")
                r,g,b=im.getpixel((40,40))
                self.assertTrue(b>245 and r<10 and g<10,(r,g,b))
                r,g,b=im.getpixel((120,40))
                self.assertTrue(r>245 and g<10 and b<10,(r,g,b))
            finally:browser.close()
