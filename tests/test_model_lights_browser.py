import base64
import copy
import hashlib
import json
import os
import shutil
import struct
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

ROOT=Path(__file__).resolve().parent.parent
sys.path.insert(0,str(ROOT/"scripts"))
import render_browser
from test_screen_container_browser import glb_fixture,glb_project,W,H,FPS

def lit_glb(light_type="point"):
    raw=glb_fixture((1.,1.,1.))
    length=struct.unpack_from("<I",raw,12)[0]
    doc=json.loads(raw[20:20+length])
    doc["extensionsUsed"]=["KHR_lights_punctual"]
    doc["extensions"]={"KHR_lights_punctual":{"lights":[
        {"type":light_type,"color":[1,1,1],"intensity":10,
         **({"spot":{"innerConeAngle":0,"outerConeAngle":0.7}} if light_type=="spot" else {})}]}}
    doc["nodes"].append({"translation":[0,0,2],"extensions":{"KHR_lights_punctual":{"light":0}}})
    doc["scenes"][0]["nodes"].append(1)
    data=json.dumps(doc,separators=(",",":")).encode()
    data+=b" "*(-len(data)%4)
    tail=raw[20+length:]
    return struct.pack("<III",0x46546c67,2,20+len(data)+len(tail))+struct.pack("<II",len(data),0x4e4f534a)+data+tail

class ModelLightsBrowserTest(unittest.TestCase):
    def test_glb_light_illuminates_other_model(self):
        if not all(shutil.which(x) for x in ("ffmpeg","ffprobe")):
            if os.environ.get("TOKIE_REQUIRE_BROWSER_TEST")=="1": self.fail("FFmpeg unavailable")
            self.skipTest("FFmpeg unavailable")
        from PIL import Image
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp);source=lit_glb();target=glb_fixture((1.,1.,1.))
            (root/"source.glb").write_bytes(source);(root/"red.glb").write_bytes(target)
            Image.new("RGB",(W,H),(0,255,0)).save(root/"green.png")
            frames=[]
            for color in ("#ff0000","#0000ff"):
                doc=glb_project(target)
                meta=dict(size=len(source),hash=hashlib.sha256(source).hexdigest(),
                          min=[-1,-1,0],max=[1,1,0],dimensions=[2,2,0])
                doc["assets"].append(dict(id=23,kind="model",name="source.glb",duration=1,modelMeta=meta))
                lamp=copy.deepcopy(doc["items"][5])
                lamp.update(id=8,asset=23,layer=2,worldId=1,start=0,length=1,name="lamp",props=dict(x=220,y=0,z=0,scale=100))
                lamp["modelLights"]=[dict(index=0,type="point",enabled=True,color=color,intensity=10,
                    position=[-1.71875,0,1],rotation=[0,0,0],range=0,angle=45,penumbra=0)]
                receiver=doc["items"][5]
                receiver.update(layer=1,worldId=1,start=0,length=1)
                doc["items"]=[receiver,lamp]
                output=root/("scene"+color[1:]+".mp4")
                self.assertEqual(render_browser.render(doc,root,output,fps=FPS),output)
                rgb=subprocess.check_output(["ffmpeg","-v","error","-i",str(output),"-map","0:v:0",
                    "-pix_fmt","rgb24","-threads","1","-f","rawvideo","pipe:1"],timeout=30)
                size=W*H*3
                frames.append(Image.frombytes("RGB",(W,H),rgb[3*size:4*size]))
            # The center belongs to the receiving model, away from the lamp mesh.
            pixels=[list(frame.crop((W//2-12,H//2-12,W//2+12,H//2+12)).getdata()) for frame in frames]
            red=sum(r-b for r,g,b in pixels[0]);blue=sum(b-r for r,g,b in pixels[1])
            self.assertGreater(red,1000);self.assertGreater(blue,1000)

    def test_keyframed_model_rotation_export(self):
        if not all(shutil.which(x) for x in ("ffmpeg","ffprobe")):
            if os.environ.get("TOKIE_REQUIRE_BROWSER_TEST")=="1": self.fail("FFmpeg unavailable")
            self.skipTest("FFmpeg unavailable")
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp);data=lit_glb("spot")
            (root/"red.glb").write_bytes(data)
            from PIL import Image
            Image.new("RGB",(W,H),(0,255,0)).save(root/"green.png")
            doc=glb_project(data)
            doc["items"][5]["animation"]={"rotationY":{"easing":"linear","values":[0,60]}}
            output=root/"rotation.mp4"
            self.assertEqual(render_browser.render(doc,root,output,fps=FPS),output)
            rgb=subprocess.check_output(["ffmpeg","-v","error","-i",str(output),
                "-map","0:v:0","-pix_fmt","rgb24","-threads","1","-f","rawvideo","pipe:1"],timeout=30)
            size=W*H*3
            self.assertEqual(len(rgb),8*size)
            self.assertGreater(sum(abs(a-b) for a,b in zip(rgb[2*size:3*size],rgb[5*size:6*size])),10000)

    def test_screen_exports_use_model_light_override(self):
        if not all(shutil.which(x) for x in ("ffmpeg","ffprobe")):
            if os.environ.get("TOKIE_REQUIRE_BROWSER_TEST")=="1": self.fail("FFmpeg unavailable")
            self.skipTest("FFmpeg unavailable")
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp);data=lit_glb()
            (root/"red.glb").write_bytes(data)
            from PIL import Image
            Image.new("RGB",(W,H),(0,255,0)).save(root/"green.png")
            for fmt in ("mp4","webm"):
                frames=[]
                for enabled in (True,False):
                    doc=glb_project(data)
                    doc["items"][5]["modelLights"]=[dict(index=0,type="point",enabled=enabled,
                        color="#ffffff",intensity=10,position=[0,0,2],rotation=[0,0,0],
                        range=0,angle=45,penumbra=0)]
                    output=root/(f"light-{enabled}."+fmt)
                    self.assertEqual(render_browser.render(doc,root,output,fps=FPS),output)
                    rgb=subprocess.check_output(["ffmpeg","-v","error","-i",str(output),
                        "-map","0:v:0","-pix_fmt","rgb24","-threads","1","-f","rawvideo","pipe:1"],timeout=30)
                    size=W*H*3
                    self.assertEqual(len(rgb),8*size)
                    frames.append(rgb[3*size:4*size])
                with self.subTest(format=fmt):
                    self.assertGreater(sum(abs(a-b) for a,b in zip(*frames)),10000)

    def test_fixed_frame_light_override(self):
        try:
            from playwright.sync_api import sync_playwright
        except ImportError:
            if os.environ.get("TOKIE_REQUIRE_BROWSER_TEST")=="1": raise
            self.skipTest("Playwright unavailable")
        edge=Path("C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe")
        executable=str(edge) if edge.is_file() else shutil.which("chromium")
        prefix="http://127.0.0.1:8765/"
        def serve(route):
            url=route.request.url
            path=render_browser.local_static(url[len(prefix):].split("?")[0]) if url.startswith(prefix) else None
            if path: route.fulfill(path=str(path))
            else: route.abort()
        with sync_playwright() as pw:
            if not executable and not Path(pw.chromium.executable_path).is_file():
                if os.environ.get("TOKIE_REQUIRE_BROWSER_TEST")=="1": self.fail("Chromium unavailable")
                self.skipTest("Chromium unavailable")
            browser=pw.chromium.launch(headless=True,executable_path=executable,args=["--enable-unsafe-swiftshader"])
            try:
                page=browser.new_page()
                page.route("**/*",serve)
                page.goto(prefix,wait_until="domcontentloaded")
                result=page.evaluate("""async encoded=>{
                  const bytes=Uint8Array.from(atob(encoded),c=>c.charCodeAt(0));
                  const file=new File([bytes],"light.glb",{type:"model/gltf-binary"});
                  const loaded=await TokieModelPreview.loadModel(file);
                  let defaults;try{defaults=TokieModelLights.collect(loaded.model,loaded.T).defaults;}finally{loaded.dispose();}
                  const host=document.createElement("div");document.body.append(host);
                  const errors=[],renderer=TokieModelPreview.timelineRenderer({host,onChange:()=>{},onError:(id,e)=>errors.push(String(e))});
                  const pose={x:0,y:0,z:0,rx:0,ry:0,rz:0,scale:1};
                  const rig={projection:"orthographic",x:0,y:0,z:2000,rotationX:0,rotationY:0,rotationZ:0,zoom:100,fov:45};
                  const row={id:1,kind:"model",file,pose,rig,opacity:1,order:1,disableStudio:true,hasTimelineLights:true};
                  const draw=()=>renderer.draw([row],320,180,{temporal:"fixed"});
                  draw();await renderer.settle();draw();
                  const brightness=()=>{
                    const shot=renderer.captureSingleSurface(1);if(!shot)throw Error("capture failed "+errors);
                    const ctx=shot.surface.getContext("2d"),pixels=ctx.getImageData(0,0,shot.surface.width,shot.surface.height).data;
                    let sum=0;for(let i=0;i<pixels.length;i+=4)sum+=(pixels[i]+pixels[i+1]+pixels[i+2])*pixels[i+3]/255;
                    return sum;
                  };
                  const lit=brightness();row.modelLights=[{...defaults[0],enabled:false}];draw();const off=brightness();
                  delete row.modelLights;draw();const restored=brightness();
                  renderer.clear();host.remove();return {defaults,lit,off,restored,errors};
                }""",base64.b64encode(lit_glb()).decode())
                self.assertEqual(len(result["defaults"]),1)
                self.assertEqual(result["errors"],[])
                self.assertGreater(result["lit"],result["off"]+100)
                self.assertAlmostEqual(result["lit"],result["restored"],delta=10)
                linked=page.evaluate("""async encoded=>{
                  const bytes=Uint8Array.from(atob(encoded),c=>c.charCodeAt(0)),file=new File([bytes],"spot.glb");
                  const a=await TokieModelPreview.loadModel(file),b=await TokieModelPreview.loadModel(file);
                  try{
                    const T=a.T,sa=TokieModelLights.collect(a.model,T),sb=TokieModelLights.collect(b.model,T);
                    TokieModelLights.register(file,a,TokieModelPreview.modelFit(a.min,a.max,256));
                    const sceneAim=TokieModelLights.sceneLights(file,[],{x:0,y:0,z:0,rx:0,ry:90,rz:0,scale:1})[0].aim;
                    TokieModelLights.apply(sa,[{...sa.defaults[0],position:[1,0,2],intensity:42}],T);
                    const pivot=new T.Group();pivot.add(a.model);pivot.rotation.y=Math.PI/2;pivot.updateMatrixWorld(true);
                    const light=sa.lights[0],position=light.getWorldPosition(new T.Vector3());
                    const direction=light.target.getWorldPosition(new T.Vector3()).sub(position).normalize();
                    return {position:position.toArray(),direction:direction.toArray(),sceneAim,other:sb.lights[0].intensity};
                  }finally{a.dispose();b.dispose();}
                }""",base64.b64encode(lit_glb("spot")).decode())
                for actual,expected in zip(linked["position"],[2,0,-1]): self.assertAlmostEqual(actual,expected,places=5)
                for actual,expected in zip(linked["direction"],[-1,0,0]): self.assertAlmostEqual(actual,expected,places=5)
                for actual,expected in zip(linked["sceneAim"],[-1,0,0]): self.assertAlmostEqual(actual,expected,places=5)
                self.assertEqual(linked["other"],10)
                page.locator("#tlFiles").set_input_files({"name":"light.glb","mimeType":"model/gltf-binary","buffer":lit_glb()})
                page.wait_for_function("()=>!document.querySelector('#wsAssetInsert').disabled")
                page.locator("#wsAssetInsert").evaluate("(el)=>el.click()")
                page.locator("#modelLightSelect").wait_for(state="attached")
                page.wait_for_function("()=>!document.querySelector('#modelLightSelect').closest('fieldset').hidden")
                intensity=page.locator("#modelLightFields label").filter(has_text="明るさ").locator("input")
                intensity.fill("42")
                intensity.press("Tab")
                page.once("dialog",lambda d:d.accept())
                with page.expect_download() as saved:
                    page.locator("#nativeSave").evaluate("(el)=>el.click()")
                project=json.loads(Path(saved.value.path()).read_text(encoding="utf-8"))
                model=next(c for c in project["items"] if c["kind"]=="model")
                self.assertEqual(model["modelLights"][0]["intensity"],42)
                page.locator("#modelLightReset").evaluate("(el)=>el.click()")
                self.assertEqual(float(intensity.input_value()),10)
                page.once("dialog",lambda d:d.accept())
                page.evaluate("""async doc=>{
                  const file=new File([JSON.stringify(doc)],"light-project.json",{type:"application/json"});
                  await document.querySelector("#nativeFile").onchange({target:{files:[file],value:""}});
                }""",project)
                page.once("dialog",lambda d:d.accept())
                with page.expect_download() as reopened:
                    page.locator("#nativeSave").evaluate("(el)=>el.click()")
                roundtrip=json.loads(Path(reopened.value.path()).read_text(encoding="utf-8"))
                self.assertEqual(next(c for c in roundtrip["items"] if c["kind"]=="model")["modelLights"][0]["intensity"],42)
            finally:
                browser.close()
