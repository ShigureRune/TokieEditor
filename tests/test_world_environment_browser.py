import os
import sys
import unittest
from pathlib import Path
from urllib.parse import unquote

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "scripts"))
import render_browser as browser


class WorldEnvironmentBrowserTests(unittest.TestCase):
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
                result = page.evaluate("""async () => {
                  const sky=TokieLights.createSky('environment',{envTerrainEnabled:true,envTerrainSeed:42,
                    envTerrainRadius:200,envTerrainScale:900,envTerrainRelief:120,skyDate:'2026-07-01',skyLatitude:35});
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
                  return {rendered:first.some((v,i)=>i%4===3&&v>0),repeat:first.every((v,i)=>v===second[i]),glError:gl.getError()};
                }""")
                self.assertTrue(result.get("rendered"), (result, errors))
                self.assertTrue(result.get("repeat"), result)
                self.assertEqual(result.get("glError"), 0, result)
                self.assertFalse(errors, errors)
            finally:
                instance.close()
