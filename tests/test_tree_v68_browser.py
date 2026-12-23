import json
import os
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "scripts"))
import render_browser as browser


class TreeV68BrowserTests(unittest.TestCase):
    def test_fixed_frame_tree_detail(self):
        try:
            from playwright.sync_api import sync_playwright
        except ImportError:
            if os.environ.get("TOKIE_REQUIRE_BROWSER_TEST") == "1":
                self.fail("Playwright required")
            self.skipTest("Playwright unavailable")

        source = json.loads((ROOT / "examples/tree-v68.tkie").read_text(encoding="utf-8"))
        with sync_playwright() as pw:
            options = {"headless": True, "args": ["--enable-unsafe-swiftshader"]}
            if not Path(pw.chromium.executable_path).is_file():
                edge = Path(os.environ.get("ProgramFiles(x86)", "C:/Program Files (x86)")) / "Microsoft/Edge/Application/msedge.exe"
                if not edge.is_file():
                    if os.environ.get("TOKIE_REQUIRE_BROWSER_TEST") == "1":
                        self.fail("Chromium unavailable")
                    self.skipTest("Chromium unavailable")
                options["executable_path"] = str(edge)
            instance = pw.chromium.launch(**options)
            try:
                page = instance.new_page(viewport={"width": 960, "height": 540})
                errors = []
                page.on("pageerror", lambda e: errors.append(str(e)))
                page.on("console", lambda m: errors.append(m.text[:1000]) if m.type == "error" and
                        ("shader" in m.text.lower() or "webglprogram" in m.text.lower()) else None)

                def route(r):
                    from urllib.parse import urlsplit
                    path = browser.local_static(urlsplit(r.request.url).path)
                    if path:
                        r.fulfill(path=str(path), content_type="application/javascript" if path.suffix in (".js", ".mjs") else None)
                    else:
                        r.abort()

                page.add_init_script("""(()=>{
                  const proto=WebGL2RenderingContext.prototype,draw=proto.drawArraysInstanced;
                  window.treeDraws=[];window.treeShadowDraws=0;window.maxTreeInstances=0;
                  proto.drawArraysInstanced=function(mode,first,count,instances){
                    const out=draw.call(this,mode,first,count,instances);
                    if(count>100000&&this.getParameter(this.FRAMEBUFFER_BINDING)===null)
                      window.maxTreeInstances=Math.max(window.maxTreeInstances,instances);
                    if(count>100000&&instances<=2&&this.getParameter(this.FRAMEBUFFER_BINDING)!==null)
                      window.treeShadowDraws++;
                    if(count>100000&&instances<=2&&this.getParameter(this.FRAMEBUFFER_BINDING)===null){
                      const w=this.drawingBufferWidth,h=this.drawingBufferHeight,p=new Uint8Array(w*h*4);
                      this.readPixels(0,0,w,h,this.RGBA,this.UNSIGNED_BYTE,p);
                      window.treeDraws.push({count,instances,visible:p.some((v,i)=>i%4===3&&v>0),error:this.getError()});
                    }
                    return out;
                  };
                })()""")
                page.context.route("**/*", route)
                page.goto(browser.render_url("v6"))
                result = page.evaluate("""async doc=>{
                  doc.width=320;doc.height=180;
                  await TokieOfflineFrames.init(doc,320,180);
                  await TokieOfflineFrames.frameAt(0);
                  const canvas=[...document.querySelectorAll('#cameraStage canvas')].find(c=>c.width>1&&c.getContext('webgl2'));
                  if(!canvas)return {missing:true};
                  const gl=canvas.getContext('webgl2');
                  function hash(){const p=new Uint8Array(canvas.width*canvas.height*4);
                    gl.readPixels(0,0,canvas.width,canvas.height,gl.RGBA,gl.UNSIGNED_BYTE,p);
                    return p.reduce((h,v)=>Math.imul(h^v,16777619)>>>0,2166136261);}
                  const first=hash();await TokieOfflineFrames.frameAt(0);
                  return {first,second:hash(),error:gl.getError(),draws:window.treeDraws};
                }""", source)
                self.assertFalse(result.get("missing"), (result, errors))
                self.assertEqual(result["first"], result["second"])
                self.assertEqual(result["error"], 0)
                self.assertTrue(result["draws"], result)
                self.assertTrue(all(d["visible"] and d["error"] == 0 for d in result["draws"]), result)
                # A sun on a higher layer must render the detailed tree into
                # the shadow map, including its wind-deformed leaves.
                page.goto(browser.render_url("v6"))
                shadows = page.evaluate("""async doc=>{
                  doc.width=320;doc.height=180;
                  const base=doc.items.find(i=>i.kind==="light");
                  doc.items.push({...base,id:Math.max(...doc.items.map(i=>i.id))+1,layer:1,
                    light:TokieLights.createSky("sun",{rotationX:55,rotationY:30,celestialVisible:false})});
                  await TokieOfflineFrames.init(doc,320,180);
                  await TokieOfflineFrames.frameAt(0);
                  return window.treeShadowDraws;
                }""", source)
                self.assertGreater(shadows, 0, "Detailed tree must cast a shadow")
                page.goto(browser.render_url("v6"))
                instances = page.evaluate("""async doc=>{
                  doc.width=160;doc.height=90;
                  const camera=doc.items.find(i=>i.kind==='camera').cameraItem;
                  Object.assign(camera,{x:-3301,y:402,z:-7993});
                  await TokieOfflineFrames.init(doc,160,90);
                  await TokieOfflineFrames.frameAt(0);
                  return window.maxTreeInstances;
                }""", source)
                self.assertGreater(instances, 2, "All nearby trees must use V6.8")
                page.goto(browser.render_url("v6"))
                unlimited = page.evaluate("""async doc=>{
                  doc.width=160;doc.height=90;
                  const camera=doc.items.find(i=>i.kind==='camera').cameraItem;
                  Object.assign(camera,{x:-3301,y:3100,z:-7993});
                  const env=doc.items.find(i=>i.kind==='light').light.props;
                  env.envTerrainRadius=50;env.envTerrainTreeDetailDistance=0;
                  await TokieOfflineFrames.init(doc,160,90);
                  await TokieOfflineFrames.frameAt(0);
                  return window.maxTreeInstances;
                }""", source)
                self.assertGreater(unlimited, 2, "Unlimited detail must extend beyond 25m")
                self.assertFalse(errors, errors)
            finally:
                instance.close()


if __name__ == "__main__":
    unittest.main()
