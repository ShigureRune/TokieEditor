import os
import json
import shutil
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path
from urllib.parse import unquote

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "scripts"))
import render_browser as browser


class WorldEnvironmentBrowserTests(unittest.TestCase):
    def test_tree_contact_shadow_fixed_frame(self):
        if not all(shutil.which(tool) for tool in ("ffmpeg", "ffprobe")):
            if os.environ.get("TOKIE_REQUIRE_BROWSER_TEST") == "1":
                self.fail("FFmpeg and ffprobe required")
            self.skipTest("FFmpeg and ffprobe unavailable")
        source = json.loads((ROOT / "examples/grass-meadow.tkie").read_text(encoding="utf-8"))
        source.update(width=480, height=270, fps=1)
        for item in source["items"]:
            item["length"] = 1
        sky = next(item["light"]["props"] for item in source["items"] if item["kind"] == "light")
        camera = next(item["cameraItem"] for item in source["items"] if item["kind"] == "camera")
        sky.update(envTerrainSeed=42, envTerrainTectonics=False, envTerrainScale=12000, envTerrainRadius=150,
                   envTerrainTrees=100, envGrassEnabled=False)
        camera.update(x=-5125, y=1450, z=3500, rotationX=-12, rotationY=0)
        edge = Path(os.environ.get("ProgramFiles(x86)", "C:/Program Files (x86)")) / "Microsoft/Edge/Application/msedge.exe"
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            frames = []
            for enabled in (False, True, True):
                sky["envTerrainShadows"] = enabled
                output = root / (str(len(frames)) + ".mp4")
                browser.render(source, root, output, fps=1, start=0, end=1, executable=edge if edge.is_file() else None)
                frames.append(subprocess.check_output(["ffmpeg", "-v", "error", "-i", str(output),
                    "-map", "0:v:0", "-frames:v", "1", "-pix_fmt", "rgb24", "-threads", "1", "-f", "rawvideo", "pipe:1"]))
            self.assertGreater(sum(abs(a-b) for a,b in zip(frames[0], frames[1])), 1000)
            self.assertEqual(frames[1], frames[2])

    def test_grass_undergrowth_without_blades_fixed_exports(self):
        if not all(shutil.which(tool) for tool in ("ffmpeg", "ffprobe")):
            if os.environ.get("TOKIE_REQUIRE_BROWSER_TEST") == "1":
                self.fail("FFmpeg and ffprobe required")
            self.skipTest("FFmpeg and ffprobe unavailable")
        source = json.loads((ROOT / "examples/grass-meadow.tkie").read_text(encoding="utf-8"))
        source.update(width=320, height=180, fps=1)
        for item in source["items"]:
            item["length"] = 1
        sky = next(item["light"]["props"] for item in source["items"] if item["kind"] == "light")
        sky.update(envGrassCount=0, envGrassDensity=0, envGrassDetailScale=1)
        edge = Path(os.environ.get("ProgramFiles(x86)", "C:/Program Files (x86)")) / "Microsoft/Edge/Application/msedge.exe"
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            for ext in ("mp4", "webm"):
                frames = []
                for enabled in (False, True, True):
                    sky["envGrassEnabled"] = enabled
                    output = root / (str(len(frames)) + "." + ext)
                    browser.render(source, root, output, fps=1, start=0, end=1, executable=edge if edge.is_file() else None)
                    frames.append(subprocess.check_output(["ffmpeg", "-v", "error", "-i", str(output),
                        "-map", "0:v:0", "-frames:v", "1", "-pix_fmt", "rgb24", "-threads", "1", "-f", "rawvideo", "pipe:1"]))
                self.assertGreater(sum(abs(a-b) for a,b in zip(frames[0], frames[1])), 1000)
                self.assertEqual(frames[1], frames[2])

    def test_extended_grass_detail_fixed_exports(self):
        if not all(shutil.which(tool) for tool in ("ffmpeg", "ffprobe")):
            if os.environ.get("TOKIE_REQUIRE_BROWSER_TEST") == "1":
                self.fail("FFmpeg and ffprobe required")
            self.skipTest("FFmpeg and ffprobe unavailable")
        source = json.loads((ROOT / "examples/grass-detail-5x.tkie").read_text(encoding="utf-8"))
        source.update(width=320, height=180, fps=1)
        for item in source["items"]:
            item["length"] = 1
        sky = next(item["light"]["props"] for item in source["items"] if item["kind"] == "light")
        sky["envGrassCount"] = 10000
        edge = Path(os.environ.get("ProgramFiles(x86)", "C:/Program Files (x86)")) / "Microsoft/Edge/Application/msedge.exe"
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            for ext in ("mp4", "webm"):
                frames = []
                for scale in (1, 5):
                    sky["envGrassDetailScale"] = scale
                    output = root / ("grass-" + str(scale) + "." + ext)
                    browser.render(source, root, output, fps=1, start=0, end=1, executable=edge if edge.is_file() else None)
                    frames.append(subprocess.check_output(["ffmpeg", "-v", "error", "-i", str(output),
                        "-map", "0:v:0", "-frames:v", "1", "-pix_fmt", "rgb24", "-threads", "1", "-f", "rawvideo", "pipe:1"]))
                self.assertEqual(len(frames[1]), 320 * 180 * 3)
                self.assertGreater(sum(abs(a-b) for a,b in zip(*frames)), 1000)

    def test_grass_appearance_fixed_colors(self):
        if not all(shutil.which(tool) for tool in ("ffmpeg", "ffprobe")):
            if os.environ.get("TOKIE_REQUIRE_BROWSER_TEST") == "1":
                self.fail("FFmpeg and ffprobe required")
            self.skipTest("FFmpeg and ffprobe unavailable")
        source = json.loads((ROOT / "examples/grass-meadow.tkie").read_text(encoding="utf-8"))
        source.update(width=320, height=180, fps=1)
        for item in source["items"]:
            item["length"] = 1
        sky = next(c["light"]["props"] for c in source["items"] if c["kind"] == "light")
        edge = Path(os.environ.get("ProgramFiles(x86)", "C:/Program Files (x86)")) / "Microsoft/Edge/Application/msedge.exe"
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            for count in (0, 10000):
                frames = []
                for color in ("#30ff20", "#ff3020"):
                    sky.update(envGrassEnabled=True, envGrassCount=count, envGrassRootColor=color,
                               envGrassTipColor=color, envGrassDryColor=color)
                    output = root / ("grass-" + str(count) + "-" + color[1:] + ".mp4")
                    browser.render(source, root, output, fps=1, start=0, end=1, executable=edge if edge.is_file() else None)
                    frames.append(subprocess.check_output(["ffmpeg", "-v", "error", "-i", str(output),
                        "-map", "0:v:0", "-frames:v", "1", "-pix_fmt", "rgb24", "-threads", "1", "-f", "rawvideo", "pipe:1"]))
                self.assertGreater(sum(abs(a-b) for a,b in zip(*frames)), 1000)
            sky.update(envGrassCount=10000, skyDate="2026-01-15", skyLatitude=75, envClimateEnabled=True,
                       envGrassRootColor="#183907", envGrassTipColor="#578f1b", envGrassDryColor="#ba9e40")
            frames = []
            for seasonal in (False, True):
                sky["envGrassSeasonal"] = seasonal
                output = root / ("season-" + str(seasonal) + ".webm")
                browser.render(source, root, output, fps=1, start=0, end=1, executable=edge if edge.is_file() else None)
                frames.append(subprocess.check_output(["ffmpeg", "-v", "error", "-i", str(output),
                    "-map", "0:v:0", "-frames:v", "1", "-pix_fmt", "rgb24", "-threads", "1", "-f", "rawvideo", "pipe:1"]))
            self.assertGreater(sum(abs(a-b) for a,b in zip(*frames)), 1000)

    def test_600k_grass_fixed_exports(self):
        if not all(shutil.which(tool) for tool in ("ffmpeg", "ffprobe")):
            if os.environ.get("TOKIE_REQUIRE_BROWSER_TEST") == "1":
                self.fail("FFmpeg and ffprobe required")
            self.skipTest("FFmpeg and ffprobe unavailable")
        source = json.loads((ROOT / "examples/grass-600k.tkie").read_text(encoding="utf-8"))
        source.update(width=320, height=180, fps=1)
        for item in source["items"]:
            item["length"] = 1
        edge = Path(os.environ.get("ProgramFiles(x86)", "C:/Program Files (x86)")) / "Microsoft/Edge/Application/msedge.exe"
        executable = edge if edge.is_file() else None
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            for ext in ("mp4", "webm"):
                output = root / ("grass." + ext)
                browser.render(source, root, output, fps=1, start=0, end=1, executable=executable)
                frame = subprocess.check_output(["ffmpeg", "-v", "error", "-i", str(output),
                    "-map", "0:v:0", "-frames:v", "1", "-pix_fmt", "rgb24", "-threads", "1", "-f", "rawvideo", "pipe:1"])
                self.assertEqual(len(frame), 320 * 180 * 3)
                self.assertGreater(max(frame) - min(frame), 30)

    def test_ground_cover_fixed_exports(self):
        if not all(shutil.which(tool) for tool in ("ffmpeg", "ffprobe")):
            if os.environ.get("TOKIE_REQUIRE_BROWSER_TEST") == "1":
                self.fail("FFmpeg and ffprobe required")
            self.skipTest("FFmpeg and ffprobe unavailable")
        source = json.loads((ROOT / "examples/ground-cover.tkie").read_text(encoding="utf-8"))
        source.update(width=640, height=360, fps=1)
        for item in source["items"]:
            item["length"] = 1
        sky = next(c["light"]["props"] for c in source["items"] if c["kind"] == "light")
        camera = next(c["cameraItem"] for c in source["items"] if c["kind"] == "camera")
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            def frame(name, ext, at=0):
                output = root / (name + "." + ext)
                browser.render(source, root, output, fps=2 if at else 1, start=at, end=1)
                return subprocess.check_output(["ffmpeg", "-v", "error", "-i", str(output),
                    "-map", "0:v:0", "-frames:v", "1", "-pix_fmt", "rgb24", "-threads", "1", "-f", "rawvideo", "pipe:1"])
            sky.update(envGrassEnabled=False, envSandDetail=False)
            camera.update(x=0, y=450, z=0, rotationX=-8, rotationY=0)
            bare = frame("bare", "mp4")
            sky["envGrassEnabled"] = True
            grass = frame("grass", "mp4")
            self.assertGreater(sum(abs(a-b) for a,b in zip(bare, grass)), 1000)
            sky["envGrassWind"] = 0
            still = frame("still", "mp4", .5)
            sky["envGrassWind"] = 100
            moving = frame("moving", "mp4", .5)
            self.assertGreater(sum(abs(a-b) for a,b in zip(still, moving)), 100)
            camera.update(x=12000, y=200, z=-20000, rotationX=-12)
            sky.update(envGrassEnabled=False, envSandDetail=True, envSandKind="red")
            red = frame("red", "webm")
            sky["envSandKind"] = "black"
            black = frame("black", "webm")
            self.assertGreater(sum(abs(a-b) for a,b in zip(red, black)), 1000)

    def test_biomes_fixed_mp4_webm(self):
        if not all(shutil.which(tool) for tool in ("ffmpeg", "ffprobe")):
            if os.environ.get("TOKIE_REQUIRE_BROWSER_TEST") == "1":
                self.fail("FFmpeg and ffprobe required")
            self.skipTest("FFmpeg and ffprobe unavailable")
        source = json.loads((ROOT / "examples/earth-world.tkie").read_text(encoding="utf-8"))
        source.update(width=320, height=180, fps=1)
        source["items"] = [item for item in source["items"] if item.get("kind") == "camera" or
                           item.get("light", {}).get("props", {}).get("ambientMode") == "environment"]
        next(item for item in source["items"] if item["kind"] == "light")["layer"] = 0
        sky = next(item["light"]["props"] for item in source["items"]
                   if item.get("light", {}).get("props", {}).get("ambientMode") == "environment")
        for item in source["items"]:
            item["length"] = 1
        sky.update(envSkyEnabled=True, envTerrainEnabled=True, envTerrainSeed=42, envTerrainTectonics=False,
                   envTerrainPlateSize=2000000,
                   envTerrainScale=900, envTerrainRadius=200,
                   envTerrainRelief=120, skyLatitude=65, envWeatherEnabled=True)
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            for ext in ("mp4", "webm"):
                frames = []
                for enabled in (False, True):
                    sky["envBiomesEnabled"] = enabled
                    output = root / (str(enabled) + "." + ext)
                    browser.render(source, root, output, fps=1, start=0, end=1)
                    frames.append(subprocess.check_output(["ffmpeg", "-v", "error", "-i", str(output),
                        "-map", "0:v:0", "-frames:v", "1", "-pix_fmt", "rgb24", "-threads", "1", "-f", "rawvideo", "pipe:1"]))
                self.assertGreater(sum(abs(a-b) for a, b in zip(*frames)), 10000)

    def test_integrated_sky_and_terrain_fixed_frames(self):
        try:
            from playwright.sync_api import sync_playwright
        except ImportError:
            if os.environ.get("TOKIE_REQUIRE_BROWSER_TEST") == "1":
                self.fail("Playwright required")
            self.skipTest("Playwright unavailable")

        prefix = "http://tokie.test/TokieEditor/"
        def route_static(route):
            base = "http://127.0.0.1:8765/" if route.request.url.startswith("http://127.0.0.1:8765/") else prefix
            if not route.request.url.startswith(base):
                route.abort()
                return
            path = browser.local_static(unquote(route.request.url[len(base):].split("?", 1)[0]))
            if path is None:
                route.abort()
                return
            route.fulfill(path=str(path), content_type="application/javascript" if path.suffix in (".js", ".mjs") else None)

        with sync_playwright() as pw:
            options = {"headless": True, "args": ["--enable-unsafe-swiftshader"]}
            chrome = Path(os.environ.get("LOCALAPPDATA", "")) / "ms-playwright/chromium-1259/chrome-win64/chrome.exe"
            if chrome.is_file():
                options["executable_path"] = str(chrome)
            elif not Path(pw.chromium.executable_path).is_file():
                edge = Path(os.environ.get("ProgramFiles(x86)", "C:/Program Files (x86)")) / "Microsoft/Edge/Application/msedge.exe"
                if not edge.is_file():
                    if os.environ.get("TOKIE_REQUIRE_BROWSER_TEST") == "1":
                        self.fail("Chromium unavailable")
                    self.skipTest("Chromium unavailable")
                options["executable_path"] = str(edge)
            instance = pw.chromium.launch(**options)
            try:
                page = instance.new_page(viewport={"width": 1200, "height": 800})
                errors = []
                page.on("pageerror", lambda e: errors.append(str(e)))
                page.on("console", lambda m: errors.append(m.text) if m.type == "error" and ("shader" in m.text.lower() or "webglprogram" in m.text.lower()) else None)
                page.context.route("**/*", route_static)
                page.goto(browser.render_url("v6"), wait_until="load")
                script = """async enabled => {
                  const sky=TokieLights.createSky('environment',{envTerrainEnabled:true,envTerrainSeed:42,envTerrainTectonics:false,
                    envTerrainRadius:200,envTerrainScale:900,envTerrainRelief:120,skyDate:'2026-07-01',skyLatitude:65,
                    envBiomesEnabled:enabled,envWeatherEnabled:true,skyWeatherVaporFlow:true});
                  const base={start:0,length:2,offset:0,fadeIn:0,fadeOut:0,asset:null,text:'',animation:{},effects:{}};
                  const camera={...TokieCamera.defaultItem(),projection:'perspective',x:0,y:8000,z:20000,rotationX:-8,far:80000};
                  const doc={schema:'tokie-project/1',name:'Integrated',fps:24,width:320,height:180,layerCount:3,position:0,
                    initialProjection:'orthographic',assets:[],items:[
                    {...base,id:1,kind:'light',name:'Sky',layer:0,props:{},light:sky},
                    {...base,id:2,kind:'camera',name:'Camera',layer:1,props:{},cameraItem:camera}]};
                  await TokieOfflineFrames.init(doc,320,180);
                  await TokieOfflineFrames.frameAt(0);
                  const canvas=[...document.querySelectorAll('#cameraStage canvas')].find(c=>!c.hidden&&c.width>1&&c.getContext('webgl2'));
                  if(!canvas)return {rendered:false};
                  const gl=canvas.getContext('webgl2'),read=()=>{const p=new Uint8Array(canvas.width*canvas.height*4);gl.readPixels(0,0,canvas.width,canvas.height,gl.RGBA,gl.UNSIGNED_BYTE,p);return p;};
                  const first=read();await TokieOfflineFrames.frameAt(0);const second=read();
                  const hash=first.reduce((h,v)=>Math.imul(h^v,16777619)>>>0,2166136261);
                  return {rendered:first.some((v,i)=>i%4===3&&v>0),repeat:first.every((v,i)=>v===second[i]),hash,glError:gl.getError()};
                }"""
                result = page.evaluate(script, True)
                page.reload(wait_until="load")
                legacy = page.evaluate(script, False)
                self.assertTrue(result.get("rendered"), (result, errors))
                self.assertTrue(result.get("repeat"), result)
                self.assertNotEqual(result.get("hash"), legacy.get("hash"), (result, legacy))
                self.assertEqual(result.get("glError"), 0, result)
                self.assertFalse(errors, errors)
            finally:
                instance.close()
