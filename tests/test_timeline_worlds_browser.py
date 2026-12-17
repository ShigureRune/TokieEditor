"""Actual timeline UI and fixed Chromium frame regression for world sections."""
import os
import shutil
import sys
import unittest
from importlib.util import find_spec
from pathlib import Path

ROOT=Path(__file__).resolve().parent.parent
sys.path.insert(0,str(ROOT/"scripts"))
import render_browser

class TimelineWorldsBrowserTests(unittest.TestCase):
    def test_world_sections_and_fixed_frame(self):
        if not find_spec("playwright"):
            if os.environ.get("TOKIE_REQUIRE_BROWSER_TEST")=="1":
                self.fail("Playwright required")
            self.skipTest("optional Chromium integration")
        from playwright.sync_api import sync_playwright
        prefix="http://127.0.0.1:8765/"
        def route_static(route):
            if not route.request.url.startswith(prefix):
                route.abort();return
            path=render_browser.local_static(route.request.url[len(prefix):].split("?",1)[0])
            if path is None:
                route.abort();return
            route.fulfill(path=str(path))
        doc={"schema":"tokie-project/1","name":"World test","width":320,"height":180,"fps":30,"layerCount":12,"position":0,"assets":[],"items":[{"id":1,"kind":"text","text":"W1","name":"W1","asset":None,"start":0,"length":2,"offset":0,"fadeIn":0,"fadeOut":0,"layer":1,"props":{"x":-60},"animation":{},"effects":{}},{"id":2,"kind":"text","text":"W2","name":"W2","asset":None,"start":0,"length":2,"offset":0,"fadeIn":0,"fadeOut":0,"layer":6,"props":{"x":60},"animation":{},"effects":{}}]}
        with sync_playwright() as pw:
            bundled=Path(pw.chromium.executable_path)
            executable=shutil.which("chromium") if not bundled.is_file() else None
            browser=pw.chromium.launch(headless=True,executable_path=executable,args=["--enable-unsafe-swiftshader"])
            try:
                for mobile in (False,True):
                    context=browser.new_context(viewport={"width":430 if mobile else 1280,"height":900},has_touch=mobile,is_mobile=mobile,service_workers="block")
                    page=context.new_page()
                    page.route("**/*",route_static)
                    page.goto(prefix,wait_until="domcontentloaded")
                    page.evaluate("d=>nativeInstall(nativeValidate(d))",doc)
                    self.assertEqual(page.locator(".tlworld").count(),1)
                    self.assertTrue(page.evaluate("()=>applyCodeText(JSON.stringify([{setTimelineWorlds:{starts:[0,4]}}]),false)"))
                    self.assertEqual(page.locator(".tlworld").count(),2)
                    before=page.evaluate("()=>nativeSnapshot()")
                    button=page.locator('[data-world-action="toggle"][data-world-start="0"]')
                    if mobile:button.tap()
                    else:button.click()
                    self.assertEqual(page.locator(".tlrow.worldCollapsed").count(),4)
                    self.assertEqual(button.get_attribute("aria-expanded"),"false")
                    self.assertEqual(page.evaluate("()=>nativeSnapshot()"),before)
                    if mobile:button.tap()
                    else:button.click()
                    self.assertEqual(page.locator(".tlrow.worldCollapsed").count(),0)
                    self.assertEqual(page.evaluate("()=>nativeValidate(nativeSnapshot()).timelineWorldStarts"),[0,4])
                    page.evaluate("()=>applyCodeHistory('undo')")
                    self.assertEqual(page.locator(".tlworld").count(),1)
                    page.evaluate("()=>applyCodeHistory('redo')")
                    self.assertEqual(page.locator(".tlworld").count(),2)
                    context.close()
                # Compare actual fixed Chromium output of the same scene with/without metadata.
                frames=[]
                for starts in (None,[0,4]):
                    page=browser.new_page(viewport={"width":800,"height":600},service_workers="block")
                    page.route("**/*",route_static)
                    page.goto(prefix+"?offlineRender=1",wait_until="domcontentloaded")
                    project=dict(doc)
                    if starts is not None:project["timelineWorldStarts"]=starts
                    page.evaluate("d=>TokieOfflineFrames.init(d,320,180)",project)
                    page.evaluate("()=>TokieOfflineFrames.frameAt(.5)")
                    frames.append(page.screenshot(clip={"x":0,"y":0,"width":320,"height":180},animations="disabled"))
                    page.close()
                self.assertEqual(frames[0],frames[1])
            finally:
                browser.close()

if __name__=="__main__":
    unittest.main()
