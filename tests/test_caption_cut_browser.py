import os
import sys
import unittest
from pathlib import Path
from urllib.parse import unquote

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "scripts"))
import render_browser as browser


class CaptionCutBrowserTests(unittest.TestCase):
    def test_v6_geometry_and_fixed_frames(self):
        try:
            from playwright.sync_api import sync_playwright
        except ImportError:
            if os.environ.get("TOKIE_REQUIRE_BROWSER_TEST") == "1":
                self.fail("Playwright required")
            self.skipTest("Playwright unavailable")

        def route_static(route):
            base = "http://127.0.0.1:8765/"
            if not route.request.url.startswith(base):
                route.abort()
                return
            path = browser.local_static(unquote(route.request.url[len(base):].split("?")[0]))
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
            chromium = pw.chromium.launch(**options)
            try:
                page = chromium.new_page(viewport={"width": 320, "height": 180}, service_workers="block")
                errors = []
                page.on("pageerror", lambda error: errors.append(str(error)))
                page.context.route("**/*", route_static)
                page.goto(browser.render_url("v6"), wait_until="load")
                page.wait_for_function("typeof TokieOfflineFrames !== 'undefined'")
                geometry = page.evaluate("""async () => {
                  const spec={text:'B8O 時描',size:70,lineHeight:1.2,stroke:0,strokeColor:'#000000',font:'700 70px sans-serif',anchor:[50,50]};
                  const p={extrusionDepth:16,bevelEnabled:true,bevelSize:2,bevelThickness:2};
                  const model=await TokieCaption3DV6.load(spec,p,{},true);
                  const counts=[];
                  try {
                    for(const axis of ['x','y','z'])for(const position of [-90,-55,-25,0,23,60,90]){
                      try{model.updateGeometry({...p,captionCutEnabled:true,captionCutAxis:axis,captionCutPosition:position});}
                      catch(error){throw Error(axis+' '+position+' '+error.message);}
                      const g=model.model.geometry;
                      counts.push({axis,position,vertices:g.getAttribute('position').count,finite:Array.from(g.getAttribute('position').array).every(Number.isFinite)});
                    }
                    model.updateGeometry({...p,captionCutEnabled:false});
                    return {counts,restored:model.model.geometry.getAttribute('position').count>0};
                  } finally {model.dispose();}
                }""")
                self.assertTrue(geometry["restored"], geometry)
                self.assertTrue(all(row["vertices"] > 0 and row["finite"] for row in geometry["counts"]), geometry)
                fixed = page.evaluate("""async () => {
                  const doc={schema:'tokie-project/1',name:'Caption cut',fps:24,width:320,height:180,
                    layerCount:4,position:0,initialProjection:'orthographic',assets:[],items:[{
                      id:1,kind:'text',text:'B8O',name:'Cut',asset:null,start:0,length:.5,offset:0,
                      fadeIn:0,fadeOut:0,layer:0,props:{x:0,y:0,fontSize:64,rotationY:35},
                      animation:{'material.captionCutPosition':{values:[-65,65],easing:'linear'}},effects:{},
                      material:{...TokieMaterials.preset('gold'),captionCutEnabled:true,captionCutAxis:'x',captionCutPosition:0}
                    }, {
                      id:2,kind:'text',text:'B8O',name:'Full',asset:null,start:.5,length:.5,offset:0,
                      fadeIn:0,fadeOut:0,layer:0,props:{x:0,y:0,fontSize:64,rotationY:35},animation:{},effects:{},
                      material:{...TokieMaterials.preset('gold'),captionCutEnabled:false}
                    }]};
                  const saved=JSON.stringify(doc);
                  await TokieOfflineFrames.init(doc,320,180);
                  await TokieOfflineFrames.frameAt(.25);
                  const canvas=[...document.querySelectorAll('#cameraStage canvas')].find(c=>!c.classList.contains('tokieModelPlane')&&!c.hidden);
                  if(!canvas)return {ready:false};
                  const gl=canvas.getContext('webgl2'),read=()=>{const a=new Uint8Array(canvas.width*canvas.height*4);gl.readPixels(0,0,canvas.width,canvas.height,gl.RGBA,gl.UNSIGNED_BYTE,a);return a;};
                  const a=read();await TokieOfflineFrames.frameAt(.25);const b=read();
                  await TokieOfflineFrames.frameAt(.4);const animated=read();
                  await TokieOfflineFrames.frameAt(.75);const full=read();
                  return {ready:true,visible:a.some((v,i)=>i%4===3&&v>0),repeat:a.every((v,i)=>v===b[i]),different:a.some((v,i)=>v!==full[i]),animated:a.some((v,i)=>v!==animated[i]),unchanged:saved===JSON.stringify(doc)};
                }""")
                self.assertTrue(all(fixed.values()), fixed)
                self.assertFalse(errors, errors)
                page.goto(browser.render_url("v5"), wait_until="load")
                legacy = page.evaluate("""async () => {
                  try {await TokieModelPreview.loadCaption3D({text:'B',size:40},{captionCutEnabled:true},{});return false;}
                  catch(error){return error.message.includes('V6');}
                }""")
                self.assertTrue(legacy)
            finally:
                chromium.close()
