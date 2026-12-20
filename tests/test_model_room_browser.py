import json
import os
import shutil
import struct
import sys
import unittest
from pathlib import Path

ROOT=Path(__file__).resolve().parent.parent
sys.path.insert(0,str(ROOT/"scripts"))
import render_browser
from test_screen_container_browser import glb_fixture


class ModelRoomBrowserTest(unittest.TestCase):
    def test_import_light_and_export(self):
        try:
            from playwright.sync_api import sync_playwright
        except ImportError:
            if os.environ.get("TOKIE_REQUIRE_BROWSER_TEST")=="1":
                raise
            self.skipTest("Playwright unavailable")
        edge=Path("C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe")
        executable=str(edge) if edge.is_file() else shutil.which("chromium")
        prefix="http://127.0.0.1:8765/"
        def serve(route):
            url=route.request.url
            path=render_browser.local_static(url[len(prefix):].split("?")[0]) if url.startswith(prefix) else None
            if path:
                route.fulfill(path=str(path))
            else:
                route.abort()
        with sync_playwright() as pw:
            if not executable and not Path(pw.chromium.executable_path).is_file():
                if os.environ.get("TOKIE_REQUIRE_BROWSER_TEST")=="1":
                    self.fail("Chromium unavailable")
                self.skipTest("Chromium unavailable")
            browser=pw.chromium.launch(headless=True,executable_path=executable,args=["--enable-unsafe-swiftshader"])
            try:
                page=browser.new_page(accept_downloads=True)
                errors=[]
                page.on("pageerror",lambda e:errors.append(str(e)))
                page.route("**/*",serve)
                page.goto(prefix,wait_until="domcontentloaded")
                page.locator("#modelingOpen").evaluate("(el)=>el.click()")
                try:
                    page.wait_for_function("()=>!document.querySelector('#modelingAdd').disabled",timeout=12000)
                except Exception:
                    self.fail(f"{page.locator('#modelingStatus').inner_text()} / {errors}")
                page.locator("#modelingImportGLB").set_input_files({
                    "name":"sample.glb","mimeType":"model/gltf-binary","buffer":glb_fixture()})
                page.wait_for_function("()=>document.querySelector('#modelingObjects').options.length===1")
                page.locator("#modelingAddLight").click()
                page.locator("#modelingLightFields summary").click()
                page.locator("#modeling-intensity").fill("25")
                page.locator("#modelingApply").click()
                with page.expect_download() as event:
                    page.locator("#modelingGLB").click()
                data=Path(event.value.path()).read_bytes()
                size=struct.unpack_from("<I",data,12)[0]
                document=json.loads(data[20:20+size])
                self.assertIn("KHR_lights_punctual",document.get("extensionsUsed",[]))
                self.assertTrue(document.get("meshes"))
                with page.expect_download() as saved:
                    page.locator("#modelingSave").click()
                source=Path(saved.value.path()).read_bytes()
                page.once("dialog",lambda d:d.accept())
                page.locator("#modelingReset").click()
                page.locator("#modelingLoad").set_input_files({
                    "name":"room.json","mimeType":"application/json","buffer":source})
                page.wait_for_function("()=>document.querySelector('#modelingObjects').options.length===2")
            finally:
                browser.close()
