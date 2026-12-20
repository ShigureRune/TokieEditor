import os
import unittest
from importlib.util import find_spec

from test_screen_container_browser import project, render_browser
from test_audio_patch_browser import browser_path


class ThumbnailDocumentTests(unittest.TestCase):
    def test_independent_document_roundtrip(self):
        if not find_spec("playwright"):
            if os.environ.get("TOKIE_REQUIRE_BROWSER_TEST") == "1":
                self.fail("Playwright required")
            self.skipTest("optional Chromium integration")
        from playwright.sync_api import sync_playwright
        with sync_playwright() as pw:
            browser = pw.chromium.launch(headless=True, executable_path=browser_path())
            try:
                page = browser.new_page()
                errors = []
                page.on("pageerror", lambda e: errors.append(str(e)))

                def serve(route):
                    path = render_browser.local_static(route.request.url.split("127.0.0.1:8765/", 1)[-1].split("?")[0])
                    if not path:
                        route.abort()
                    elif path.name == "index.html":
                        html = path.read_text(encoding="utf8").replace(
                            "function setPresetMode(on){",
                            "globalThis.thumbTest={load:d=>nativeInstall(nativeValidate(d)),open:openThumbnail,"
                            "close:closeThumbnail,save:nativeSnapshot,free:()=>thumbnailFreeRig?.value,select:()=>select(clips[0],true),edit:()=>{clips[0].text='changed'}};"
                            "function setPresetMode(on){")
                        route.fulfill(content_type="text/html", body=html)
                    else:
                        route.fulfill(path=str(path))

                page.route("**/*", serve)
                page.goto(render_browser.render_url())
                doc = project()
                doc["assets"] = []
                doc["items"] = [doc["items"][1]]
                page.evaluate("d=>thumbTest.load(d)", doc)
                page.evaluate("()=>thumbTest.open(true)")
                page.evaluate("()=>thumbTest.edit()")
                page.evaluate("()=>thumbTest.close(true)")
                saved = page.evaluate("()=>thumbTest.save()")
                self.assertEqual(saved["items"][0]["text"], "W1")
                self.assertEqual(saved["thumbnailDocument"]["items"][0]["text"], "changed")
                page.evaluate("d=>thumbTest.load(d)", saved)
                page.evaluate("()=>thumbTest.open(false)")
                page.evaluate("()=>thumbTest.select()")
                page.once("dialog", lambda dialog: dialog.accept("0.25"))
                page.locator("#thumbnailResample").click()
                self.assertEqual(page.evaluate("()=>thumbTest.save().items[0].offset"), 0.25)
                page.evaluate("()=>thumbTest.close(false)")
                camera_doc = project()
                camera_doc["assets"] = []
                camera_doc["items"] = [camera_doc["items"][2]]
                page.evaluate("d=>thumbTest.load(d)", camera_doc)
                page.evaluate("()=>thumbTest.open(true)")
                page.evaluate("()=>thumbTest.select()")
                page.locator("#thumbnailFly").click()
                page.keyboard.down("w")
                page.wait_for_function("()=>thumbTest.free()?.z<1999", timeout=10000)
                page.keyboard.up("w")
                page.locator("#thumbnailApplyView").click()
                status = page.locator("#tlStatus").text_content()
                page.evaluate("()=>thumbTest.close(true)")
                camera_saved = page.evaluate("()=>thumbTest.save()")
                self.assertEqual(camera_saved["items"][0]["cameraItem"]["z"], 2000)
                view = camera_saved["thumbnailDocument"]["items"][0]["cameraItem"]
                self.assertLess(min([view["z"]] + [k["frame"]["z"] for k in view.get("keys", [])]), 2000, (view,status))
                self.assertFalse(errors)
            finally:
                browser.close()
