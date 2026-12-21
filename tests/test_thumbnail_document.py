import os
import base64
import json
import struct
import threading
import zlib
from pathlib import Path
from thumbnail_bridge import ThumbnailBridge
import unittest
from importlib.util import find_spec

from test_screen_container_browser import project, render_browser
from test_audio_patch_browser import browser_path
from thumbnail_mcp import edit as mcp_edit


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
                bridge = ThumbnailBridge("test-token-" * 4)
                page.on("pageerror", lambda e: errors.append(str(e)))

                def serve(route):
                    if route.request.url.endswith("/api/thumbnail-bridge"):
                        try:
                            self.assertTrue(bridge.authorized(route.request.headers.get("x-tokie-thumbnail-token")))
                            result = bridge.handle(route.request.post_data_json)
                            route.fulfill(json=result)
                        except ValueError:
                            route.fulfill(status=400, json={"error": "invalid"})
                        return
                    path = render_browser.local_static(route.request.url.split("127.0.0.1:8765/", 1)[-1].split("?")[0])
                    if not path:
                        route.abort()
                    elif path.name == "index.html":
                        html = path.read_text(encoding="utf8").replace(
                            "function setPresetMode(on){",
                            "globalThis.thumbTest={load:d=>nativeInstall(nativeValidate(d)),open:openThumbnail,"
                            "close:closeThumbnail,save:nativeSnapshot,import:importThumbnailItems,free:()=>thumbnailFreeRig?.value,select:()=>select(clips[0],true),edit:()=>{clips[0].text='changed'},"
                            "resample:resampleThumbnail,position:setPosition,time:()=>visualSourceTime(clips[0],position),"
                            "asset:()=>[...assets.values()][0]?.url,embed:embedThumbnailAssets,physics:()=>thumbnailEffectTime(clips[0],position),"
                            "capture:async t=>Array.from(new Uint8Array(await (await thumbnailCaptureFrame(t)).arrayBuffer()))};"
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
                page.once("dialog", lambda dialog: dialog.accept("案A"))
                page.locator("#thumbnailVariantSave").click()
                page.locator("#thumbnailCompare").click()
                page.locator("dialog[open] img").first.wait_for(timeout=30000)
                page.locator("dialog[open] button").click()
                with page.expect_download(timeout=30000) as download:
                    page.locator("#thumbnailBatch").click()
                self.assertEqual(download.value.suggested_filename, "TokieThumbnail-variants.zip")
                self.assertTrue(page.evaluate("""()=>TokieThumbnail.apply([{match:{id:2},set:{text:'JSON edit'}}])"""))
                page.evaluate("()=>thumbTest.close(true)")
                saved = page.evaluate("()=>thumbTest.save()")
                self.assertEqual(saved["items"][0]["text"], "W1")
                self.assertEqual(saved["thumbnailDocument"]["items"][0]["text"], "JSON edit")
                self.assertEqual(saved["thumbnailVariants"][0]["name"], "案A")
                mcp_copy = mcp_edit(saved, [{"addText": "MCP title"}])
                page.evaluate("d=>thumbTest.load(d)", mcp_copy)
                self.assertEqual(page.evaluate("()=>thumbTest.save().thumbnailDocument.items.length"), 2)
                page.evaluate("d=>thumbTest.load(d)", saved)
                page.evaluate("()=>thumbTest.open(false)")
                incoming = project()
                incoming["assets"] = []
                incoming["items"] = [dict(incoming["items"][1], id=99, layer=3)]
                page.evaluate("d=>thumbTest.import(d,[99],[])", incoming)
                self.assertEqual(len(page.evaluate("()=>thumbTest.save().items")), 2)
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
                # A particle's source time stays fixed as the playhead moves and after reopening.
                particle = project()
                particle["assets"] = []
                particle["items"] = [dict(particle["items"][1], kind="particle", text="snow", particle={"type": "snow"})]
                page.evaluate("d=>thumbTest.load(d)", particle)
                page.evaluate("()=>thumbTest.open(true)")
                page.evaluate("()=>thumbTest.resample(2,0.25)")
                page.evaluate("()=>thumbTest.position(0.5)")
                self.assertAlmostEqual(page.evaluate("()=>thumbTest.time()"), .25)
                page.evaluate("()=>thumbTest.close(true)")
                frozen = page.evaluate("()=>thumbTest.save()")
                self.assertTrue(frozen["thumbnailDocument"]["items"][0]["thumbnailHold"])
                page.evaluate("d=>thumbTest.load(d)", frozen)
                page.evaluate("()=>thumbTest.open(false)")
                page.evaluate("()=>thumbTest.position(0.6)")
                self.assertAlmostEqual(page.evaluate("()=>thumbTest.time()"), .25)
                page.evaluate("()=>thumbTest.close(false)")

                # Preserve the sampled time of deterministic fragment physics.
                physics = project()
                physics["assets"] = []
                physics["items"] = [dict(physics["items"][1], effects={"meshShatter": {"glyphMode": 1}})]
                page.evaluate("d=>thumbTest.load(d)", physics)
                page.evaluate("()=>thumbTest.open(true)")
                page.evaluate("()=>thumbTest.resample(2,0.25)")
                page.evaluate("()=>thumbTest.position(0.5)")
                self.assertAlmostEqual(page.evaluate("()=>thumbTest.physics()"), .25)
                first = page.evaluate("()=>thumbTest.capture(0.1)")
                second = page.evaluate("()=>thumbTest.capture(0.5)")
                self.assertEqual(first, second)
                page.evaluate("()=>{thumbTest.position(0);thumbTest.resample(2,0.75)}")
                later = page.evaluate("()=>thumbTest.capture(0.1)")
                self.assertNotEqual(first, later)
                page.evaluate("()=>thumbTest.resample(2,0.25)")
                page.evaluate("()=>thumbTest.close(true)")
                physical = page.evaluate("()=>thumbTest.save()")
                self.assertEqual(physical["thumbnailDocument"]["items"][0]["thumbnailPhysicsTime"], .25)
                page.evaluate("d=>thumbTest.load(d)", physical)
                page.evaluate("()=>thumbTest.open(false)")
                self.assertAlmostEqual(page.evaluate("()=>thumbTest.physics()"), .25)
                page.evaluate("()=>thumbTest.close(false)")

                # Embed a real PNG, then load without a media cache reference.
                def chunk(kind, data):
                    return struct.pack(">I", len(data)) + kind + data + struct.pack(">I", zlib.crc32(kind + data) & 0xffffffff)
                png = b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", 1, 1, 8, 6, 0, 0, 0))
                png += chunk(b"IDAT", zlib.compress(b"\x00\xff\x00\x00\xff")) + chunk(b"IEND", b"")
                image = project()
                image["assets"] = image["assets"][:1]
                image["items"] = [image["items"][5]]
                image["embeddedMedia"] = {"20": {"type": "image/png", "base64": base64.b64encode(png).decode()}}
                main = project()
                main["assets"] = []
                main["items"] = [main["items"][1]]
                main["thumbnailDocument"] = image
                page.evaluate("d=>thumbTest.load(d)", main)
                page.evaluate("()=>thumbTest.open(false)")
                self.assertTrue(page.evaluate("async()=>!!(await fetch(thumbTest.asset())).ok"))
                self.assertTrue(page.evaluate("""async()=>{const d=thumbTest.save();delete d.embeddedMedia;
                  await thumbTest.embed(d);return !!d.embeddedMedia[20]?.base64;}"""))
                page.evaluate("()=>thumbTest.close(true)")
                portable = page.evaluate("()=>thumbTest.save()")
                self.assertEqual(portable["thumbnailDocument"]["embeddedMedia"], image["embeddedMedia"])
                page.once("dialog", lambda dialog: dialog.accept("Portable"))
                with page.expect_download(timeout=30000) as download:
                    page.locator("button").filter(has_text="サムネ素材を埋め込んで保存").evaluate("(el)=>el.click()")
                saved_file = json.loads(Path(download.value.path()).read_text(encoding="utf8"))
                self.assertEqual(saved_file["thumbnailDocument"]["embeddedMedia"], image["embeddedMedia"])
                broken = json.loads(json.dumps(main))
                broken["thumbnailDocument"]["embeddedMedia"]["20"]["base64"] = "bad!"
                self.assertTrue(page.evaluate("d=>{try{thumbTest.load(d);return false}catch(e){return true}}", broken))

                # Connect the browser to the same queue used by the MCP endpoint.
                page.evaluate("()=>thumbTest.open(false)")
                page.get_by_role("button", name="MCP接続").click()
                page.locator('dialog[open] input[type=password]').fill("test-token-" * 4)
                page.locator('dialog[open] button[value=connect]').click()
                results = []
                def submit():
                    try:
                        results.append(bridge.handle({"action": "submit", "command": {"op": "status"}}, timeout=8))
                    except ValueError as exc:
                        results.append(str(exc))
                thread = threading.Thread(target=submit)
                thread.start()
                for _ in range(100):
                    if results:
                        break
                    page.wait_for_timeout(100)
                thread.join(timeout=1)
                self.assertTrue(results and results[0]["result"]["active"])
                results.clear()
                def edit():
                    try:
                        results.append(bridge.handle({"action": "submit", "command": {
                            "op": "apply", "commands": [{"match": {"id": 6}, "set": {"props": {"x": 17}}}]
                        }}, timeout=8))
                    except ValueError as exc:
                        results.append(str(exc))
                thread = threading.Thread(target=edit)
                thread.start()
                for _ in range(100):
                    if results:
                        break
                    page.wait_for_timeout(100)
                thread.join(timeout=1)
                self.assertEqual(results[0]["result"], {"ok": True})
                self.assertEqual(page.evaluate("()=>thumbTest.save().items[0].props.x"), 17)
                page.evaluate("()=>thumbTest.close(false)")
                self.assertFalse(errors)
            finally:
                browser.close()
