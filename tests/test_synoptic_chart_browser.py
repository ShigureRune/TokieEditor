import os
import shutil
import subprocess
import tempfile
import unittest
from importlib.util import find_spec
from pathlib import Path

from test_audio_patch_browser import browser_path
from test_screen_container_browser import render_browser
from test_weather_browser import weather_project


@unittest.skipUnless(find_spec("playwright"), "Playwright unavailable")
class SynopticChartBrowserTests(unittest.TestCase):
    def test_chart_ui_json_and_capture(self):
        from io import BytesIO
        from PIL import Image
        from playwright.sync_api import sync_playwright

        with sync_playwright() as pw:
            browser = pw.chromium.launch(headless=True, executable_path=browser_path())
            try:
                page = browser.new_page()
                errors = []
                page.on("pageerror", lambda error: errors.append(str(error)))

                def serve(route):
                    path = render_browser.local_static(route.request.url.split("127.0.0.1:8765/", 1)[-1].split("?")[0])
                    if not path:
                        route.abort()
                    elif path.name == "index.html":
                        html = path.read_text(encoding="utf8").replace("function setPresetMode(on){",
                            "globalThis.chartTest={load:d=>nativeInstall(nativeValidate(d)),save:nativeSnapshot,"
                            "add:d=>applyCodeText(JSON.stringify(d),false),capture:async(t=.25)=>Array.from(new Uint8Array("
                            "await (await thumbnailCaptureFrame(t)).arrayBuffer()))};\nfunction setPresetMode(on){")
                        route.fulfill(content_type="text/html", body=html)
                    else:
                        route.fulfill(path=str(path))

                page.route("**/*", serve)
                page.goto(render_browser.render_url())
                doc = weather_project()
                page.evaluate("d=>chartTest.load(d)", doc)
                self.assertTrue(page.evaluate("""()=>chartTest.add([{addSkies:[{start:0,length:1,layer:5,
                    sky:{skyType:'weather',props:{skyWeatherView:'chart',skyWeatherStorms:2,skyWeatherSeed:42}}}]}])"""))
                saved = page.evaluate("()=>chartTest.save()")
                self.assertTrue(any(i.get("light", {}).get("props", {}).get("skyWeatherView") == "chart" for i in saved["items"]))
                self.assertFalse(page.evaluate("""()=>chartTest.add([{addSkies:[{start:0,length:1,layer:6,
                    sky:{skyType:'weather',props:{skyWeatherStorms:1.5}}}]}])"""))
                self.assertTrue(page.evaluate("""()=>chartTest.add([{addSkies:[{start:0,length:1,layer:6,
                    sky:{skyType:'weather',props:{skyWeatherPhysical:true,skyWeatherLandSea:false,
                    skyWeatherVaporFlow:true,skyWeatherVaporScale:50000,
                    skyWeatherWindBelts:true,skyWeatherWindBeltStrength:75,
                    skyWeatherWidth:200000000,skyWeatherDepth:200000000}}}]}])"""))
                self.assertFalse(page.evaluate("""()=>chartTest.add([{addSkies:[{start:0,length:1,layer:7,
                    sky:{skyType:'weather',props:{skyWeatherPhysical:'yes'}}}]}])"""))
                self.assertFalse(page.evaluate("""()=>chartTest.add([{addSkies:[{start:0,length:1,layer:7,
                    sky:{skyType:'weather',props:{skyWeatherWindBeltStrength:101}}}]}])"""))
                self.assertTrue(page.evaluate("""()=>chartTest.add([{addSkies:[{start:0,length:1,layer:8,
                    sky:{skyType:'environment',props:{envTerrainEnabled:true,envBiomesEnabled:true,envBiomeWeatherWeight:80}}}]}])"""))
                self.assertFalse(page.evaluate("""()=>chartTest.add([{addSkies:[{start:0,length:1,layer:9,
                    sky:{skyType:'environment',props:{envBiomeWeatherWeight:101}}}]}])"""))
                sky_id = page.evaluate("()=>chartTest.save().items.find(i=>i.light?.props?.ambientMode==='environment').id")
                self.assertTrue(page.evaluate("id=>chartTest.add([{match:{id},set:{light:{props:{envSandDetail:true,envSandKind:'red',envGrassEnabled:true,envGrassDensity:80}}}}])", sky_id))
                self.assertFalse(page.evaluate("id=>chartTest.add([{match:{id},set:{light:{props:{envGrassHeight:101}}}}])", sky_id))
                updated = page.evaluate("id=>chartTest.save().items.find(i=>i.id===id).light.props", sky_id)
                self.assertEqual(updated["envSandKind"], "red")
                self.assertEqual(updated["envGrassDensity"], 80)
                page.evaluate("d=>chartTest.load(d)", saved)
                def capture():
                    data = bytes(page.evaluate("()=>chartTest.capture()"))
                    return Image.open(BytesIO(data)).convert("RGBA").tobytes()
                first = capture()
                self.assertEqual(first, capture())
                page.locator("#tlSky").click()
                page.locator("#skyChoice").select_option("weather")
                page.locator("#skyApply").click()
                view = page.locator('[data-light-prop="skyWeatherView"]')
                view.select_option("chart")
                view.dispatch_event("change", {"bubbles": True})
                self.assertTrue(page.locator('[data-light-prop="skyWeatherStorms"]').is_visible())
                view.select_option("windBelts")
                view.dispatch_event("change", {"bubbles": True})
                self.assertTrue(page.locator('[data-light-prop="skyWeatherWindBelts"]').is_visible())
                view.select_option("vaporFlow")
                view.dispatch_event("change", {"bubbles": True})
                self.assertTrue(page.locator('[data-light-prop="skyWeatherVaporFlow"]').is_visible())
                integrated = weather_project()
                integrated["items"][-1]["light"]["props"] = {
                    "ambientMode": "environment", "envTerrainEnabled": True,
                    "envWeatherChart": True, "envWeatherEnabled": True,
                    "envTerrainScale": 5000000, "envTerrainPlateSize": 2000000,
                    "envTerrainRelief": 250, "skyWeatherPhysical": True,
                    "skyWeatherWidth": 200000000, "skyWeatherDepth": 200000000,
                    "skyLatitude": 35, "skyDate": "2026-07-01"}
                page.evaluate("d=>chartTest.load(d)", integrated)
                geographic = capture()
                self.assertNotEqual(first, geographic)
                self.assertEqual(geographic, capture())
                integrated["items"][-1]["light"]["props"].update(
                    envWeatherChart=False, envWeatherVaporPreview=True, skyWeatherVaporFlow=True, skyWeatherVaporScale=50000,
                    skyWeatherWidth=1000000, skyWeatherDepth=1000000, skyWeatherTimeScale=120)
                page.evaluate("d=>chartTest.load(d)", integrated)
                flow = capture()
                self.assertTrue(geographic != flow, "vapor preview must change the frame")
                self.assertTrue(flow == capture())
                self.assertTrue(flow != Image.open(BytesIO(bytes(page.evaluate("()=>chartTest.capture(.75)")))).convert("RGBA").tobytes(),
                    "vapor flow should advance with time")
                self.assertFalse(errors, errors)
            finally:
                browser.close()

    def test_chart_fixed_mp4_webm(self):
        if not all(shutil.which(tool) for tool in ("ffmpeg", "ffprobe")):
            if os.environ.get("TOKIE_REQUIRE_BROWSER_TEST") == "1":
                self.fail("FFmpeg and ffprobe required")
            self.skipTest("FFmpeg and ffprobe required")
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            for ext in ("mp4", "webm"):
                frames = []
                for mode in ("pressure", "chart", "geographic", "verticalWind", "windBelts", "vaporFlow"):
                    doc = weather_project()
                    doc["items"][-1]["light"]["props"].update(
                        skyWeatherView="chart" if mode == "geographic" else mode,
                        skyWeatherOpacity=100, skyWeatherStorms=2, skyWeatherSeed=42)
                    if mode in ("geographic", "verticalWind", "windBelts", "vaporFlow"):
                        doc["items"][-1]["light"]["props"].update(
                            skyWeatherPhysical=True, skyWeatherWidth=200000000,
                            skyWeatherDepth=200000000, skyLatitude=20, skyDate="2026-07-01")
                    if mode == "windBelts":
                        doc["items"][-1]["light"]["props"].update(skyWeatherWindBelts=True)
                    if mode == "vaporFlow":
                        doc["items"][-1]["light"]["props"].update(skyWeatherVaporFlow=True, skyWeatherVaporScale=50000)
                    output = root / (mode + "." + ext)
                    render_browser.render(doc, root, output, fps=1)
                    frames.append(subprocess.check_output(["ffmpeg", "-v", "error", "-i", str(output),
                        "-map", "0:v:0", "-frames:v", "1", "-pix_fmt", "rgb24", "-threads", "1",
                        "-f", "rawvideo", "pipe:1"]))
                self.assertGreater(sum(abs(a-b) for a, b in zip(frames[0], frames[1])), 10000)
                self.assertGreater(sum(abs(a-b) for a, b in zip(frames[1], frames[2])), 10000)
                self.assertGreater(sum(abs(a-b) for a, b in zip(frames[2], frames[3])), 10000)
                self.assertGreater(sum(abs(a-b) for a, b in zip(frames[3], frames[4])), 10000)
                self.assertGreater(sum(abs(a-b) for a, b in zip(frames[4], frames[5])), 10000)
