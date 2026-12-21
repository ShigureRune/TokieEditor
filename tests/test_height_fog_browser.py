"""Height fog shader and fixed-frame rendering in Chromium."""
import os
import shutil
import sys
import tempfile
import unittest
from importlib.util import find_spec
from pathlib import Path

ROOT=Path(__file__).resolve().parent.parent
sys.path.insert(0,str(ROOT/"scripts"))
import render_browser


class HeightFogBrowserTests(unittest.TestCase):
    def test_surface_shader_depth_height_and_reset(self):
        if not find_spec("playwright"):
            if os.environ.get("TOKIE_REQUIRE_BROWSER_TEST")=="1":
                self.fail("Playwright required")
            self.skipTest("Playwright unavailable")
        from playwright.sync_api import sync_playwright
        with sync_playwright() as pw:
            bundled=Path(pw.chromium.executable_path)
            executable=shutil.which("chromium") if not bundled.is_file() else None
            browser=pw.chromium.launch(headless=True,executable_path=executable,args=["--enable-unsafe-swiftshader"])
            try:
                page=browser.new_page(service_workers="block")
                errors=[]
                page.on("pageerror",lambda e:errors.append(str(e)))
                page.on("console",lambda m:errors.append(m.text) if m.type=="error" and
                        ("Shader Error" in m.text or "THREE.WebGLProgram" in m.text) else None)
                prefix="http://tokie.test/TokieEditor/"
                def route_static(route):
                    url=route.request.url
                    path=render_browser.local_static(url[len(prefix):].split("?",1)[0]) if url.startswith(prefix) else None
                    route.fulfill(path=str(path)) if path else route.abort()
                page.route("**/*",route_static)
                page.goto(prefix,wait_until="load")
                result=page.evaluate("""async()=>{
                  const T=await import('three'),r=new T.WebGLRenderer({preserveDrawingBuffer:true});
                  r.setSize(400,300);r.outputColorSpace=T.SRGBColorSpace;
                  const scene=new T.Scene(),camera=new T.OrthographicCamera(-200,200,150,-150,1,5000);
                  camera.position.z=1000;
                  const m=new T.MeshBasicMaterial({color:0x203020,side:T.DoubleSide});
                  for(const [x,y,z] of [[-100,-70,800],[100,-70,0],[-100,70,0],[100,70,0]]){
                    const mesh=new T.Mesh(new T.PlaneGeometry(160,100),m);
                    mesh.position.set(x,y,z);scene.add(mesh);
                  }
                  const row={time:0,item:TokieLights.create('fog',{fogMode:'volume',intensity:450,
                    fogDistance:1000,fogProfile:'height',fogHeightScale:100,fogVariation:0,color:'#c0c8d0'})};
                  const config=TokieLightRender.depthFog([row]);
                  scene.fog=new T.FogExp2(config.color,config.density);
                  const pixel=(x,y)=>{
                    const gl=r.getContext(),v=new Uint8Array(4);
                    gl.readPixels(x,y,1,1,gl.RGBA,gl.UNSIGNED_BYTE,v);return [...v];
                  };
                  TokieHeightFog.bind(T,m,config);r.render(scene,camera);
                  const near=pixel(100,80),far=pixel(300,80),high=pixel(100,220);
                  TokieHeightFog.bind(T,m,null);r.render(scene,camera);
                  const uniform=pixel(100,220);
                  TokieHeightFog.bind(T,m,config);r.render(scene,camera);
                  const repeat=pixel(100,220);
                  const varied={...row,item:TokieLights.create('fog',{...row.item.props,
                    fogVariation:85,fogVariationScale:120})};
                  const variedConfig=TokieLightRender.depthFog([varied]);
                  TokieHeightFog.bind(T,m,variedConfig);r.render(scene,camera);
                  const variedPixel=pixel(300,80);
                  r.render(scene,camera);const variedRepeat=pixel(300,80);
                  const light={id:2,layer:1,item:TokieLights.create('point',{
                    x:-100,y:70,z:900,range:500,autoRange:false,intensity:100,volumeStrength:200,color:'#ffb040'})};
                  TokieHeightFog.bind(T,m,TokieLightRender.depthFog([row],[light]));r.render(scene,camera);
                  const lit=pixel(100,80);
                  const universal={...row,item:TokieLights.create('fog',{...row.item.props,
                    fogSceneLights:true,fogSceneShadows:true})};
                  const open=TokieLightRender.depthFog([universal],[light]);
                  TokieHeightFog.bind(T,m,open);r.render(scene,camera);
                  const openPixel=pixel(100,80);
                  const wall={world:1,vertices:[-1000,-1000,925,1000,-1000,925,0,1000,925]};
                  const shadow=TokieLightRender.depthFog([{...universal,fogWorld:1}],[light],[wall]);
                  TokieHeightFog.bind(T,m,shadow);r.render(scene,camera);
                  const shadowPixel=pixel(100,80);
                  r.dispose();return {near,far,high,uniform,repeat,lit,openPixel,shadowPixel,variedPixel,variedRepeat};
                }""")
                page.locator("#tlLight").evaluate("(button)=>button.click()")
                page.wait_for_selector('[data-light-prop="y"]')
                y=page.locator('[data-light-prop="y"]')
                y.fill("42")
                y.dispatch_event("change")
                self.assertEqual(y.input_value(),"42")
                self.assertFalse(errors,errors)
                self.assertGreater(result["far"][0],result["near"][0]+35,result)
                self.assertLess(result["high"][0],result["uniform"][0]-15,result)
                self.assertEqual(result["high"],result["repeat"],result)
                self.assertEqual(result["variedPixel"],result["variedRepeat"],result)
                self.assertNotEqual(result["variedPixel"],result["far"],result)
                self.assertGreater(result["lit"][0],result["near"][0]+5,result)
                self.assertGreater(result["openPixel"][0],result["shadowPixel"][0],result)
            finally:
                browser.close()

    def test_glb_fixed_frame_webm(self):
        if not find_spec("playwright") or not shutil.which("ffmpeg"):
            if os.environ.get("TOKIE_REQUIRE_BROWSER_TEST")=="1":
                self.fail("Playwright and FFmpeg required")
            self.skipTest("Playwright and FFmpeg required")
        from test_audio_patch_browser import browser_path
        from test_audio_patch_browser import browser_path
        from test_screen_container_browser import glb_fixture,glb_project
        from PIL import Image,ImageChops
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp);data=glb_fixture();(root/"red.glb").write_bytes(data)
            Image.new("RGB",(320,180),(0,255,0)).save(root/"green.png")
            for extension in (".webm",".mp4"):
                samples=[]
                for profile in ("uniform","height"):
                    doc=glb_project(data)
                    # Use a single world so this exercises the surface pass directly.
                    model=doc["items"][5]
                    model.update(layer=0,worldId=1,start=0,length=1)
                    doc["items"]=[model]
                    doc["assets"]=[a for a in doc["assets"] if a["id"]==22]
                    doc["items"].append(dict(id=9,kind="light",text="fog",name="fog",asset=None,
                        start=0,length=1,layer=1,worldId=1,offset=0,fadeIn=0,fadeOut=0,props={},
                        animation={},effects={},light=dict(lightType="fog",props=dict(fogMode="volume",
                        fogProfile=profile,fogHeightScale=100,fogVariation=70,fogVariationScale=120,intensity=450,
                        fogDistance=1000,color="#c0c8d0"))))
                    output=root/(profile+extension)
                    self.assertEqual(render_browser.render(doc,root,output,fps=8,executable=browser_path()),output)
                    self.assertGreater(output.stat().st_size,100)
                    import subprocess,io
                    raw=subprocess.check_output(["ffmpeg","-v","error","-i",str(output),"-frames:v","1",
                        "-f","image2pipe","-vcodec","png","pipe:1"],timeout=30)
                    samples.append(Image.open(io.BytesIO(raw)).convert("RGB"))
                self.assertTrue(all(any(hi>0 for lo,hi in im.getextrema()) for im in samples))
                self.assertIsNotNone(ImageChops.difference(*samples).getbbox())
