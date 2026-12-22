import os
import shutil
import subprocess
import tempfile
import unittest
from importlib.util import find_spec
from pathlib import Path

from test_audio_patch_browser import browser_path
from test_screen_container_browser import project, render_browser


def weather_project():
    doc = project()
    doc["assets"] = []
    doc["items"] = [doc["items"][1]]
    doc["items"][0]["props"]["visible"] = False
    doc["items"].append(dict(id=9, kind="light", text="weather", name="weather", asset=None,
        start=0, length=1, layer=4, worldId=1, offset=0, fadeIn=0, fadeOut=0,
        props={"visible": True}, animation={}, effects={}, light={"lightType": "ambient",
        "props": {"ambientMode": "weather", "skyWeatherView": "all"}, "keys": []}))
    return doc


@unittest.skipUnless(find_spec("playwright"), "Playwright unavailable")
class WeatherBrowserTests(unittest.TestCase):
    def test_entraining_cloud_fixed_exports(self):
        if not all(shutil.which(tool) for tool in ("ffmpeg", "ffprobe")):
            if os.environ.get("TOKIE_REQUIRE_BROWSER_TEST") == "1":
                self.fail("FFmpeg and ffprobe required")
            self.skipTest("FFmpeg and ffprobe required")
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            for ext in ("mp4", "webm"):
                frames = []
                for wet in (False, True):
                    doc = weather_project()
                    doc["items"][-1]["light"]["props"].update(
                        skyWeatherCondensation=True, skyWeatherPhysicalClouds=True,
                        skyWeatherOpacity=0, skyWeatherCloudCount=1, skyWeatherVapor=18 if wet else 0,
                        skyWeatherVaporVariation=0, skyWeatherSurfaceTemperature=20,
                        skyWeatherUpdraft=2, skyWeatherUpdraftVariation=0, skyWeatherCloudAge=500,
                        skyWeatherLiftDuration=1000, skyWeatherPressureVariation=0,
                        skyWeatherWindSpeed=0, skyWeatherTimeScale=0, skyWeatherZ=-140000,
                        skyWeatherWidth=200000, skyWeatherDepth=200000)
                    output = root / (("wet." if wet else "dry.") + ext)
                    render_browser.render(doc, root, output, fps=1)
                    frames.append(subprocess.check_output(["ffmpeg", "-v", "error", "-i", str(output),
                        "-map", "0:v:0", "-frames:v", "1", "-pix_fmt", "rgb24", "-threads", "1",
                        "-f", "rawvideo", "pipe:1"]))
                self.assertGreater(sum(abs(a-b) for a,b in zip(*frames)), 10000)

    def test_weather_cycles_export(self):
        if not all(shutil.which(tool) for tool in ("ffmpeg", "ffprobe")):
            if os.environ.get("TOKIE_REQUIRE_BROWSER_TEST") == "1":
                self.fail("FFmpeg and ffprobe required")
            self.skipTest("FFmpeg and ffprobe required")
        doc = weather_project()
        props = doc["items"][-1]["light"]["props"]
        props.update(skyWeatherCondensation=True, skyWeatherCloudCycles=True,
            skyWeatherOpacity=0, skyWeatherCloudCount=1, skyWeatherVapor=20,
            skyWeatherVaporVariation=0, skyWeatherSurfaceTemperature=20,
            skyWeatherUpdraft=3, skyWeatherUpdraftVariation=0, skyWeatherCloudAge=0,
            skyWeatherLiftDuration=100, skyWeatherPressureVariation=0,
            skyWeatherWindSpeed=0, skyWeatherTimeScale=120,
            skyWeatherZ=-140000, skyWeatherWidth=200000, skyWeatherDepth=200000)
        with tempfile.TemporaryDirectory() as tmp:
            for ext in ("mp4", "webm"):
                output = Path(tmp) / ("cycles." + ext)
                render_browser.render(doc, Path(tmp), output, fps=8)
                raw = subprocess.check_output(["ffmpeg", "-v", "error", "-i", str(output),
                    "-map", "0:v:0", "-pix_fmt", "rgb24", "-threads", "1", "-f", "rawvideo", "pipe:1"])
                size = doc["width"] * doc["height"] * 3
                self.assertEqual(len(raw), size * 8)
                frames = [raw[i*size:(i+1)*size] for i in range(8)]
                self.assertGreater(max(sum(abs(a-b) for a,b in zip(frames[0], f)) for f in frames[1:]), 10000)

    def test_condensation_appears_in_fixed_export(self):
        if not all(shutil.which(tool) for tool in ("ffmpeg", "ffprobe")):
            if os.environ.get("TOKIE_REQUIRE_BROWSER_TEST") == "1":
                self.fail("FFmpeg and ffprobe required")
            self.skipTest("FFmpeg and ffprobe required")
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            for ext in ("mp4", "webm"):
                frames = []
                for enabled in (False, True):
                    doc = weather_project()
                    props = doc["items"][-1]["light"]["props"]
                    props.update(skyWeatherCondensation=enabled, skyWeatherOpacity=0,
                        skyWeatherCloudCount=1, skyWeatherVapor=20, skyWeatherVaporVariation=0,
                        skyWeatherSurfaceTemperature=20, skyWeatherUpdraft=1,
                        skyWeatherUpdraftVariation=0, skyWeatherCloudAge=300,
                        skyWeatherLiftDuration=300, skyWeatherPressureVariation=0,
                        skyWeatherWindSpeed=0, skyWeatherTimeScale=0, skyWeatherZ=-140000,
                        skyWeatherWidth=200000, skyWeatherDepth=200000)
                    output = root / (("wet." if enabled else "dry.") + ext)
                    render_browser.render(doc, root, output, fps=1)
                    frames.append(subprocess.check_output(["ffmpeg", "-v", "error", "-i", str(output),
                        "-map", "0:v:0", "-frames:v", "1", "-pix_fmt", "rgb24", "-threads", "1",
                        "-f", "rawvideo", "pipe:1"]))
                self.assertGreater(sum(abs(a-b) for a, b in zip(*frames)), 10000)

    def test_weather_ui_json_and_fixed_capture(self):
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
                            "globalThis.weatherTest={load:d=>nativeInstall(nativeValidate(d)),save:nativeSnapshot,"
                            "add:d=>applyCodeText(JSON.stringify(d),false),capture:async()=>Array.from(new Uint8Array("
                            "await (await thumbnailCaptureFrame(0.25)).arrayBuffer()))};\nfunction setPresetMode(on){")
                        route.fulfill(content_type="text/html", body=html)
                    else:
                        route.fulfill(path=str(path))

                page.route("**/*", serve)
                page.goto(render_browser.render_url())
                doc = weather_project()
                page.evaluate("d=>weatherTest.load(d)", doc)
                def capture_pixels():
                    data = bytes(page.evaluate("()=>weatherTest.capture()"))
                    return Image.open(BytesIO(data)).convert("RGBA").tobytes()
                first = capture_pixels()
                self.assertEqual(first, capture_pixels())
                view = page.locator('[data-light-prop="skyWeatherView"]')
                page.locator("#tlSky").click()
                page.locator("#skyChoice").select_option("weather")
                page.locator("#skyApply").click()
                self.assertTrue(view.is_visible())
                view.select_option("wind")
                view.dispatch_event("change", {"bubbles": True})
                self.assertTrue(page.evaluate("()=>weatherTest.save().items.some(i=>i.light?.props?.skyWeatherView==='wind')"))
                physical = page.locator('[data-light-prop="skyWeatherPhysicalClouds"]')
                self.assertFalse(physical.is_checked())
                physical.check()
                mixing = page.locator('[data-light-prop="skyWeatherEntrainment"]')
                mixing.fill("0.6")
                mixing.dispatch_event("change", {"bubbles": True})
                self.assertTrue(page.evaluate("""()=>weatherTest.save().items.some(i=>
                    i.light?.props?.skyWeatherPhysicalClouds && i.light.props.skyWeatherEntrainment===.6)"""))
                self.assertTrue(page.evaluate("""()=>weatherTest.add([{addSkies:[{start:0,length:1,layer:5,
                    sky:{skyType:'weather',props:{skyWeatherSeed:123,skyWeatherVapor:14}}}]}])"""))
                self.assertFalse(page.evaluate("""()=>weatherTest.add([{addSkies:[{start:0,length:1,layer:6,
                    sky:{skyType:'weather',props:{skyWeatherSeed:1.5}}}]}])"""))
                self.assertNotEqual(first, capture_pixels())
                self.assertTrue(page.evaluate("""()=>weatherTest.add([{addSkies:[{start:0,length:1,layer:6,
                    sky:{skyType:'weather',props:{skyWeatherCondensation:true,skyWeatherPhysicalClouds:true,
                    skyWeatherCloudCount:1,skyWeatherOpacity:0,skyWeatherEntrainment:.5,skyWeatherLapseRate:7},
                    keys:[{field:'skyWeatherEntrainment',time:.8,value:1.5,ease:'linear'}]}}]}])"""))
                saved = page.evaluate("()=>weatherTest.save()")
                self.assertFalse(page.evaluate("""()=>weatherTest.add([{addSkies:[{start:0,length:1,layer:6,
                    sky:{skyType:'weather',props:{skyWeatherPhysicalClouds:true,skyWeatherEntrainment:-.1}}}]}])"""))
                self.assertEqual(page.evaluate("()=>weatherTest.save().items"), saved["items"])
                page.evaluate("d=>weatherTest.load(d)", saved)
                light = next(i["light"] for i in page.evaluate("()=>weatherTest.save().items")
                             if i.get("light", {}).get("props", {}).get("skyWeatherLapseRate") == 7)
                self.assertTrue(light["props"]["skyWeatherPhysicalClouds"])
                self.assertEqual(light["keys"][0]["field"], "skyWeatherEntrainment")
                self.assertEqual(light["keys"][0]["value"], 1.5)
                self.assertFalse(errors)
            finally:
                browser.close()

    def test_mp4_webm_fixed_exports(self):
        if not all(shutil.which(tool) for tool in ("ffmpeg", "ffprobe")):
            if os.environ.get("TOKIE_REQUIRE_BROWSER_TEST") == "1":
                self.fail("FFmpeg and ffprobe required")
            self.skipTest("FFmpeg and ffprobe required")
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            for ext in ("mp4", "webm"):
                output = root / ("weather." + ext)
                self.assertEqual(render_browser.render(weather_project(), root, output, fps=1), output)
                frame = subprocess.check_output(["ffmpeg", "-v", "error", "-i", str(output),
                    "-map", "0:v:0", "-frames:v", "1", "-pix_fmt", "rgb24", "-threads", "1",
                    "-f", "rawvideo", "pipe:1"])
                self.assertGreater(sum(frame), 10000)
