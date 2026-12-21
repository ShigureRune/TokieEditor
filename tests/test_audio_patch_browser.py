"""Cross-world audio devices in the editor and fixed Chromium exports."""
import math
import os
import shutil
import struct
import subprocess
import sys
import tempfile
import unittest
import urllib.request
import wave
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "scripts"))
import render_browser


def browser_path():
    edge = Path("C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe")
    return str(edge) if edge.is_file() else (shutil.which("google-chrome") or shutil.which("chromium"))


def project():
    def item(id, kind, layer, **extra):
        return dict(id=id, kind=kind, name=kind, text=kind, asset=None,
                    start=0, length=1, offset=0, fadeIn=0, fadeOut=0,
                    layer=layer, worldId=layer // 7 + 1, props={},
                    animation={}, effects={}) | extra
    return dict(schema="tokie-project/1", name="Audio patch", width=320, height=180,
                fps=8, layerCount=28, position=0, timelineWorldStarts=[0, 7, 14, 21],
                initialProjection="orthographic",
                assets=[dict(id=10, kind="audio", name="tone.wav", duration=1)],
                items=[item(1, "speaker", 0, audioPatch=dict(microphoneId=2)),
                       item(2, "microphone", 7, audioPatch=dict(range=2000)),
                       item(3, "audio", 8, asset=10),
                       item(4, "text", 1, text="Audio patch")])


class AudioPatchBrowserTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        try:
            from playwright.sync_api import sync_playwright
        except ImportError:
            if os.environ.get("TOKIE_REQUIRE_BROWSER_TEST") == "1":
                raise
            raise unittest.SkipTest("Playwright unavailable")
        cls.sync_playwright = staticmethod(sync_playwright)
        if not browser_path():
            with sync_playwright() as pw:
                if not Path(pw.chromium.executable_path).is_file():
                    if os.environ.get("TOKIE_REQUIRE_BROWSER_TEST") == "1":
                        raise AssertionError("Chromium unavailable")
                    raise unittest.SkipTest("Chromium unavailable")

    def test_editor_save_link_and_json(self):
        prefix = "http://127.0.0.1:8765/"

        def serve(route):
            url = route.request.url
            path = render_browser.local_static(url[len(prefix):].split("?", 1)[0]) if url.startswith(prefix) else None
            if not path:
                route.abort()
            elif path.name == "index.html":
                html = path.read_text(encoding="utf-8")
                marker = "setupOfflineFrames();\nsetupPerformance();"
                self.assertEqual(html.count(marker), 1)
                bridge = """globalThis.__patchTest={load:d=>nativeInstall(nativeValidate(d)),
                  snapshot:()=>nativeSnapshot(), select:id=>select(clips.find(c=>c.id===id),true),
                  apply:s=>applyCodeText(s,false), routes:()=>patchAudioRoutes(
                    TokieTimelineWorlds.frameIndex(clips,timelineWorldStarts,layerCount,position,
                    (c,l)=>props(c).visible&&!readLayerSettings(l).hidden)).routes.map(r=>({key:r.key,gain:r.gain}))};\n"""
                route.fulfill(content_type="text/html; charset=utf-8", body=html.replace(marker, bridge + marker))
            else:
                route.fulfill(path=str(path))

        with self.sync_playwright() as pw:
            browser = pw.chromium.launch(headless=True, executable_path=browser_path(),
                                         args=["--enable-unsafe-swiftshader"])
            try:
                page = browser.new_page()
                errors = []
                page.on("pageerror", lambda error: errors.append(str(error)))
                page.route("**/*", serve)
                page.goto(prefix, wait_until="domcontentloaded")
                page.evaluate("d=>__patchTest.load(d)", project())
                routes = page.evaluate("()=>__patchTest.routes()")
                self.assertEqual(routes[0]["key"], "patch:1:2:3")
                self.assertGreater(routes[0]["gain"], 0)
                page.evaluate("()=>__patchTest.select(1)")
                self.assertEqual(page.locator("#patchMic").input_value(), "2")
                page.locator("#patchMic").select_option("")
                self.assertIsNone(page.evaluate("()=>__patchTest.snapshot().items[0].audioPatch.microphoneId"))
                self.assertEqual(page.evaluate("()=>__patchTest.routes()"), [])
                page.locator("#patchMic").select_option("2")
                saved = page.evaluate("()=>__patchTest.snapshot()")
                page.evaluate("d=>__patchTest.load(d)", saved)
                self.assertEqual(page.evaluate("()=>__patchTest.routes()[0].key"), "patch:1:2:3")
                self.assertTrue(page.evaluate("""()=>__patchTest.apply(JSON.stringify([
                    {match:{id:2},set:{audioPatch:{range:3000}}}]))"""))
                self.assertEqual(page.evaluate("()=>__patchTest.snapshot().items[1].audioPatch.range"), 3000)
                self.assertTrue(page.evaluate("""()=>__patchTest.apply(JSON.stringify([{addAudioDevices:[
                    {kind:"microphone",name:"Second mic",start:0,length:1,layer:9,audioPatch:{range:800}},
                    {kind:"speaker",name:"Second speaker",start:0,length:1,layer:2}
                ]}]))"""))
                added = page.evaluate("()=>__patchTest.snapshot().items.slice(-2)")
                self.assertEqual(added[0]["audioPatch"]["range"], 800)
                self.assertIsNone(added[1]["audioPatch"]["microphoneId"])
                blank = project()
                blank["items"] = []
                blank["assets"] = []
                page.evaluate("d=>__patchTest.load(d)", blank)
                page.locator("#tlMicrophone").click()
                self.assertEqual(page.evaluate("()=>__patchTest.snapshot().items[0].kind"), "microphone")
                self.assertEqual(page.locator("#patchRange").input_value(), "2000")
                page.locator("#patchVolume").fill("45")
                page.locator("#patchVolume").dispatch_event("change")
                self.assertEqual(page.evaluate("()=>__patchTest.snapshot().items[0].props.volume"), 45)
                self.assertEqual(errors, [])
            finally:
                browser.close()

    def test_fixed_mp4_and_webm_audio(self):
        if not all(shutil.which(x) for x in ("ffmpeg", "ffprobe")):
            self.skipTest("FFmpeg unavailable")
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            with wave.open(str(root / "tone.wav"), "wb") as f:
                f.setparams((1, 2, 48000, 0, "NONE", "not compressed"))
                f.writeframes(b"".join(struct.pack("<h", int(8000 * math.sin(2 * math.pi * 440 * n / 48000)))
                                       for n in range(48000)))
            for ext in ("mp4", "webm"):
                output = root / ("out." + ext)
                doc = project()
                doc["items"][2].update(start=.25, length=.5)
                render_browser.render(doc, root, output, fps=8, executable=browser_path())
                pcm = subprocess.check_output(["ffmpeg", "-v", "error", "-i", str(output),
                                               "-map", "0:a:0", "-ac", "1", "-ar", "48000",
                                               "-f", "s16le", "-"])
                samples = struct.unpack("<" + "h" * (len(pcm) // 2), pcm)
                def peak(a, b):
                    return max(map(abs, samples[int(a * 48000):int(b * 48000)]))
                self.assertLess(peak(.03, .15), 100)
                self.assertGreater(peak(.35, .55), 500)
                self.assertLess(peak(.85, .95), 100)

    def test_browser_fixed_webm_audio(self):
        bundle_path = os.environ.get("TOKIE_MEDIABUNNY_BUNDLE")
        try:
            if bundle_path:
                bundle = Path(bundle_path).read_bytes()
            else:
                with urllib.request.urlopen(
                    "https://cdn.jsdelivr.net/npm/mediabunny@1.65.2/dist/bundles/mediabunny.min.mjs",
                    timeout=20,
                ) as response:
                    bundle = response.read(8 * 1024 * 1024 + 1)
        except OSError as error:
            if os.environ.get("TOKIE_REQUIRE_BROWSER_TEST") == "1":
                raise
            self.skipTest(str(error))
        self.assertLessEqual(len(bundle), 8 * 1024 * 1024)
        prefix = "http://127.0.0.1:8765/"

        def serve(route):
            url = route.request.url
            if url.startswith("https://cdn.jsdelivr.net/npm/mediabunny@1.65.2/"):
                route.fulfill(body=bundle, content_type="application/javascript",
                              headers={"Access-Control-Allow-Origin": "*"})
                return
            path = render_browser.local_static(url[len(prefix):].split("?", 1)[0]) if url.startswith(prefix) else None
            if not path:
                route.abort()
            elif path.name == "index.html":
                html = path.read_text(encoding="utf-8")
                marker = " async function startFrameExport(captureAt=null){"
                self.assertEqual(html.count(marker), 1)
                bridge = """ globalThis.__patchLoad=(doc,b64)=>{
                  nativeInstall(nativeValidate(doc));
                  const bytes=Uint8Array.from(atob(b64),c=>c.charCodeAt(0));
                  const file=new File([bytes],"tone.wav",{type:"audio/wav"});
                  const a=assets.get(10);a.file=file;a.url=URL.createObjectURL(file);
                };
                globalThis.__patchExport=async()=>{
                  by("renderBackend").value="frames";by("renderFormat").value="webm";
                  by("renderFps").value="8";by("renderWebAudio").checked=true;
                  await startFrameExport();
                  if(!webUrl)throw Error(jobStatus.textContent);
                  return Array.from(new Uint8Array(await (await fetch(webUrl)).arrayBuffer()));
                };\n"""
                route.fulfill(content_type="text/html; charset=utf-8", body=html.replace(marker, bridge + marker))
            else:
                route.fulfill(path=str(path))

        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            with wave.open(str(root / "tone.wav"), "wb") as f:
                f.setparams((1, 2, 48000, 0, "NONE", "not compressed"))
                f.writeframes(b"".join(struct.pack("<h", int(8000 * math.sin(2 * math.pi * 440 * n / 48000)))
                                       for n in range(48000)))
            import base64
            encoded = base64.b64encode((root / "tone.wav").read_bytes()).decode("ascii")
            with self.sync_playwright() as pw:
                browser = pw.chromium.launch(headless=True, executable_path=browser_path(),
                                             args=["--enable-unsafe-swiftshader"])
                try:
                    page = browser.new_page()
                    page.route("**/*", serve)
                    page.goto(prefix, wait_until="domcontentloaded")
                    page.evaluate("""([doc,b64])=>__patchLoad(doc,b64)""", [project(), encoded])
                    data = page.evaluate("()=>__patchExport()")
                finally:
                    browser.close()
            output = root / "browser.webm"
            output.write_bytes(bytes(data))
            pcm = subprocess.check_output(["ffmpeg", "-v", "error", "-i", str(output),
                                           "-map", "0:a:0", "-f", "s16le", "-"])
            samples = struct.unpack("<" + "h" * (len(pcm) // 2), pcm)
            self.assertGreater(max(map(abs, samples)), 500)


if __name__ == "__main__":
    unittest.main()
