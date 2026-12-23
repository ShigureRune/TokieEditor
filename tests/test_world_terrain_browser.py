import os
import json
import sys
import unittest
from pathlib import Path
from urllib.parse import unquote

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "scripts"))
import render_browser as browser


class WorldTerrainBrowserTests(unittest.TestCase):
    def test_camera_relative_world_fixed_frames(self):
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
            if not Path(pw.chromium.executable_path).is_file() and sys.platform == "win32":
                edge = Path(os.environ.get("ProgramFiles(x86)", "C:/Program Files (x86)")) / "Microsoft/Edge/Application/msedge.exe"
                if edge.is_file():
                    options["executable_path"] = str(edge)
            instance = pw.chromium.launch(**options)
            try:
                page = instance.new_page(viewport={"width": 1400, "height": 900})
                errors, shader_errors = [], []
                page.on("pageerror", lambda e: errors.append(str(e)))
                page.on("console", lambda m: shader_errors.append(m.text) if m.type == "error" and ("shader" in m.text.lower() or "webglprogram" in m.text.lower()) else None)
                page.context.route("**/*", route_static)
                page.goto(browser.render_url("v6"), wait_until="load")
                result = page.evaluate("""async preview => {
                  const base={start:0,length:2,offset:0,fadeIn:0,fadeOut:0,asset:null,text:"",animation:{},effects:{}};
                  const width=preview?960:320,height=preview?540:180;
                  const camera={...TokieCamera.defaultItem(),projection:'perspective',x:0,y:8000,z:20000,rotationX:-8,far:80000};
                  const next={...camera,x:20000,z:-10000,y:9000};
                  const doc={schema:'tokie-project/1',name:'World',fps:24,width,height,layerCount:4,position:0,
                    initialProjection:'orthographic',assets:[],items:[
                    {...base,id:1,kind:'particle',name:'World',layer:0,props:{x:0,y:0,z:0},
                     particle:{type:'procedural',mode:'world',seed:42,worldRadius:600,worldScale:1800,worldRelief:140,worldResolution:24,worldTrees:55}},
                    {...base,id:2,kind:'camera',name:'Camera',layer:1,props:{},cameraItem:{...camera,
                     keys:[{time:0,frame:camera,ease:'linear'},{time:1,frame:next,ease:'linear'}]}},
                    {...base,id:3,kind:'light',name:'Sky',layer:2,props:{},light:TokieLights.createSky('environment',{envSunEnabled:true,envSunRotationX:55,envSunRotationY:150,envSunColor:'#fff1d9',envFogEnabled:true,envFogIntensity:8,envFogFogDistance:100000})},
                    {...base,id:4,kind:'light',name:'Ambient',layer:3,props:{},light:TokieLights.create('ambient',{intensity:35,color:'#c9e3ff'})}]};
                  await TokieOfflineFrames.init(doc,width,height);
                  await TokieOfflineFrames.frameAt(.1);
                  const canvases=[...document.querySelectorAll('#cameraStage canvas')].filter(c=>!c.hidden);
                  const glCanvas=canvases.find(c=>!c.classList.contains('tokieModelPlane')&&c.width>1&&c.height>1&&c.getContext('webgl2'));
                  if(!glCanvas)return {ready:false};
                  const gl=glCanvas.getContext('webgl2'),read=()=>{const p=new Uint8Array(glCanvas.width*glCanvas.height*4);gl.readPixels(0,0,glCanvas.width,glCanvas.height,gl.RGBA,gl.UNSIGNED_BYTE,p);return p;};
                  const a=read();await TokieOfflineFrames.frameAt(1.1);const moved=read();
                  await TokieOfflineFrames.frameAt(.1);const b=read();
                  const visible=a.some((v,i)=>i%4===3&&v>0);
                  return {ready:true,visible,moved:a.some((v,i)=>v!==moved[i]),repeat:a.every((v,i)=>v===b[i]),...(visible?{}:{debug:{
                    canvases:canvases.map(c=>[c.className,c.width,c.height,c.hidden,c.style.cssText.slice(0,90)]).filter(x=>x[1]>1).slice(-15),
                    worldLoaded:typeof TokieWorldTerrain,
                    notice:document.querySelector('#status')?.textContent,glError:gl.getError()}})};
                }""", bool(os.environ.get("TOKIE_WORLD_PREVIEW")))
                self.assertTrue(all(result.values()), (result, errors, shader_errors))
                self.assertFalse(errors, errors)
                self.assertFalse(shader_errors, shader_errors)
                # The same fixed frame must change when either feature is disabled.
                source = json.loads((ROOT / "examples/earth-world.tkie").read_text(encoding="utf-8"))
                frames = []
                for shadows, reflections in ((True, True), (False, True), (True, False)):
                    doc = json.loads(json.dumps(source))
                    world = next(c["particle"] for c in doc["items"] if c.get("kind") == "particle")
                    world.update(worldShadows=shadows, worldReflections=reflections)
                    next(c["light"]["props"] for c in doc["items"] if c.get("name") == "太陽と大気")["skyCloudEnabled"] = False
                    page.goto(browser.render_url("v6"), wait_until="load")
                    page.evaluate("async doc => { await TokieOfflineFrames.init(doc,320,180); await TokieOfflineFrames.frameAt(0); }", doc)
                    frames.append(page.locator("#cameraStage").screenshot())
                self.assertNotEqual(frames[0], frames[1], "terrain shadows must affect the frame")
                self.assertNotEqual(frames[0], frames[2], "water reflections must affect the frame")
                self.assertFalse(errors, errors)
                self.assertFalse(shader_errors, shader_errors)
                if os.environ.get("TOKIE_WORLD_PREVIEW"):
                    doc = json.loads((ROOT / "examples/earth-world.tkie").read_text(encoding="utf-8"))
                    page.goto(browser.render_url("v6"), wait_until="load")
                    await_result = page.evaluate("""async doc => {
                      await TokieOfflineFrames.init(doc,960,540);
                      await TokieOfflineFrames.frameAt(0);
                      return true;
                    }""", doc)
                    self.assertTrue(await_result)
                    page.locator("#cameraStage").screenshot(path=os.environ["TOKIE_WORLD_PREVIEW"])
            finally:
                instance.close()
