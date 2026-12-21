"""Editor serialization and decoded export of light shafts without a fog item."""
import io
import json
import os
import subprocess
import tempfile
import unittest
import urllib.request
from pathlib import Path

from test_audio_patch_browser import browser_path, project, render_browser
from test_fixed_container_browser import MODULE_URL


def beam_project():
    doc = project()
    doc.update(name="Standalone shaft", assets=[], items=[
        dict(id=1, kind="light", layer=0, worldId=1, text="beam", name="beam", asset=None,
             offset=0, start=0, length=.5, fadeIn=0, fadeOut=0, props={}, animation={}, effects={},
             light=dict(lightType="spot", props=dict(x=0, y=-55, z=0, range=260, angle=85, softness=5,
                        autoRange=False, intensity=550, volumeMode="air", volumeDensity=350,
                        volumeStrength=600, volumeSpread=80, volumeProfile="native", emitterVisible=False),
                        keys=[dict(field="volumeStrength", time=.375, value=0, ease="linear")]))
    ])
    return doc


def decode(path):
    from PIL import Image
    stream = subprocess.check_output(["ffprobe", "-v", "error", "-show_streams", "-of", "json", str(path)])
    codec = json.loads(stream)["streams"][0]["codec_name"]
    data = subprocess.check_output(["ffmpeg", "-v", "error", "-i", str(path),
                                    "-f", "rawvideo", "-pix_fmt", "gray", "pipe:1"])
    size = 320 * 180
    return codec, [Image.frombytes("L", (320, 180), data[i:i+size]) for i in range(0, len(data), size)]


class BeamTests(unittest.TestCase):
    def setUp(self):
        try:
            import playwright.sync_api
            import PIL
        except ImportError:
            if os.environ.get("TOKIE_REQUIRE_BROWSER_TEST") == "1":
                raise
            self.skipTest("Playwright and Pillow required")

    def check_output(self, path):
        codec, frames = decode(path)
        self.assertIn(codec, ["vp9", "av1"] if path.suffix == ".webm" else ["h264"])
        self.assertEqual(len(frames), 4)
        bright = [max(f.crop((151, 58, 169, 86)).getextrema()) for f in frames]
        self.assertGreater(bright[0], bright[-1]+10, bright)
        self.assertGreater(bright[0], frames[0].getpixel((20, 70))+10)
        return frames

    def test_pc_containers(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            for fmt in ["mp4", "webm"]:
                path = root / ("beam."+fmt)
                render_browser.render(beam_project(), root, path, fps=8, executable=browser_path())
                self.check_output(path)

    def test_aperture_after_camera_crossing(self):
        from test_portal_transport import project as portal_project, shot, light
        doc = portal_project()
        door, cam, eye, _, _ = shot(doc)
        door["screenItem"].update(lightPass=True, width=30, height=36)
        lamp = light(10, 5, 65)
        lamp["light"]["props"].update(volumeMode="air", volumeStrength=600, intensity=300,
                                      autoRange=False, range=720, volumeDensity=450)
        doc.update(assets=[], items=[door, cam, eye, lamp])
        with tempfile.TemporaryDirectory() as td:
            root = Path(td)
            path = root/"through.webm"
            render_browser.render(doc, root, path, fps=8, executable=browser_path())
            _, frames = decode(path)
            self.assertEqual(len(frames), 8)
            # Frame seven is in W2. Only a ray through the W1 aperture can glow.
            middle = frames[7].getpixel((160, 90))
            edge = frames[7].getpixel((300, 90))
            self.assertGreater(middle, edge+15, (middle, edge))

    def test_editor_and_browser_containers(self):
        from playwright.sync_api import sync_playwright
        from PIL import Image, ImageChops
        bundle = os.environ.get("TOKIE_MEDIABUNNY_BUNDLE")
        try:
            library = Path(bundle).read_bytes() if bundle else urllib.request.urlopen(MODULE_URL, timeout=20).read(8388609)
        except OSError as e:
            if os.environ.get("TOKIE_REQUIRE_BROWSER_TEST") == "1":
                raise
            self.skipTest(str(e))
        self.assertLessEqual(len(library), 8388608)
        prefix = render_browser.ORIGIN + "/"

        def serve(route):
            url = route.request.url
            path = render_browser.local_static(url[len(prefix):].split("?")[0]) if url.startswith(prefix) else None
            if url == MODULE_URL:
                route.fulfill(body=library, content_type="application/javascript", headers={"Access-Control-Allow-Origin": "*"})
            elif not path:
                route.abort()
            elif path.name == "index.html":
                html = path.read_text(encoding="utf-8")
                marker = " async function startFrameExport(captureAt=null){"
                bridge = """ globalThis.beamTest={
                  load(doc){nativeInstall(nativeValidate(doc));select(clips[0],true);show();},
                  save(){return nativeSnapshot();},
                  async export(fmt){
                   by("renderBackend").value="frames";by("renderFormat").value=fmt;
                   by("renderFps").value="8";by("renderWebAudio").checked=false;
                   await startFrameExport();
                   if(!webUrl)throw Error(jobStatus.textContent);
                   return Array.from(new Uint8Array(await (await fetch(webUrl)).arrayBuffer()));
                  }};"""
                route.fulfill(content_type="text/html; charset=utf-8", body=html.replace(marker, bridge+marker))
            else:
                route.fulfill(path=str(path))

        with tempfile.TemporaryDirectory() as tmp, sync_playwright() as pw:
            browser = pw.chromium.launch(headless=True, executable_path=browser_path(), args=["--enable-unsafe-swiftshader"])
            try:
                for fmt in ["webm", "mp4"]:
                    page = browser.new_page(service_workers="block")
                    page.route("**/*", serve)
                    page.goto(prefix, wait_until="domcontentloaded")
                    page.evaluate("d=>beamTest.load(d)", beam_project())
                    saved = page.evaluate("()=>beamTest.save()")
                    self.assertEqual(saved["items"][0]["light"]["props"]["volumeMode"], "air")
                    self.assertEqual(saved["items"][0]["light"]["keys"][0]["field"], "volumeStrength")
                    page.evaluate("d=>beamTest.load(d)", saved)
                    self.assertEqual(page.locator('[data-light-prop="volumeSpread"]').input_value(), "80")
                    # Compare the editor's actual backing canvas to decoded fixed frames.
                    png = page.evaluate("()=>document.querySelector('#tokieHeightFog').toDataURL().split(',')[1]")
                    import base64
                    preview = Image.open(io.BytesIO(base64.b64decode(png))).convert("RGBA")
                    black = Image.new("RGBA", preview.size, (0,0,0,255))
                    ref = Image.alpha_composite(black, preview).convert("L").resize((320,180))
                    path = Path(tmp) / ("web."+fmt)
                    path.write_bytes(bytes(page.evaluate("fmt=>beamTest.export(fmt)", fmt)))
                    frame = self.check_output(path)[0]
                    diff = ImageChops.difference(ref, frame)
                    self.assertLess(sum(i*v for i,v in enumerate(diff.histogram())) / (320*180), 4)
                    page.close()
            finally:
                browser.close()
