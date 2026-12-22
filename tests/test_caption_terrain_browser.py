import os
import sys
import unittest
from pathlib import Path
from urllib.parse import unquote

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "scripts"))
import render_browser as browser


class TerrainCaptionBrowserTests(unittest.TestCase):
    def test_terrain_fixed_frames(self):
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
            instance = pw.chromium.launch(**options)
            try:
                page = instance.new_page(viewport={"width": 320, "height": 180}, service_workers="block")
                errors = []
                page.on("pageerror", lambda error: errors.append(str(error)))
                page.on("console", lambda msg: errors.append(msg.text[:1200]) if msg.type == "error" and "Failed to load resource" not in msg.text else None)
                page.context.route("**/*", route_static)
                for volume, sample in ((False, False),):
                    page.goto(browser.render_url("v6"), wait_until="load")
                    self.assertTrue(page.evaluate("""async () => {
                      const T=await import('three'), mask=document.createElement('canvas');
                      mask.width=mask.height=64;
                      mask.getContext('2d').fillRect(16,16,32,32);
                      const forest=TokieCaptionForest.create(T,mask,64,64,64,{captionForestDensity:45});
                      const ground=forest.model.children[0], axis=new T.Vector3(), m=new T.Matrix4();
                      let count=0, upright=true, above=true;
                      for(const mesh of ground.children)if(mesh.isInstancedMesh){
                        for(let i=0;i<mesh.count;i++){
                          mesh.getMatrixAt(i,m);axis.set(0,1,0).transformDirection(m);
                          upright&&=axis.z>0.99;above&&=m.elements[14]>0;count++;
                        }
                      }
                      forest.dispose();return count>0&&upright&&above;
                    }"""))
                    result = page.evaluate("""async ({volume,sample}) => {
                      const doc={schema:'tokie-project/1',name:'Procedural caption',fps:24,width:320,height:180,
                        layerCount:4,position:0,initialProjection:'orthographic',assets:[],items:[{
                          id:1,kind:'text',text:'B8O',name:'Procedural',asset:null,start:0,length:1,offset:0,fadeIn:0,fadeOut:0,
                          layer:0,props:{x:0,y:0,fontSize:64,rotationY:volume?25:0},animation:{},effects:{},
                          material:{...TokieMaterials.preset('matte'),text3D:false,captionForest:true,captionTerrain:true,captionTerrainSea:48,captionTerrainMount:80,
                            captionForestSpeed:1,captionForestSeed:17,captionForestDensity:20}
                        }]};
                      await TokieOfflineFrames.init(doc,320,180);
                      await TokieOfflineFrames.frameAt(.1);
                      const canvas=[...document.querySelectorAll('#cameraStage canvas')].find(c=>!c.classList.contains('tokieModelPlane')&&!c.hidden);
                      if(!canvas)return {ready:false};
                      const gl=canvas.getContext('webgl2'),read=()=>{const a=new Uint8Array(canvas.width*canvas.height*4);gl.readPixels(0,0,canvas.width,canvas.height,gl.RGBA,gl.UNSIGNED_BYTE,a);return a;};
                      const a=read();await TokieOfflineFrames.frameAt(.6);const b=read();
                      await TokieOfflineFrames.frameAt(.1);const again=read();
                      return {ready:true,visible:a.some((v,i)=>i%4===3&&v>0),animated:a.some((v,i)=>v!==b[i]),repeat:a.every((v,i)=>v===again[i]),clipped:a[3]===0};
                    }""", {"volume":volume,"sample":sample})
                    self.assertTrue(all(result[k] for k in ("ready", "visible", "animated", "repeat", "clipped")), (volume, result, errors))
                page.goto(browser.render_url("v6"),wait_until="load")
                fixed=page.evaluate("""async () => {
                  const doc={schema:'tokie-project/1',name:'Terrain',fps:24,width:320,height:180,
                    layerCount:4,position:0,initialProjection:'orthographic',assets:[],items:[{
                    id:1,kind:'particle',name:'Terrain',text:'Terrain',asset:null,start:0,length:1,
                    offset:0,fadeIn:0,fadeOut:0,layer:0,props:{},animation:{},effects:{},
                    particle:{type:'procedural',mode:'terrain',width:320,height:180,pitch:55,seed:42,terrainPlants:30}}]};
                  await TokieOfflineFrames.init(doc,320,180);
                  await TokieOfflineFrames.frameAt(.1);
                  const c=document.querySelector('canvas.particlePlane'),a=c?.toDataURL();
                  const visible=c&&c.getContext('2d').getImageData(0,0,c.width,c.height).data.some((v,i)=>i%4===3&&v>0);
                  await TokieOfflineFrames.frameAt(.1);
                  return {visible,repeat:!!a&&a===c.toDataURL()};
                }""")
                self.assertTrue(all(fixed.values()),fixed)
                self.assertFalse(errors, errors)
            finally:
                instance.close()
