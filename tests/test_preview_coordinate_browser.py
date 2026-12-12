"""Browser integration check for right-click project coordinate copying."""
import json
import os
import shutil
import sys
import unittest
from importlib.util import find_spec
from pathlib import Path

ROOT=Path(__file__).resolve().parent.parent
sys.path.insert(0,str(ROOT/"scripts"))
import render_browser

class PreviewCoordinateBrowserTests(unittest.TestCase):
    def test_right_click_copies_centered_2d_coordinates(self):
        if not find_spec("playwright"):
            if os.environ.get("TOKIE_REQUIRE_BROWSER_TEST")=="1":
                self.fail("Playwright is required for preview coordinate integration")
            self.skipTest("optional preview coordinate Chromium integration")
        from playwright.sync_api import sync_playwright
        prefix="http://127.0.0.1/TokieEditor/"
        origin="http://127.0.0.1"
        def route_static(route):
            if not route.request.url.startswith(prefix):
                route.abort();return
            path=render_browser.local_static(route.request.url[len(prefix):].split("?",1)[0])
            if path is None:
                route.abort();return
            route.fulfill(path=str(path))
        with sync_playwright() as pw:
            bundled=Path(pw.chromium.executable_path)
            executable=shutil.which("chromium") if not bundled.is_file() else None
            try:
                browser=pw.chromium.launch(headless=True,executable_path=executable,args=["--enable-unsafe-swiftshader"])
            except Exception as error:
                if os.environ.get("TOKIE_REQUIRE_BROWSER_TEST")=="1":raise
                self.skipTest(f"optional Chromium coordinate integration: {error}")
            try:
                context=browser.new_context(viewport={"width":1280,"height":900},service_workers="block")
                try:context.grant_permissions(["clipboard-read","clipboard-write"],origin=origin)
                except Exception:pass
                page=context.new_page()
                page.route("**/*",route_static)
                page.goto(prefix,wait_until="domcontentloaded")
                page.on("dialog",lambda dialog:dialog.accept("coordinate test"))
                page.locator("#tlText").click()
                page.wait_for_function("document.getElementById('screen').classList.contains('project')")
                rect=page.locator("#screen").evaluate("e=>{const r=e.getBoundingClientRect();return {left:r.left,top:r.top,width:r.width,height:r.height}}")
                page.evaluate("document.getElementById('screen').addEventListener('contextmenu',e=>window.__coordinateClick={x:e.clientX,y:e.clientY},{once:true})")
                page.mouse.click(rect["left"]+rect["width"]/2,rect["top"]+rect["height"]/2,button="right")
                page.wait_for_function("document.getElementById('tlStatus').textContent.includes('座標をコピーしました:')")
                status=page.locator("#tlStatus").inner_text()
                copied_value=json.loads(status.split(": ",1)[1].split("（",1)[0])
                expected=page.evaluate("""()=>{const r=document.getElementById('screen').getBoundingClientRect(),p=window.__coordinateClick;return {x:Math.round(((p.x-r.left)/r.width-.5)*1920),y:Math.round(((p.y-r.top)/r.height-.5)*1080)}}""")
                self.assertEqual(copied_value,expected)
                self.assertLessEqual(abs(expected["x"]),4)
                self.assertLessEqual(abs(expected["y"]),4)
                if page.evaluate("!!navigator.clipboard"):
                    copied=page.evaluate("navigator.clipboard.readText()")
                    self.assertEqual(json.loads(copied),expected)
            finally:
                browser.close()

if __name__=="__main__":
    unittest.main()
