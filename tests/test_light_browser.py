"""Real Chromium/FFmpeg smoke test for the new lighting pipeline."""
import copy
import os
import shutil
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path
from importlib.util import find_spec

sys.path.insert(0,str(Path(__file__).resolve().parent.parent/"scripts"))
import render_browser as browser
from ffmpeg_test_utils import decode_video_frames

class LightBrowserTests(unittest.TestCase):
    def test_motion_blur_temporal_offsets_svg_and_canvas(self):
        if not find_spec("playwright"):
            if os.environ.get("TOKIE_REQUIRE_BROWSER_TEST")=="1":
                self.fail("Playwright is required for motion blur regression")
            self.skipTest("optional Chromium motion blur regression")
        import io
        from PIL import Image
        from playwright.sync_api import sync_playwright
        root=Path(__file__).resolve().parent.parent
        html=(root/"index.html").read_text(encoding="utf-8")
        start=html.index("const motionFilterNodes=")
        end=html.index("function appendMotionFilter(",start)
        with sync_playwright() as pw:
            bundled=Path(pw.chromium.executable_path)
            executable=shutil.which("chromium") if not bundled.is_file() else None
            instance=pw.chromium.launch(headless=True,executable_path=executable)
            try:
                page=instance.new_page(viewport={"width":160,"height":100},device_scale_factor=1)
                page.set_content('<style>body{margin:0;background:black}#overlay{position:relative;width:160px;height:100px}#sprite{position:absolute;left:80px;top:30px;width:30px;height:30px;background:white}</style><div id="overlay"><div id="sprite"></div></div>')
                trail={"offsets":[[0,0],[-10,0],[-20,0]],"spread":0}
                def pixel(x):
                    return Image.open(io.BytesIO(page.screenshot())).convert("RGB").getpixel((x,45))[0]
                self.assertEqual(pixel(65),0)
                page.evaluate("""([source,trail])=>{
                    const overlay=document.querySelector("#overlay");
                    const filter=new Function("overlay","projectWidth",source+"return motionFilter;")(overlay,160);
                    document.querySelector("#sprite").style.filter=filter(1,"screen",trail);
                }""",[html[start:end],trail])
                self.assertGreater(pixel(65),25)
                self.assertLess(pixel(65),170)
                self.assertGreater(pixel(85),230)
                self.assertEqual(pixel(50),0)
                # The shared Canvas compositor requires its effect planner
                # before initialization, just as in index.html.
                for script in ("engine/visual-filters.js","engine/renderer/effects.js","engine/tokie-mobile-export.js"):
                    page.add_script_tag(content=(root/script).read_text(encoding="utf-8"))
                values=page.evaluate("""trail=>{
                    const source=document.createElement("canvas"),out=document.createElement("canvas");
                    source.width=out.width=160;source.height=out.height=100;
                    const s=source.getContext("2d");s.fillStyle="white";s.fillRect(80,30,30,30);
                    const ctx=out.getContext("2d");TokieMobileExport.paint(ctx,160,100,[{surface:source,scale:100,opacity:100,motionTrail:trail}]);
                    return [50,65,85].map(x=>ctx.getImageData(x,45,1,1).data[0]);
                }""",trail)
                self.assertEqual(values[0],0)
                self.assertGreater(values[1],25)
                self.assertLess(values[1],170)
                self.assertGreater(values[2],230)
            finally:
                instance.close()

    def test_preview_layers_cannot_paint_over_classic_menu(self):
        if not find_spec("playwright"):
            if os.environ.get("TOKIE_REQUIRE_BROWSER_TEST")=="1":
                self.fail("Playwright is required for menu stacking regression")
            self.skipTest("optional Chromium stacking regression")
        import io
        import re
        from PIL import Image
        from playwright.sync_api import sync_playwright
        root=Path(__file__).resolve().parent.parent
        head=(root/"index.html").read_text(encoding="utf-8").split("</head>",1)[0]
        styles=[]
        for m in re.finditer(r'<style\b[^>]*>(.*?)</style>|<link\b[^>]*href="(ui/[^"?]+\.css)(?:\?[^"]*)?"[^>]*>',head,re.S):
            styles.append(m.group(1) if m.group(1) is not None else (root/m.group(2)).read_text(encoding="utf-8"))
        fixture='''<nav class="menu wsMenubar wsClassicMenu"><details class="wsMenu" open><summary>File</summary><div class="wsMenuItems" style="height:180px"><button>Save</button></div></details></nav>
        <div class="viewport" style="position:relative!important;display:block!important;height:240px!important;flex:none!important">
        <div class="screen project" style="position:absolute!important;inset:0!important;width:100%!important;height:100%!important">
        <div id="tlPreview" class="tlpreview" style="overflow:hidden"><div id="cameraStage" style="position:absolute;inset:0;overflow:hidden;transform-origin:center;container-type:inline-size">
        <canvas id="emitter" width="16" height="16" style="position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:1000"></canvas>
        </div></div></div><div id="editorHost" style="position:absolute;inset:0;z-index:90;min-height:0;overflow:hidden;background:#00ffff;display:none"></div></div>'''
        with sync_playwright() as pw:
            instance=pw.chromium.launch()
            try:
                for width,mobile in [(1000,False),(390,True)]:
                    with self.subTest(width=width,mobile=mobile):
                        page=instance.new_page(viewport={"width":width,"height":844})
                        page.set_content('<meta name="viewport" content="width=device-width, initial-scale=1"><style>'+'\n'.join(styles)+'</style>'+fixture)
                        if mobile:
                            page.evaluate("document.body.className='wsPortrait';document.documentElement.className='wsPortraitRoot'")
                        pos=page.evaluate("""() => {
                            const canvas=document.getElementById("emitter"),ctx=canvas.getContext("2d");
                            ctx.fillStyle="#ff00ff";ctx.fillRect(0,0,16,16);
                            const a=canvas.getBoundingClientRect(),b=document.querySelector(".wsMenuItems").getBoundingClientRect();
                            const left=Math.max(a.left,b.left),right=Math.min(a.right,b.right),top=Math.max(a.top,b.top),bottom=Math.min(a.bottom,b.bottom);
                            if(right-left<10||bottom-top<10)throw Error("test menu does not overlap emitter");
                            return {x:Math.floor((left+right)/2),y:Math.floor((top+bottom)/2)};
                        }""")
                        def pixel():
                            return Image.open(io.BytesIO(page.screenshot())).convert("RGB").getpixel((pos["x"],pos["y"]))
                        self.assertNotEqual(pixel(),(255,0,255),"menu must obscure emitter")
                        page.evaluate('document.querySelector(".wsMenu").open=false')
                        self.assertEqual(pixel(),(255,0,255),"emitter remains visible after closing menu")
                        page.evaluate('document.getElementById("editorHost").style.display="block"')
                        self.assertEqual(pixel(),(0,255,255),"editor host must cover normal preview")
                        page.evaluate('document.querySelector(".wsMenu").open=true')
                        self.assertNotEqual(pixel(),(0,255,255),"menu must obscure editor host")
                        self.assertTrue(page.evaluate("""p=>!!document.elementFromPoint(p.x,p.y)?.closest(".wsMenuItems")""",pos),"menu receives pointer input above editor")
                        page.evaluate('document.querySelector(".wsMenu").open=false')
                        self.assertEqual(pixel(),(0,255,255),"editor remains visible after closing menu")
                        page.close()
            finally:
                instance.close()

    def test_spotlight_beam_has_depth_falloff_and_angular_shafts(self):
        if not find_spec("playwright"):
            if os.environ.get("TOKIE_REQUIRE_BROWSER_TEST")=="1":self.fail("Playwright is required for spotlight shader integration")
            self.skipTest("optional Chromium spotlight shader integration test")
        from playwright.sync_api import sync_playwright
        prefix="http://tokie.test/TokieEditor/"
        def route_static(route):
            if not route.request.url.startswith(prefix):route.abort();return
            path=browser.local_static(route.request.url[len(prefix):].split("?",1)[0])
            if path is None:route.abort();return
            route.fulfill(path=str(path))
        with sync_playwright() as pw:
            bundled=Path(pw.chromium.executable_path);executable=shutil.which("chromium") if not bundled.is_file() else None
            try:instance=pw.chromium.launch(headless=True,executable_path=executable,args=["--enable-unsafe-swiftshader"])
            except Exception as error:
                if os.environ.get("TOKIE_REQUIRE_BROWSER_TEST")=="1":raise
                self.skipTest(str(error))
            try:
                page=instance.new_page(viewport={"width":640,"height":480},service_workers="block")
                page.route("**/*",route_static);page.goto(prefix,wait_until="load")
                result=page.evaluate("""async()=>{
                    const T=await import('three'),source=TokieRendererLighting.emitter(T),beam=source.beam;
                    beam.update(80,36,'#ffffff',1);source.model.position.y=40;
                    for(const object of source.model.children)object.visible=object===beam.mesh;
                    const scene=new T.Scene();scene.add(source.model);
                    const camera=new T.OrthographicCamera(-80,80,45,-45,.1,500);camera.position.z=200;camera.updateMatrixWorld();
                    const renderer=new T.WebGLRenderer({alpha:true,antialias:false,preserveDrawingBuffer:true});renderer.setSize(160,90,false);renderer.setClearColor(0,0);renderer.render(scene,camera);
                    const pixels=new Uint8Array(160*90*4),gl=renderer.getContext();gl.readPixels(0,0,160,90,gl.RGBA,gl.UNSIGNED_BYTE,pixels);
                    const row=[];for(let x=60;x<101;x++){const i=(45*160+x)*4;row.push(Math.max(pixels[i],pixels[i+1],pixels[i+2]));}
                    const active=row.filter(v=>v>3),mean=active.reduce((a,b)=>a+b,0)/Math.max(1,active.length),variance=active.reduce((a,b)=>a+(b-mean)**2,0)/Math.max(1,active.length);
                    const values=Array.from(pixels).filter((_,i)=>i%4===0&&pixels[i]>2);
                    const result={active:active.length,variance,mean,pixelCount:values.length,shader:beam.mesh.children.some(child=>child.visible&&child.material?.fragmentShader?.includes('float shafts'))};
                    source.dispose();renderer.dispose();renderer.forceContextLoss();return result;
                }""")
                self.assertGreater(result["pixelCount"],50,result)
                self.assertGreater(result["active"],8,result)
                self.assertGreater(result["variance"],50,result)
                self.assertTrue(result["shader"],result)
            finally:instance.close()

    def test_scoped_shadow_projection_across_render_passes(self):
        if not find_spec("playwright"):
            if os.environ.get("TOKIE_REQUIRE_BROWSER_TEST")=="1":
                self.fail("Playwright is required for shadow integration")
            self.skipTest("optional Chromium shadow integration test")
        from playwright.sync_api import sync_playwright
        prefix="http://tokie.test/TokieEditor/"
        def route_static(route):
            if not route.request.url.startswith(prefix):route.abort();return
            path=browser.local_static(route.request.url[len(prefix):].split("?",1)[0])
            if path is None:route.abort();return
            route.fulfill(path=str(path))
        with sync_playwright() as pw:
            instance=pw.chromium.launch(args=["--enable-unsafe-swiftshader"])
            try:
                page=instance.new_page(service_workers="block")
                page.route("**/*",route_static)
                page.goto(prefix)
                result=page.evaluate("""async () => {
                    const T=await import("three");
                    const surface=TokieRendererCore.create(T,()=>{});
                    const scene=TokieRendererScene.create(T);
                    const geometry=new T.PlaneGeometry(100,100);
                    const receiverMaterial=new T.MeshStandardMaterial({color:0xffffff,side:T.DoubleSide});
                    const receiverMesh=new T.Mesh(geometry,receiverMaterial);
                    const receiverPivot=new T.Group();receiverPivot.add(receiverMesh);
                    const casterGeometry=new T.PlaneGeometry(20,20);
                    const casterMaterial=new T.MeshBasicMaterial({color:0xff0000,side:T.DoubleSide});
                    const casterMesh=new T.Mesh(casterGeometry,casterMaterial);
                    const casterPivot=new T.Group();casterPivot.add(casterMesh);casterPivot.position.set(0,0,20);
                    const lights=new T.Group();
                    const light=new T.DirectionalLight(0xffffff,2);
                    light.position.set(-100,0,100);lights.add(light,light.target);
                    TokieRendererLighting.configureShadow(light,{strength:1,softness:0,range:0},128);
                    const camera={projection:"orthographic",left:-64,right:64,top:64,bottom:-64,near:1,far:1000,zoom:1,position:[0,0,200],rotation:[0,0,0]};
                    const receiver={id:1,node:{pivot:receiverPivot,extraLights:lights},camera,v:{width:128,height:128},pbr:true,shadowId:9,shadowCaster:false,shadowScope:[9]};
                    const caster={id:2,node:{pivot:casterPivot,extraLights:new T.Group()},shadowCaster:true,shadowScope:[9]};
                    const pixel=(x,y)=>{const gl=surface.canvas.getContext("webgl2"),p=new Uint8Array(4);gl.readPixels(x,y,1,1,gl.RGBA,gl.UNSIGNED_BYTE,p);return [...p];};
                    scene.render(surface,[receiver],[caster]);
                    const shadow=pixel(84,64),outside=pixel(104,64),hidden=pixel(64,64);
                    caster.shadowScope=[10];
                    scene.render(surface,[receiver],[caster]);
                    const excluded=pixel(84,64);
                    const restored=casterMesh.material===casterMaterial&&!casterMesh.castShadow;
                    surface.dispose();light.shadow.dispose();geometry.dispose();casterGeometry.dispose();receiverMaterial.dispose();casterMaterial.dispose();
                    return {shadow,outside,excluded,hidden,restored};
                }""")
                self.assertTrue(result["restored"],result)
                self.assertGreater(result["outside"][0],80,result)
                self.assertGreater(result["excluded"][0],result["shadow"][0]+30,result)
                self.assertGreater(result["outside"][0],result["shadow"][0]+30,result)
                self.assertLess(abs(result["hidden"][0]-result["hidden"][1]),5,result)
            finally:
                instance.close()

    def test_inspector_motion_buttons_do_not_steal_slider_width(self):
        try:
            from playwright.sync_api import sync_playwright
        except ImportError:
            if os.environ.get("TOKIE_REQUIRE_BROWSER_TEST")=="1":
                self.fail("Playwright is required for the inspector layout test")
            self.skipTest("optional Chromium inspector layout test")
        import re
        root=Path(__file__).resolve().parent.parent
        head=(root/"index.html").read_text(encoding="utf-8").split("</head>",1)[0]
        # Preserve the cascade order of the real app styles, including workspace/mobile.
        styles=[]
        for match in re.finditer(r'<style\b[^>]*>(.*?)</style>|<link\b[^>]*href="(ui/[^"?]+\.css)(?:\?[^"]*)?"[^>]*>',head,re.S):
            styles.append(match.group(1) if match.group(1) is not None else (root/match.group(2)).read_text(encoding="utf-8"))
        self.assertIn("56px","".join(styles))
        def row(id,reset=False,color=False,active=True):
            classes="ipSliderRow"+(" ipMotionRow" if active else "")+(" ipColorMotionRow" if color else "")
            field='<input type="color" value="#ffffff">' if color else '<input type="number" value="100">'
            slider="" if color else '<input class="ipSlider" type="range" value="50">'
            reset_btn='<button class="ipSliderReset">↺</button>' if reset else ""
            motion='<button class="ipMotionButton"'+("" if active else " hidden")+'>色変化 ▾</button>'
            return f'<div id="{id}" class="{classes}"><label class="ipField">X{field}</label>{slider}{reset_btn}{motion}</div>'
        fixture=row("light")+row("normal",True)+row("color",color=True)+row("inactive",True,active=False)+'<label id="flag" class="ipField">有効<input type="checkbox" checked></label>'
        with sync_playwright() as pw:
            bundled=Path(pw.chromium.executable_path)
            executable=shutil.which("chromium") if not bundled.is_file() else None
            try:
                chromium=pw.chromium.launch(headless=True,executable_path=executable)
            except Exception as error:
                if os.environ.get("TOKIE_REQUIRE_BROWSER_TEST")=="1":raise
                self.skipTest(f"optional Chromium inspector layout test: {error}")
            try:
                for viewport,width,mobile in [(1280,600,False),(1280,340,False),(390,390,True),(320,320,True)]:
                    with self.subTest(width=width,mobile=mobile):
                        page=chromium.new_page(viewport={"width":viewport,"height":844})
                        page.set_content('<meta name="viewport" content="width=device-width, initial-scale=1"><style>'+'\n'.join(styles)+'</style><aside class="inspector" style="position:relative!important;width:'+str(width)+'px!important;max-width:100%;height:600px!important;inset:auto!important"><div class="ipBody"><div class="ipGrid">'+fixture+'</div></div></aside>')
                        if mobile:
                            page.evaluate("document.body.className='wsPortrait';document.body.dataset.mobilePanel='settings';document.documentElement.className='wsPortraitRoot'")
                        boxes=page.evaluate("""() => {
                            const rect=e=>{const r=e.getBoundingClientRect();return {left:r.left,right:r.right,width:r.width,height:r.height}};
                            return Object.fromEntries(["light","normal","color","inactive","flag"].map(id=>{
                                const el=document.getElementById(id);
                                return [id,{row:rect(el),field:rect(el.querySelector("label")||el),children:[...el.querySelectorAll(":scope > input,:scope > button")].map(rect)}];
                            }));
                        }""")
                        for id in ("light","normal"):
                            r=boxes[id];slider=r["children"][0];button=r["children"][-1]
                            self.assertAlmostEqual(button["width"],56,delta=1)
                            self.assertGreaterEqual(slider["width"],60)
                            self.assertGreaterEqual(slider["left"],r["field"]["right"]-.5)
                            self.assertGreaterEqual(button["left"],slider["right"]-.5)
                            self.assertLessEqual(button["right"],r["row"]["right"]+1)
                            if mobile:self.assertGreaterEqual(button["height"],44)
                        self.assertAlmostEqual(boxes["color"]["children"][0]["width"],56,delta=1)
                        self.assertEqual(boxes["inactive"]["children"][-1]["width"],0)
                        self.assertLessEqual(boxes["flag"]["children"][0]["width"],24)
                        page.close()
            finally:
                chromium.close()

    def test_spotlight_beam_requires_fog(self):
        if not find_spec("playwright") or not shutil.which("ffmpeg"):
            if os.environ.get("TOKIE_REQUIRE_BROWSER_TEST")=="1":
                self.fail("Chromium smoke test dependencies are required")
            self.skipTest("optional Playwright/FFmpeg integration test")
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp)
            def clip(i,kind,start,length,layer,props,**extra):
                return dict(id=i,kind=kind,text=kind,name=kind,asset=None,start=start,length=length,layer=layer,
                    offset=0,fadeIn=0,fadeOut=0,props=props,animation={},effects={},**extra)
            doc={"schema":"tokie-project/1","name":"Spotlight beam","width":160,"height":90,"fps":1,
                "initialProjection":"orthographic",
                "layerCount":3,"position":0,"assets":[],"items":[
                    clip(1,"light",0,2,1,{"visible":True},light={"lightType":"spot","props":{
                        "x":-50,"y":-20,"z":0,"rotationX":80,"range":70,"angle":30,"softness":35,
                        "intensity":300,"color":"#fff2dd","emitterVisible":True,
                        "emitterSize":16,"emitterStrength":100,"targetMode":"scene","autoRange":False},"keys":[]}),
                    clip(2,"light",1,1,2,{"visible":True},light={"lightType":"fog","props":{"color":"#000000","intensity":1000}})
                ]}
            project=browser.audio_project(doc,root,root,1)
            path=browser.capture(doc,{},project,root)
            raw=subprocess.check_output(["ffmpeg","-v","error","-i",str(path),"-f","rawvideo","-pix_fmt","rgb24","-"])
            frame=160*90*3
            self.assertEqual(len(raw),2*frame)
            self.assertGreater(max(raw[:frame]),180)
            self.assertGreater(sum(1 for a,b in zip(raw[:frame],raw[frame:]) if b>a+5),20)
            self.assertLess(max(raw[frame+(50*160+80)*3:frame+(50*160+80)*3+3]),8)

    def test_fluorescent_tube_fixed_frame(self):
        if not find_spec("playwright") or not shutil.which("ffmpeg"):
            if os.environ.get("TOKIE_REQUIRE_BROWSER_TEST")=="1":
                self.fail("Chromium smoke test dependencies are required")
            self.skipTest("optional Playwright/FFmpeg integration test")
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp)
            light=dict(id=1,kind="light",text="tube",name="tube",asset=None,start=0,length=1,
                layer=0,offset=0,fadeIn=0,fadeOut=0,props={"visible":True},animation={},effects={},
                light={"lightType":"fluorescent","props":{
                    "x":0,"y":0,"z":0,"tubeLength":100,"emitterSize":10,"rotationZ":90,
                    "range":80,"intensity":1000,"color":"#e0f5ff","emitterVisible":True,"emitterStrength":100
                },"keys":[]})
            doc={"schema":"tokie-project/1","name":"Fluorescent tube","width":160,"height":90,"fps":1,
                "initialProjection":"orthographic","layerCount":1,"position":0,"assets":[],"items":[light]}
            project=browser.audio_project(doc,root,root,1)
            path=browser.capture(doc,{},project,root)
            raw=subprocess.check_output(["ffmpeg","-v","error","-i",str(path),"-frames:v","1","-f","rawvideo","-pix_fmt","rgb24","-"])
            def pixel(x,y):
                i=(y*160+x)*3
                return tuple(raw[i:i+3])
            for x in (45,80,115):
                self.assertGreater(min(pixel(x,45)),150,pixel(x,45))
            self.assertLess(max(pixel(80,20)),20,pixel(80,20))
            self.assertLess(max(pixel(12,45)),20,pixel(12,45))

    def test_fluorescent_unlit_glass_fixed_frame(self):
        if not find_spec("playwright") or not shutil.which("ffmpeg"):
            if os.environ.get("TOKIE_REQUIRE_BROWSER_TEST")=="1":
                self.fail("Chromium smoke test dependencies are required")
            self.skipTest("optional Playwright/FFmpeg integration test")
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp)
            light=dict(id=1,kind="light",text="tube",name="tube",asset=None,start=0,length=1,
                layer=0,offset=0,fadeIn=0,fadeOut=0,props={"visible":True},animation={},effects={},
                light={"lightType":"fluorescent","props":{
                    "x":0,"y":0,"z":0,"tubeLength":80,"emitterSize":14,"rotationZ":90,
                    "intensity":0,"glassMaterial":True,"glassColor":"#dddddd","capVisible":True,"capColor":"#cc6633","pinVisible":True
                },"keys":[]})
            doc={"schema":"tokie-project/1","name":"Unlit glass tube","width":160,"height":90,"fps":1,
                "initialProjection":"orthographic","layerCount":1,"position":0,"assets":[],"items":[light]}
            project=browser.audio_project(doc,root,root,1)
            path=browser.capture(doc,{},project,root)
            raw=subprocess.check_output(["ffmpeg","-v","error","-i",str(path),"-frames:v","1","-f","rawvideo","-pix_fmt","rgb24","-"])
            def pixel(x,y):
                i=(y*160+x)*3
                return tuple(raw[i:i+3])
            self.assertGreater(max(pixel(80,45)),30,pixel(80,45))
            self.assertLess(max(pixel(80,15)),20,pixel(80,15))
            self.assertTrue(any(pixel(x,y)[0]>pixel(x,y)[2]+8 for x in range(120,128) for y in range(40,50)))

    def test_fluorescent_fixture_types_fixed_frames(self):
        if not find_spec("playwright") or not shutil.which("ffmpeg"):
            if os.environ.get("TOKIE_REQUIRE_BROWSER_TEST")=="1":
                self.fail("Chromium smoke test dependencies are required")
            self.skipTest("optional Playwright/FFmpeg integration test")
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp)
            types=["none","socket","trough","invertedV","reflector","waterproof","waterproofTunnel"]
            light=dict(id=1,kind="light",text="fixture",name="fixture",asset=None,start=0,length=len(types),
                layer=0,offset=0,fadeIn=0,fadeOut=0,props={"visible":True},animation={},effects={},
                light={"lightType":"fluorescent","props":{
                    "x":0,"y":0,"z":0,"tubeLength":70,"emitterSize":12,"rotationZ":90,"intensity":0,
                    "glassMaterial":True,"fixtureType":"none","fixtureWidth":170,"fixtureColor":"#3bab65",
                    "fixtureCoverOpacity":30
                },"keys":[{"field":"fixtureType","time":i,"value":t,"ease":"hold"} for i,t in enumerate(types)]})
            doc={"schema":"tokie-project/1","name":"Tube fixture types","width":160,"height":90,"fps":1,
                "initialProjection":"orthographic","layerCount":1,"position":0,"assets":[],"items":[light]}
            project=browser.audio_project(doc,root,root,1)
            path=browser.capture(doc,{},project,root)
            raw=decode_video_frames(["ffmpeg","-v","error","-i",str(path),"-fps_mode","passthrough","-f","rawvideo","-pix_fmt","rgb24","-"])
            size=160*90*3
            self.assertEqual(len(raw),len(types)*size)
            bare=raw[:size]
            for i,t in enumerate(types[1:],1):
                frame=raw[i*size:(i+1)*size]
                delta=sum(abs(a-b)>12 for a,b in zip(frame,bare))
                self.assertGreater(delta,40,t)
                center=(45*160+80)*3
                self.assertGreater(max(frame[center:center+3]),20,t)

    def test_fluorescent_startup_fixed_frames(self):
        if not find_spec("playwright") or not shutil.which("ffmpeg"):
            if os.environ.get("TOKIE_REQUIRE_BROWSER_TEST")=="1":
                self.fail("Chromium smoke test dependencies are required")
            self.skipTest("optional Playwright/FFmpeg integration test")
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp)
            light=dict(id=1,kind="light",text="startup",name="startup",asset=None,start=0,length=2,
                layer=0,offset=0,fadeIn=0,fadeOut=0,props={"visible":True},animation={},effects={},
                light={"lightType":"fluorescent","props":{
                    "x":0,"y":0,"z":0,"tubeLength":100,"emitterSize":10,"rotationZ":90,
                    "range":80,"intensity":1000,"glassMaterial":False,"startupDuration":1
                }})
            doc={"schema":"tokie-project/1","name":"Tube startup","width":160,"height":90,"fps":2,
                "initialProjection":"orthographic","layerCount":1,"position":0,"assets":[],"items":[light]}
            project=browser.audio_project(doc,root,root,2)
            path=browser.capture(doc,{},project,root)
            raw=decode_video_frames(["ffmpeg","-v","error","-i",str(path),"-fps_mode","passthrough","-f","rawvideo","-pix_fmt","rgb24","-"])
            size=160*90*3
            self.assertEqual(len(raw),4*size)
            center=(45*160+80)*3
            self.assertLess(max(raw[center:center+3]),20)
            self.assertGreater(min(raw[2*size+center:2*size+center+3]),150)
            self.assertGreater(min(raw[3*size+center:3*size+center+3]),150)

    def test_fluorescent_parallel_tubes_fixed_frames(self):
        if not find_spec("playwright") or not shutil.which("ffmpeg"):
            if os.environ.get("TOKIE_REQUIRE_BROWSER_TEST")=="1":
                self.fail("Chromium smoke test dependencies are required")
            self.skipTest("optional Playwright/FFmpeg integration test")
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp)
            def lamp(i,y):
                return dict(id=i,kind="light",text="tube",name="tube",asset=None,start=0,length=2,layer=i-1,
                    offset=0,fadeIn=0,fadeOut=0,props={"visible":True},animation={},effects={},
                    light={"lightType":"fluorescent","props":{"x":0,"y":y,"z":0,"tubeLength":70,"emitterSize":8,
                        "rotationZ":90,"intensity":1000,"glassMaterial":False,"emitterStrength":45},
                        "keys":[{"field":"intensity","time":1,"value":0,"ease":"hold"}] if i==2 else []})
            doc={"schema":"tokie-project/1","name":"Parallel tubes","width":160,"height":90,"fps":1,
                "initialProjection":"orthographic","layerCount":2,"position":0,"assets":[],"items":[lamp(1,-20),lamp(2,20)]}
            project=browser.audio_project(doc,root,root,1)
            path=browser.capture(doc,{},project,root)
            raw=decode_video_frames(["ffmpeg","-v","error","-i",str(path),"-fps_mode","passthrough","-f","rawvideo","-pix_fmt","rgb24","-"])
            size=160*90*3
            self.assertEqual(len(raw),2*size)
            def peak(frame,y):
                i=frame*size+(y*160+80)*3
                return max(raw[i:i+3])
            self.assertGreater(peak(0,25),80)
            self.assertGreater(peak(0,65),80)
            self.assertGreater(peak(1,25),80)
            self.assertLess(peak(1,65),30)

    def test_fluorescent_shadow_fixed_video(self):
        if not find_spec("playwright") or not shutil.which("ffmpeg"):
            if os.environ.get("TOKIE_REQUIRE_BROWSER_TEST")=="1":
                self.fail("Chromium smoke test dependencies are required")
            self.skipTest("optional Playwright/FFmpeg integration test")
        from PIL import Image,ImageDraw
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp)
            Image.new("RGBA",(160,90),(190,190,190,255)).save(root/"receiver.png")
            caster=Image.new("RGBA",(160,90),(0,0,0,0))
            ImageDraw.Draw(caster).rectangle((72,37,87,52),fill=(70,20,20,255))
            caster.save(root/"caster.png")
            def clip(i,kind,layer,asset,props,**extra):
                return dict(id=i,kind=kind,text=kind,name=kind,asset=asset,start=0,length=3,layer=layer,
                    offset=0,fadeIn=0,fadeOut=0,props={"visible":True,**props},animation={},effects={},**extra)
            lamp=clip(3,"light",2,None,{},light={"lightType":"fluorescent","props":{
                "x":-40,"y":0,"z":80,"tubeLength":60,"rotationZ":90,"range":250,"autoRange":False,
                "intensity":60,"color":"#ffffff","emitterVisible":False,"shadowStrength":100,"shadowSoftness":0},
                "keys":[{"field":"shadows","time":1,"value":True,"ease":"hold"},{"field":"shadows","time":2,"value":False,"ease":"hold"}]})
            doc={"schema":"tokie-project/1","name":"Tube shadows","width":160,"height":90,"fps":1,
                "initialProjection":"orthographic","layerCount":3,"position":0,
                "assets":[{"id":101,"kind":"image","name":"receiver.png","duration":3},{"id":102,"kind":"image","name":"caster.png","duration":3}],
                "items":[clip(1,"image",0,101,{"z":0},material={"roughness":100,"castShadow":False}),
                         clip(2,"image",1,102,{"z":30},material={"roughness":100,"castShadow":True}),lamp]}
            project=browser.audio_project(doc,root,root,1)
            path=browser.capture(doc,browser.media_paths(doc,root),project,root)
            raw=decode_video_frames(["ffmpeg","-v","error","-i",str(path),"-fps_mode","passthrough","-f","rawvideo","-pix_fmt","rgb24","-"])
            size=160*90*3
            self.assertEqual(len(raw),3*size)
            def energy(frame):
                return sum(raw[frame*size+(y*160+x)*3] for y in range(35,55) for x in range(94,118))
            a,b,c=[energy(i) for i in range(3)]
            self.assertGreater(a,b+100,(a,b,c))
            self.assertGreater(c,b+100,(a,b,c))

    def test_fluorescent_shadow_and_gi_native(self):
        if not find_spec("playwright"):
            if os.environ.get("TOKIE_REQUIRE_BROWSER_TEST")=="1":
                self.fail("Playwright required")
            self.skipTest("optional Chromium lighting integration")
        from playwright.sync_api import sync_playwright
        prefix="http://tokie.test/TokieEditor/"
        def route_static(route):
            if not route.request.url.startswith(prefix):route.abort();return
            path=browser.local_static(route.request.url[len(prefix):].split("?",1)[0])
            if path is None:route.abort();return
            route.fulfill(path=str(path))
        with sync_playwright() as pw:
            bundled=Path(pw.chromium.executable_path)
            executable=shutil.which("chromium") if not bundled.is_file() else None
            instance=pw.chromium.launch(headless=True,executable_path=executable,args=["--enable-unsafe-swiftshader"])
            try:
                page=instance.new_page(service_workers="block")
                page.route("**/*",route_static)
                page.goto(prefix)
                values=page.evaluate("""async()=>{
                    const T=await import("three"),R=TokieLightRender,L=TokieRendererLighting,S=TokieRendererScene;
                    const tube={id:7,layer:3,item:TokieLights.create("fluorescent",{x:0,y:0,z:60,tubeLength:60,range:180,autoRange:false,color:"#ffffff",intensity:50,shadows:true,shadowStrength:100,shadowSoftness:20,giStrength:50})};
                    const source=R.planeExposure([tube],1,0),shadow=L.selectShadows(source,[{shadowScope:[7]}]),lights=new T.Group();
                    L.addPlanePBRLights(T,lights,source,shadow,128);
                    const count=lights.children.filter(l=>l.isPointLight).length,shadowCount=lights.children.filter(l=>l.castShadow).length;
                    const surface=TokieRendererCore.create(T,()=>{}),scene=S.create(T);
                    const geo=new T.PlaneGeometry(100,100),mat=new T.MeshStandardMaterial({color:0xffffff,side:T.DoubleSide});
                    const receiverMesh=new T.Mesh(geo,mat),receiverPivot=new T.Group();receiverPivot.add(receiverMesh);
                    const cg=new T.PlaneGeometry(20,20),cm=new T.MeshBasicMaterial({color:0xff0000,side:T.DoubleSide}),casterPivot=new T.Group();
                    const casterMesh=new T.Mesh(cg,cm);casterPivot.add(casterMesh);casterPivot.position.z=20;
                    const camera={projection:"orthographic",left:-64,right:64,top:64,bottom:-64,near:1,far:1000,zoom:1,position:[0,0,200],rotation:[0,0,0]};
                    const receiver={id:1,node:{pivot:receiverPivot,extraLights:lights},camera,v:{width:128,height:128},pbr:true,shadowId:7,shadowCaster:false,shadowScope:[7]};
                    const caster={id:2,node:{pivot:casterPivot,extraLights:new T.Group()},shadowCaster:true,shadowScope:[7]};
                    const pixel=()=>{const gl=surface.canvas.getContext("webgl2"),p=new Uint8Array(4);gl.readPixels(64,64,1,1,gl.RGBA,gl.UNSIGNED_BYTE,p);return p[0];};
                    scene.render(surface,[receiver],[caster]);const shaded=pixel();
                    caster.shadowScope=[];scene.render(surface,[receiver],[caster]);const clear=pixel();
                    const patch=S.giTriangle([-2,-2,0],[2,-2,0],[0,4,0],1,[1,0,0]),incident=R.modelLights([tube],1,{x:0,y:0,z:0},0),receive=R.modelLights([tube],2,{x:0,y:0,z:3},1);
                    const bounce=S.estimateGIBounces([patch],2,[0,0,3],receive,new Map([[1,incident]]));
                    surface.dispose();L.clearLights(lights);geo.dispose();mat.dispose();cg.dispose();cm.dispose();
                    return {count,shadowCount,shaded,clear,bounce:bounce.length,red:bounce.every(v=>v.color[0]>0&&v.color[1]===0&&v.color[2]===0)};
                }""")
                self.assertEqual(values["count"],5,values)
                self.assertEqual(values["shadowCount"],1,values)
                self.assertGreater(values["clear"],values["shaded"],values)
                self.assertGreater(values["bounce"],0,values)
                self.assertTrue(values["red"],values)
            finally:
                instance.close()

    def test_fluorescent_global_fog_fixed_frames(self):
        if not find_spec("playwright") or not shutil.which("ffmpeg"):
            if os.environ.get("TOKIE_REQUIRE_BROWSER_TEST")=="1":
                self.fail("Chromium smoke test dependencies are required")
            self.skipTest("optional Playwright/FFmpeg integration test")
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp)
            def clip(i,layer,start,length,light):
                return dict(id=i,kind="light",text="light",name="light",asset=None,start=start,length=length,layer=layer,
                    offset=0,fadeIn=0,fadeOut=0,props={"visible":True},animation={},effects={},light=light)
            fog=clip(1,0,1,2,{"lightType":"fog","props":{"fogMode":"volume","intensity":450,"color":"#000000","fogSurfaceStrength":0}})
            lamp=clip(2,1,0,3,{"lightType":"fluorescent","props":{
                "x":0,"y":0,"z":0,"tubeLength":70,"rotationZ":90,"range":25,"autoRange":False,
                "intensity":200,"emitterVisible":False,"color":"#ff8844","tubeGlobalFogStrength":100},
                "keys":[{"field":"intensity","time":1,"value":200,"ease":"hold"},{"field":"intensity","time":2,"value":0,"ease":"hold"}]})
            doc={"schema":"tokie-project/1","name":"Tube global fog","width":160,"height":90,"fps":1,
                "initialProjection":"orthographic","layerCount":2,"position":0,"assets":[],"items":[fog,lamp]}
            project=browser.audio_project(doc,root,root,1)
            path=browser.capture(doc,{},project,root)
            raw=decode_video_frames(["ffmpeg","-v","error","-i",str(path),"-fps_mode","passthrough","-f","rawvideo","-pix_fmt","rgb24","-"])
            size=160*90*3
            self.assertEqual(len(raw),3*size)
            def energy(frame,xs,ys):
                return sum(raw[frame*size+(y*160+x)*3] for y in ys for x in xs)
            near=[energy(i,range(60,101),range(40,51)) for i in range(3)]
            far=energy(1,range(60,101),range(1,5))
            self.assertGreater(near[1],near[0]+500)
            self.assertGreater(near[1],near[2]+500)
            self.assertLess(far,400)

    def test_fluorescent_local_fog_fixed_frames(self):
        if not find_spec("playwright") or not shutil.which("ffmpeg"):
            if os.environ.get("TOKIE_REQUIRE_BROWSER_TEST")=="1":
                self.fail("Chromium smoke test dependencies are required")
            self.skipTest("optional Playwright/FFmpeg integration test")
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp)
            def clip(i,kind,layer,**extra):
                return dict(id=i,kind=kind,text=kind,name=kind,asset=None,start=0,length=3,layer=layer,
                    offset=0,fadeIn=0,fadeOut=0,props={"visible":True},animation={},effects={},**extra)
            fog=clip(1,"particle",0,particle={"type":"fog","fogVolume":1,"fogDensity":1800,"color":"#303030",
                "fogX":0,"fogY":0,"fogZ":0,"fogWidth":160,"fogHeight":90,"fogDepth":100,
                "fogNoise":0,"fogEdge":0,"fogQuality":2})
            lamp=clip(2,"light",1,light={"lightType":"fluorescent","props":{
                "x":0,"y":0,"z":0,"tubeLength":70,"emitterSize":10,"rotationZ":90,
                "range":32,"autoRange":False,"intensity":400,"emitterVisible":False,"color":"#ff5522"},
                "keys":[{"field":"tubeFogStrength","time":1,"value":100,"ease":"hold"},
                        {"field":"intensity","time":1,"value":400,"ease":"hold"},
                        {"field":"intensity","time":2,"value":0,"ease":"hold"}]})
            doc={"schema":"tokie-project/1","name":"Tube local fog","width":160,"height":90,"fps":1,
                "initialProjection":"orthographic","layerCount":2,"position":0,"assets":[],"items":[fog,lamp]}
            project=browser.audio_project(doc,root,root,1)
            path=browser.capture(doc,{},project,root)
            raw=decode_video_frames(["ffmpeg","-v","error","-i",str(path),"-fps_mode","passthrough","-f","rawvideo","-pix_fmt","rgb24","-"])
            size=160*90*3
            self.assertEqual(len(raw),3*size)
            def energy(frame,xs,ys):
                return sum(raw[frame*size+(y*160+x)*3] for y in ys for x in xs)
            near=[energy(i,range(60,101),range(40,51)) for i in range(3)]
            far=[energy(i,range(60,101),range(1,5)) for i in range(3)]
            self.assertGreater(near[1],near[0]+400)
            self.assertLess(abs(near[2]-near[0]),400)
            self.assertLess(abs(far[1]-far[0]),400)

    def test_video_and_flat_caption_camera_bloom_fixed_frames(self):
        if not find_spec("playwright") or not shutil.which("ffmpeg"):
            if os.environ.get("TOKIE_REQUIRE_BROWSER_TEST")=="1":
                self.fail("Chromium smoke test dependencies are required")
            self.skipTest("optional Playwright/FFmpeg integration test")
        for kind in ("video","text"):
            with self.subTest(kind=kind), tempfile.TemporaryDirectory() as tmp:
                root=Path(tmp)
                assets=[]
                def clip(i,kind,layer,start,length,asset=None,**extra):
                    return dict(id=i,kind=kind,text=kind,name=kind,asset=asset,start=start,length=length,
                        layer=layer,offset=0,fadeIn=0,fadeOut=0,props={"visible":True,"x":0,"y":0},animation={},effects={},**extra)
                material={"emission":100,"emissionColor":"#55aaff","color":"#ffffff","receiveLight":False,"castShadow":False}
                if kind=="video":
                    subprocess.run(["ffmpeg","-v","error","-f","lavfi","-i","color=c=0x4466AA:s=160x90:r=4:d=3",
                        "-c:v","libvpx","-threads","1",str(root/"source.webm")],check=True)
                    assets=[{"id":101,"kind":"video","name":"source.webm","duration":3}]
                    source=clip(1,"video",0,0,3,101,material=material)
                    source["props"]["scale"]=25
                    source["props"]["muted"]=True
                else:
                    source=clip(1,"text",0,0,3,material=material)
                    source["text"]="I"
                    source["props"].update(fontSize=48,color="#55aaff")
                camera=clip(2,"camera",1,1,1,cameraItem={"projection":"orthographic","x":0,"y":0,"z":2000,
                    "rotationX":0,"rotationY":0,"rotationZ":0,"zoom":100,"fov":45,"bloomStrength":400,
                    "bloomRadius":40,"bloomThreshold":0})
                doc={"schema":"tokie-project/1","name":"Planar material bloom "+kind,"width":160,"height":90,"fps":1,
                    "initialProjection":"orthographic","layerCount":2,"position":0,"assets":assets,"items":[source,camera]}
                project=browser.audio_project(doc,root,root,1)
                path=browser.capture(doc,browser.media_paths(doc,root),project,root)
                raw=decode_video_frames(["ffmpeg","-v","error","-i",str(path),"-fps_mode","passthrough","-f","rawvideo","-pix_fmt","rgb24","-"])
                size=160*90*3
                self.assertEqual(len(raw),3*size)
                def energy(frame):
                    return sum(raw[frame*size+2:(frame+1)*size:3])
                self.assertGreater(energy(0),1000)
                self.assertGreater(energy(2),1000)
                self.assertGreater(energy(1),energy(0)+500)
                self.assertGreater(energy(1),energy(2)+500)
                halo=sum(raw[size+i+2] for i in range(0,size,3)
                    if max(raw[i:i+3])<=2 and max(raw[2*size+i:2*size+i+3])<=2)
                self.assertGreater(halo,500)


    def test_composed_psd_and_atlas_camera_bloom_fixed_frames(self):
        if not find_spec("playwright") or not shutil.which("ffmpeg"):
            if os.environ.get("TOKIE_REQUIRE_BROWSER_TEST")=="1":
                self.fail("Chromium smoke test dependencies are required")
            self.skipTest("optional Playwright/FFmpeg integration test")
        import hashlib
        import struct
        import urllib.request
        from PIL import Image,ImageDraw
        for kind in ("atlas","psd"):
            with self.subTest(kind=kind), tempfile.TemporaryDirectory() as tmp:
                root=Path(tmp)
                ag_psd=None
                def clip(i,kind,layer,start,length,asset=None,**extra):
                    return dict(id=i,kind=kind,text=kind,name=kind,asset=asset,start=start,length=length,
                        layer=layer,offset=0,fadeIn=0,fadeOut=0,props={"visible":True,"x":0,"y":0},animation={},effects={},**extra)
                material={"emission":100,"emissionColor":"#55aaff","color":"#ffffff","receiveLight":False,"castShadow":False}
                if kind=="atlas":
                    # A six-column atlas: only the selected body/closed mouth/eyes are composed.
                    img=Image.new("RGBA",(160*6,90),(0,0,0,0))
                    draw=ImageDraw.Draw(img)
                    draw.rectangle((72,37,87,52),fill=(85,170,255,255))
                    draw.rectangle((160+76,43,160+82,45),fill=(85,170,255,255))
                    draw.rectangle((160*4+75,39,160*4+84,41),fill=(85,170,255,255))
                    # Unselected open mouth must not become an emission source.
                    draw.rectangle((160*3+4,4,160*3+15,15),fill=(255,255,255,255))
                    img.save(root/"portrait.png")
                    asset={"id":101,"kind":"image","name":"portrait.png","duration":3}
                    source=clip(1,"image",0,0,3,101,material=material,characterId="char-"+"0"*32,
                        portrait={"mode":"atlas","width":160,"height":90,"expressions":["normal"],"expression":0,
                                  "controls":{"blink":False,"mouth":"closed"}})
                else:
                    # Minimal real 8-bit RGB PSD with one small, opaque RGBA layer on a transparent document.
                    # Use the same pinned decoder as the production application, not a mocked layer painter.
                    ag_psd=root/"bundle.js"
                    try:
                        with urllib.request.urlopen(browser.PSD_URL,timeout=20) as response:
                            bundle=response.read(8*1024*1024+1)
                        if len(bundle)>8*1024*1024: raise ValueError("PSD bundle size")
                        ag_psd.write_bytes(bundle)
                    except (OSError,ValueError) as error:
                        if os.environ.get("TOKIE_REQUIRE_BROWSER_TEST")=="1":
                            self.fail("Pinned PSD decoder unavailable: "+str(error))
                        self.skipTest("Pinned PSD decoder unavailable: "+str(error))
                    def u32(n): return struct.pack(">I",n)
                    channels=[(0,85),(1,170),(2,255),(-1,255)]
                    pixels=[b"\x00\x00"+bytes([value])*256 for _,value in channels]
                    extra=u32(0)+u32(0)+b"\x07Emitter"
                    record=struct.pack(">iiiiH",37,72,53,88,len(channels))
                    record+=b"".join(struct.pack(">hI",channel,len(data)) for (channel,_),data in zip(channels,pixels))
                    record+=b"8BIMnorm"+bytes([255,0,0,0])+u32(len(extra))+extra
                    layer_info=struct.pack(">h",1)+record+b"".join(pixels)
                    if len(layer_info)%2: layer_info+=b"\x00"
                    layer_mask=u32(len(layer_info))+layer_info+u32(0)
                    header=b"8BPS"+struct.pack(">H6xHIIHH",1,3,90,160,8,3)
                    psd=header+u32(0)+u32(0)+u32(len(layer_mask))+layer_mask+b"\x00\x00"+bytes(160*90*3)
                    (root/"source.psd").write_bytes(psd)
                    asset={"id":101,"kind":"psd","name":"source.psd","duration":3,
                        "psdMeta":{"hash":hashlib.sha256(psd).hexdigest(),"width":160,"height":90,
                                   "layers":[{"id":"0","name":"Emitter","visible":True}]}}
                    source=clip(1,"psd",0,0,3,101,material=material,psdLayers={})
                camera=clip(2,"camera",1,1,1,cameraItem={"projection":"orthographic","x":0,"y":0,"z":2000,
                    "rotationX":0,"rotationY":0,"rotationZ":0,"zoom":100,"fov":45,"bloomStrength":400,
                    "bloomRadius":40,"bloomThreshold":0})
                doc={"schema":"tokie-project/1","name":"Composed material bloom "+kind,"width":160,"height":90,"fps":1,
                    "initialProjection":"orthographic","layerCount":2,"position":0,"assets":[asset],"items":[source,camera]}
                project=browser.audio_project(doc,root,root,1)
                path=browser.capture(doc,browser.media_paths(doc,root),project,root,ag_psd=ag_psd)
                raw=decode_video_frames(["ffmpeg","-v","error","-i",str(path),"-fps_mode","passthrough","-f","rawvideo","-pix_fmt","rgb24","-"])
                size=160*90*3
                self.assertEqual(len(raw),3*size)
                def energy(frame): return sum(raw[frame*size+2:(frame+1)*size:3])
                self.assertGreater(energy(0),1000)
                self.assertGreater(energy(2),1000)
                self.assertGreater(energy(1),energy(0)+500)
                self.assertGreater(energy(1),energy(2)+500)
                halo=sum(raw[size+i+2] for i in range(0,size,3)
                    if max(raw[i:i+3])<=2 and max(raw[2*size+i:2*size+i+3])<=2)
                self.assertGreater(halo,500)
                # A distant corner (including the unselected atlas mouth) stays dark.
                for frame in range(3):
                    self.assertLess(sum(raw[frame*size+(y*160+x)*3+2] for y in range(4,16) for x in range(4,16)),200)


    def test_glb_emissive_material_camera_bloom_fixed_frames(self,emissive_strength=1):
        if not find_spec("playwright") or not shutil.which("ffmpeg"):
            if os.environ.get("TOKIE_REQUIRE_BROWSER_TEST")=="1":
                self.fail("Chromium smoke test dependencies are required")
            self.skipTest("optional Playwright/FFmpeg integration test")
        import hashlib
        import json
        import struct
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp)
            positions=[-2,-.5,0,-1,-.5,0,-1,.5,0,-2,.5,0,1,-.5,0,2,-.5,0,2,.5,0,1,.5,0]
            binary=struct.pack("<24f",*positions)+struct.pack("<6H",0,1,2,0,2,3)
            gltf={"asset":{"version":"2.0"},"scene":0,"scenes":[{"nodes":[0]}],"nodes":[{"mesh":0}],
                "meshes":[{"primitives":[{"attributes":{"POSITION":0},"indices":2,"material":0},
                                         {"attributes":{"POSITION":1},"indices":2,"material":1}]}],
                "materials":[{"pbrMetallicRoughness":{"baseColorFactor":[0,0,0,1],"metallicFactor":0,"roughnessFactor":1},
                              "emissiveFactor":[0,0,1]},
                             {"pbrMetallicRoughness":{"baseColorFactor":[1,1,1,1],"metallicFactor":0,"roughnessFactor":1}}],
                "buffers":[{"byteLength":len(binary)}],
                "bufferViews":[{"buffer":0,"byteOffset":0,"byteLength":48,"target":34962},
                               {"buffer":0,"byteOffset":48,"byteLength":48,"target":34962},
                               {"buffer":0,"byteOffset":96,"byteLength":12,"target":34963}],
                "accessors":[{"bufferView":0,"componentType":5126,"count":4,"type":"VEC3","min":[-2,-.5,0],"max":[-1,.5,0]},
                             {"bufferView":1,"componentType":5126,"count":4,"type":"VEC3","min":[1,-.5,0],"max":[2,.5,0]},
                             {"bufferView":2,"componentType":5123,"count":6,"type":"SCALAR"}]}
            if emissive_strength>1:
                gltf["extensionsUsed"]=["KHR_materials_emissive_strength"]
                gltf["materials"][0]["extensions"]={"KHR_materials_emissive_strength":{"emissiveStrength":emissive_strength}}
            raw_json=json.dumps(gltf,separators=(",",":")).encode()
            raw_json+=b" "*((-len(raw_json))%4)
            glb=struct.pack("<4sII",b"glTF",2,12+8+len(raw_json)+8+len(binary))+struct.pack("<I4s",len(raw_json),b"JSON")+raw_json+struct.pack("<I4s",len(binary),b"BIN\0")+binary
            (root/"mixed.glb").write_bytes(glb)
            asset={"id":101,"kind":"model","name":"mixed.glb","duration":3,
                   "modelMeta":{"min":[-2,-.5,0],"max":[2,.5,0],"dimensions":[4,1,0],"size":len(glb),"hash":hashlib.sha256(glb).hexdigest()}}
            def clip(i,kind,layer,start,length,asset=None,**extra):
                return dict(id=i,kind=kind,text=kind,name=kind,asset=asset,start=start,length=length,
                    layer=layer,offset=0,fadeIn=0,fadeOut=0,props={"visible":True,"x":0,"y":0},animation={},effects={},**extra)
            source=clip(1,"model",0,0,3,101)
            source["props"]["scale"]=35
            camera=clip(2,"camera",1,1,1,cameraItem={"projection":"orthographic","x":0,"y":0,"z":2000,
                "rotationX":0,"rotationY":0,"rotationZ":0,"zoom":100,"fov":45,"bloomStrength":400,
                "bloomRadius":24,"bloomThreshold":10})
            doc={"schema":"tokie-project/1","name":"Mixed GLB emission bloom","width":160,"height":90,"fps":1,
                "initialProjection":"orthographic","layerCount":2,"position":0,"assets":[asset],"items":[source,camera]}
            project=browser.audio_project(doc,root,root,1)
            path=browser.capture(doc,browser.media_paths(doc,root),project,root)
            raw=decode_video_frames(["ffmpeg","-v","error","-i",str(path),"-fps_mode","passthrough","-f","rawvideo","-pix_fmt","rgb24","-"])
            size=160*90*3
            self.assertEqual(len(raw),size*3)
            def pixel(frame,x,y): return raw[frame*size+(y*160+x)*3:frame*size+(y*160+x)*3+3]
            self.assertGreater(sum(pixel(0,x,y)[2] for x in range(36,58) for y in range(38,52)),1000)
            self.assertGreater(sum(sum(pixel(0,x,y)) for x in range(104,125) for y in range(38,52)),1000)
            def halo(frame,xs):
                return sum(pixel(frame,x,y)[2] for x in xs for y in range(20,70)
                           if max(pixel(0,x,y))<=2 and max(pixel(2,x,y))<=2)
            self.assertGreater(halo(1,range(12,80)),500)
            self.assertLess(halo(1,range(94,150)),100)
            self.assertLess(sum(abs(a-b) for a,b in zip(raw[:size],raw[2*size:])),500)
            return halo(1,range(12,80))

    def test_glb_hdr_emission_intensity_survives_fixed_export(self):
        low=self.test_glb_emissive_material_camera_bloom_fixed_frames(1)
        high=self.test_glb_emissive_material_camera_bloom_fixed_frames(8)
        self.assertGreater(high,low+500)

    def test_glb_hdr_float_capture_preserves_radiance_and_orientation(self):
        if not find_spec("playwright"):
            if os.environ.get("TOKIE_REQUIRE_BROWSER_TEST")=="1":
                self.fail("Playwright is required for HDR emission regression")
            self.skipTest("optional Chromium HDR regression")
        from playwright.sync_api import sync_playwright
        prefix="http://tokie.test/TokieEditor/"
        def route_static(route):
            if not route.request.url.startswith(prefix):route.abort();return
            path=browser.local_static(route.request.url[len(prefix):].split("?",1)[0])
            if path is None:route.abort();return
            route.fulfill(path=str(path))
        with sync_playwright() as pw:
            bundled=Path(pw.chromium.executable_path);executable=shutil.which("chromium") if not bundled.is_file() else None
            instance=pw.chromium.launch(headless=True,executable_path=executable,args=["--enable-unsafe-swiftshader"])
            try:
                page=instance.new_page(viewport={"width":640,"height":480},service_workers="block")
                page.route("**/*",route_static);page.goto(prefix,wait_until="load")
                result=page.evaluate("""async()=>{
                    const T=await import('three'),core=TokieRendererCore.create(T,()=>{});
                    const scene=new T.Scene(),camera=new T.OrthographicCamera(-4,4,4,-4,.1,100);
                    camera.position.z=10;camera.updateMatrixWorld();
                    const material=new T.MeshBasicMaterial({color:new T.Color().setRGB(2,0,8),toneMapped:false});
                    const mesh=new T.Mesh(new T.PlaneGeometry(2,2),material);mesh.position.y=2;scene.add(mesh);
                    try{
                        core.render(scene,camera,80,80);
                        const hdr=core.captureEmission(scene,camera,32,32);
                        if(!hdr)return {available:false};
                        const at=(x,y)=>Array.from(hdr.data.slice((y*32+x)*4,(y*32+x)*4+4));
                        const dimensions=[core.canvas.width,core.canvas.height];
                        const rendered=core.render(scene,camera,80,80);
                        return {available:true,top:at(16,8),bottom:at(16,24),dimensions,rendered};
                    }finally{material.dispose();mesh.geometry.dispose();core.dispose();}
                }""")
                self.assertTrue(result["available"],result)
                self.assertAlmostEqual(result["top"][0],2,places=2)
                self.assertAlmostEqual(result["top"][2],8,places=2)
                self.assertAlmostEqual(result["top"][3],1,places=2)
                self.assertEqual(result["bottom"],[0,0,0,0])
                self.assertEqual(result["dimensions"],[80,80])
                self.assertTrue(result["rendered"])
            finally:instance.close()


    def test_shared_linear_emission_accumulator_browser(self):
        if not find_spec("playwright"):
            if os.environ.get("TOKIE_REQUIRE_BROWSER_TEST")=="1":
                self.fail("Playwright is required for shared emission regression")
            self.skipTest("optional Chromium emission regression")
        from playwright.sync_api import sync_playwright
        prefix="http://tokie.test/TokieEditor/"
        def route_static(route):
            if not route.request.url.startswith(prefix):route.abort();return
            path=browser.local_static(route.request.url[len(prefix):].split("?",1)[0])
            if path is None:route.abort();return
            route.fulfill(path=str(path))
        with sync_playwright() as pw:
            bundled=Path(pw.chromium.executable_path);executable=shutil.which("chromium") if not bundled.is_file() else None
            instance=pw.chromium.launch(headless=True,executable_path=executable,args=["--enable-unsafe-swiftshader"])
            try:
                page=instance.new_page(viewport={"width":640,"height":480},service_workers="block")
                page.route("**/*",route_static);page.goto(prefix,wait_until="load")
                result=page.evaluate("""()=>{
                    const w=17,h=9,i=4*w+8,k=i*4;
                    const canvas=document.createElement("canvas");canvas.width=w;canvas.height=h;
                    const ctx=canvas.getContext("2d");ctx.fillStyle="#0000ff";ctx.fillRect(8,4,1,1);
                    const ldr=ctx.getImageData(0,0,w,h).data,hdr=new Float32Array(w*h*4);
                    hdr.set([8,0,0,.5],k);
                    const a={data:hdr,linearInput:true},b={data:ldr,exposure:4};
                    const api=TokieMobileExport,channels=api.accumulateBloomSources([a,b],w,h);
                    const pixels=api.bloomEmissionPixels([a,b],w,h,8,1);
                    const reverse=api.bloomEmissionPixels([b,a],w,h,8,1);
                    const single=api.glbBloomPixels(hdr,w,h,8,1,0,true);
                    const mixed=Array.from(pixels.slice(k+8,k+12));
                    const one=Array.from(single.slice(k+8,k+12));
                    return {energy:channels.map(c=>c[i]),mixed,one,same:pixels.every((v,i)=>v===reverse[i]),off:api.bloomEmissionPixels([a,b],w,h,8,0).every((v,i)=>i%4!==3||v===0)};
                }""")
                self.assertEqual(result["energy"],[4,0,4])
                self.assertEqual(result["mixed"][:3],[255,0,255])
                self.assertEqual(result["one"][:3],[255,0,0])
                self.assertGreater(result["mixed"][3],0)
                self.assertEqual(result["mixed"][3],result["one"][3])
                self.assertTrue(result["same"])
                self.assertTrue(result["off"])
            finally:instance.close()

    def test_luminous_particle_camera_bloom_fixed_frames(self,exposure=100):
        if not find_spec("playwright") or not shutil.which("ffmpeg"):
            if os.environ.get("TOKIE_REQUIRE_BROWSER_TEST")=="1":
                self.fail("Chromium smoke test dependencies are required")
            self.skipTest("optional Playwright/FFmpeg integration test")
        halos={}
        for kind in ("sparkle","confetti"):
            with tempfile.TemporaryDirectory() as tmp:
                root=Path(tmp)
                def clip(i,kind,layer,start,length,**extra):
                    return dict(id=i,kind=kind,text=kind,name=kind,asset=None,start=start,length=length,layer=layer,
                        offset=0,fadeIn=0,fadeOut=0,props={"visible":True,"x":0,"y":0},animation={},effects={},**extra)
                source=clip(1,"particle",0,0,3,particle={"type":kind,"count":12,"size":100,"opacity":100,
                    "color":"#55aaff","spread":180,"lifetime":1,"loop":1,"sourceX":50,"sourceY":50,"seed":1})
                camera=clip(2,"camera",1,1,1,cameraItem={"projection":"orthographic","x":0,"y":0,"z":2000,
                    "rotationX":0,"rotationY":0,"rotationZ":0,"zoom":100,"fov":45,"bloomStrength":400,
                    "bloomRadius":24,"bloomThreshold":0,"bloomExposure":exposure})
                doc={"schema":"tokie-project/1","name":"Particle bloom "+kind,"width":160,"height":90,"fps":1,
                    "initialProjection":"orthographic","layerCount":2,"position":0,"assets":[],"items":[source,camera]}
                project=browser.audio_project(doc,root,root,1)
                result=browser.capture(doc,{},project,root)
                raw=decode_video_frames(["ffmpeg","-v","error","-i",str(result),"-fps_mode","passthrough","-f","rawvideo","-pix_fmt","rgb24","-"])
                size=160*90*3
                self.assertEqual(len(raw),3*size)
                def energy(frame): return sum(raw[frame*size+2:(frame+1)*size:3])
                self.assertGreater(energy(0),1000)
                self.assertLess(sum(abs(a-b) for a,b in zip(raw[:size],raw[2*size:])),1000)
                halo=sum(raw[size+i+2] for i in range(0,size,3) if max(raw[i:i+3])<=2 and max(raw[2*size+i:2*size+i+3])<=2)
                if kind=="sparkle":
                    self.assertGreater(energy(1),energy(0)+500)
                    self.assertGreater(halo,500)
                else:
                    self.assertLess(abs(energy(1)-energy(0)),1000)
                    self.assertLess(halo,500)
                halos[kind]=halo
        return halos

    def test_shared_luminous_billboards_actual_fixed_scene(self,with_material=False):
        if not find_spec("playwright"):
            if os.environ.get("TOKIE_REQUIRE_BROWSER_TEST")=="1":
                self.fail("Playwright is required for shared particle bloom")
            self.skipTest("optional Chromium shared particle bloom")
        import io
        from PIL import Image
        from playwright.sync_api import sync_playwright
        def clip(i,kind,layer,start,length,**extra):
            return dict(id=i,kind=kind,text=kind,name=kind,asset=None,start=start,length=length,layer=layer,
                offset=0,fadeIn=0,fadeOut=0,props={"visible":True,"x":0,"y":0},animation={},effects={},**extra)
        p={"type":"minecraftBillboard","motion":"spark","count":1,"size":24,"opacity":100,
            "spread":0,"depth":0,"speed":0,"gravity":0,"wind":0,"lifetime":1,"loop":1,"seed":1,"sprite":"1x1:ffffffff"}
        a=clip(1,"particle",0,0,3,particle={**p,"color":"#ff0000"})
        b=clip(2,"particle",1,0,3,particle={**p,"color":"#0000ff"})
        if with_material:
            a=clip(1,"text",0,0,3,material={"text3D":True,"emission":100,"emissionColor":"#ff0000",
                "faceMaterialMode":"common","color":"#ff0000","receiveLight":False,"castShadow":False})
            a["text"]="I"
            a["props"]["fontSize"]=32
        a["props"]["x"]=-12
        b["props"]["x"]=12
        camera=clip(3,"camera",2,1,1,cameraItem={"projection":"orthographic","x":0,"y":0,"z":2000,
            "rotationX":0,"rotationY":0,"rotationZ":0,"zoom":100,"fov":45,"bloomStrength":400,
            "bloomRadius":40,"bloomThreshold":0,"bloomExposure":800})
        doc={"schema":"tokie-project/1","name":"Shared billboard bloom","width":160,"height":90,"fps":1,
            "initialProjection":"orthographic","layerCount":3,"position":0,"assets":[],"items":[a,b,camera]}
        def route_static(route):
            if not route.request.url.startswith(browser.ORIGIN+"/"):route.abort();return
            path=browser.local_static(route.request.url[len(browser.ORIGIN):].split("?",1)[0])
            if path is None:route.abort();return
            route.fulfill(path=str(path))
        with sync_playwright() as pw:
            bundled=Path(pw.chromium.executable_path);executable=shutil.which("chromium") if not bundled.is_file() else None
            instance=pw.chromium.launch(headless=True,executable_path=executable,args=["--enable-unsafe-swiftshader"])
            try:
                page=instance.new_page(viewport={"width":160,"height":90},device_scale_factor=1,service_workers="block")
                page.route("**/*",route_static);page.goto(browser.render_url("v6"),wait_until="load")
                page.evaluate("doc=>TokieOfflineFrames.init(doc,160,90)",doc)
                frames=[]
                for t in (0,1,2,1):
                    page.evaluate("t=>TokieOfflineFrames.frameAt(t)",t)
                    groups=page.evaluate("()=>[...document.querySelectorAll('canvas[data-shared-particle-bloom],canvas[data-shared-bloom]')].filter(c=>!c.hidden).map(c=>c.dataset.sharedParticleBloom||c.dataset.sharedBloom)")
                    self.assertEqual(groups,["1,2"] if t==1 else [])
                    frames.append(Image.open(io.BytesIO(page.locator("#tlPreview").screenshot(type="png",animations="allow"))).convert("RGB").tobytes())
                self.assertEqual(frames[1],frames[3])
                self.assertEqual(frames[0],frames[2])
                self.assertGreater(sum(1 for i in range(0,len(frames[1]),3)
                    if max(frames[0][i:i+3])<=2 and frames[1][i]>8 and frames[1][i+2]>8),10)
            finally:instance.close()

    def test_shared_v6_and_billboard_actual_fixed_scene(self):
        self.test_shared_luminous_billboards_actual_fixed_scene(with_material=True)

    def test_hdr_particle_exposure_fixed_frames(self):
        low=self.test_luminous_particle_camera_bloom_fixed_frames(100)
        high=self.test_luminous_particle_camera_bloom_fixed_frames(800)
        self.assertGreater(high["sparkle"],low["sparkle"]+500)
        self.assertLess(abs(high["confetti"]-low["confetti"]),500)

    def test_static_image_material_camera_bloom_fixed_frames(self,exposure=100):
        if not find_spec("playwright") or not shutil.which("ffmpeg"):
            if os.environ.get("TOKIE_REQUIRE_BROWSER_TEST")=="1":
                self.fail("Chromium smoke test dependencies are required")
            self.skipTest("optional Playwright/FFmpeg integration test")
        from PIL import Image,ImageDraw
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp)
            img=Image.new("RGBA",(160,90),(0,0,0,0))
            ImageDraw.Draw(img).rectangle((72,37,87,52),fill=(85,170,255,255))
            img.save(root/"emitter.png")
            def clip(i,kind,layer,start,length,asset=None,**extra):
                return dict(id=i,kind=kind,text=kind,name=kind,asset=asset,start=start,length=length,
                    layer=layer,offset=0,fadeIn=0,fadeOut=0,props={"visible":True,"x":0,"y":0},animation={},effects={},**extra)
            image=clip(1,"image",0,0,3,101,material={"emission":100,"emissionColor":"#55aaff",
                "color":"#ffffff","receiveLight":False,"castShadow":False})
            camera=clip(2,"camera",1,1,1,cameraItem={"projection":"orthographic","x":0,"y":0,"z":2000,
                "rotationX":0,"rotationY":0,"rotationZ":0,"zoom":100,"fov":45,"bloomStrength":400,
                "bloomRadius":40,"bloomThreshold":0,"bloomExposure":exposure})
            doc={"schema":"tokie-project/1","name":"Static image material bloom","width":160,"height":90,"fps":1,
                "initialProjection":"orthographic","layerCount":2,"position":0,
                "assets":[{"id":101,"kind":"image","name":"emitter.png","duration":3}],"items":[image,camera]}
            project=browser.audio_project(doc,root,root,1)
            path=browser.capture(doc,browser.media_paths(doc,root),project,root)
            raw=decode_video_frames(["ffmpeg","-v","error","-i",str(path),"-fps_mode","passthrough","-f","rawvideo","-pix_fmt","rgb24","-"])
            size=160*90*3
            self.assertEqual(len(raw),3*size)
            def energy(frame):
                return sum(raw[frame*size+2:(frame+1)*size:3])
            self.assertGreater(energy(0),1000)
            self.assertGreater(energy(2),1000)
            self.assertGreater(energy(1),energy(0)+500)
            self.assertGreater(energy(1),energy(2)+500)
            halo=sum(raw[size+i+2] for i in range(0,size,3)
                if max(raw[i:i+3])<=2 and max(raw[2*size+i:2*size+i+3])<=2)
            self.assertGreater(halo,500)
            return halo

    def test_shared_uniform_bloom_actual_fixed_scene(self, with_glb=False):
        if not find_spec("playwright"):
            if os.environ.get("TOKIE_REQUIRE_BROWSER_TEST")=="1":
                self.fail("Playwright is required for shared material bloom")
            self.skipTest("optional Chromium shared bloom regression")
        import io
        from PIL import Image,ImageDraw
        from playwright.sync_api import sync_playwright
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp)
            img=Image.new("RGBA",(160,90),(0,0,0,0))
            ImageDraw.Draw(img).rectangle((74,39,85,50),fill=(255,0,0,255))
            img.save(root/"red.png")
            def clip(i,kind,layer,start,length,asset=None,**extra):
                return dict(id=i,kind=kind,text=kind,name=kind,asset=asset,start=start,length=length,
                    layer=layer,offset=0,fadeIn=0,fadeOut=0,props={"visible":True,"x":0,"y":0},animation={},effects={},**extra)
            image=clip(1,"image",0,0,3,101,material={"emission":100,"emissionColor":"#ff0000","color":"#ffffff","receiveLight":False,"castShadow":False})
            image["props"]["x"]=-12
            caption=clip(2,"text",1,0,3,material={"text3D":True,"emission":100,"emissionColor":"#0000ff",
                "faceMaterialMode":"common","color":"#0000ff","receiveLight":False,"castShadow":False})
            caption["text"]="I"
            caption["props"].update(x=12,y=0,fontSize=32)
            assets=[{"id":101,"kind":"image","name":"red.png","duration":3}]
            if with_glb:
                import hashlib,json,struct
                binary=struct.pack("<12f6H",-1,-1,0,1,-1,0,1,1,0,-1,1,0,0,1,2,0,2,3)
                gltf={"asset":{"version":"2.0"},"scene":0,"scenes":[{"nodes":[0]}],"nodes":[{"mesh":0}],
                    "meshes":[{"primitives":[{"attributes":{"POSITION":0},"indices":1,"material":0}]}],
                    "materials":[{"pbrMetallicRoughness":{"baseColorFactor":[0,0,0,1],"metallicFactor":0,"roughnessFactor":1},
                                  "emissiveFactor":[0,0,1]}],
                    "buffers":[{"byteLength":len(binary)}],
                    "bufferViews":[{"buffer":0,"byteOffset":0,"byteLength":48,"target":34962},
                                   {"buffer":0,"byteOffset":48,"byteLength":12,"target":34963}],
                    "accessors":[{"bufferView":0,"componentType":5126,"count":4,"type":"VEC3","min":[-1,-1,0],"max":[1,1,0]},
                                 {"bufferView":1,"componentType":5123,"count":6,"type":"SCALAR"}]}
                raw=json.dumps(gltf,separators=(",",":")).encode()
                raw+=b" "*((-len(raw))%4)
                glb=struct.pack("<4sII",b"glTF",2,12+8+len(raw)+8+len(binary))+struct.pack("<I4s",len(raw),b"JSON")+raw+struct.pack("<I4s",len(binary),b"BIN\0")+binary
                (root/"blue.glb").write_bytes(glb)
                assets.append({"id":102,"kind":"model","name":"blue.glb","duration":3,
                    "modelMeta":{"min":[-1,-1,0],"max":[1,1,0],"dimensions":[2,2,0],"size":len(glb),"hash":hashlib.sha256(glb).hexdigest()}})
                caption=clip(2,"model",1,0,3,102)
                caption["props"].update(x=12,y=0,scale=8)
            camera=clip(3,"camera",2,1,1,cameraItem={"projection":"orthographic","x":0,"y":0,"z":2000,
                "rotationX":0,"rotationY":0,"rotationZ":0,"zoom":100,"fov":45,"bloomStrength":400,
                "bloomRadius":40,"bloomThreshold":0,"bloomExposure":800})
            doc={"schema":"tokie-project/1","name":"Shared uniform bloom","width":160,"height":90,"fps":1,
                "initialProjection":"orthographic","layerCount":3,"position":0,
                "assets":assets,"items":[image,caption,camera]}
            paths=browser.media_paths(doc,root)
            def route_static(route):
                if not route.request.url.startswith(browser.ORIGIN+"/"):route.abort();return
                relative=route.request.url[len(browser.ORIGIN):].split("?",1)[0]
                if relative.startswith("/__render_media/"):
                    path=paths.get(int(relative.rsplit("/",1)[-1]))
                else:path=browser.local_static(relative)
                if path is None:route.abort();return
                route.fulfill(path=str(path))
            with sync_playwright() as pw:
                bundled=Path(pw.chromium.executable_path);executable=shutil.which("chromium") if not bundled.is_file() else None
                instance=pw.chromium.launch(headless=True,executable_path=executable,args=["--enable-unsafe-swiftshader"])
                try:
                    page=instance.new_page(viewport={"width":160,"height":90},device_scale_factor=1,service_workers="block")
                    page.route("**/*",route_static);page.goto(browser.render_url("v6"),wait_until="load")
                    page.evaluate("doc=>TokieOfflineFrames.init(doc,160,90)",doc)
                    frames=[]
                    for t in (0,1,2,1):
                        page.evaluate("t=>TokieOfflineFrames.frameAt(t)",t)
                        groups=page.evaluate("()=>[...document.querySelectorAll('canvas[data-shared-bloom]')].filter(c=>!c.hidden).map(c=>c.dataset.sharedBloom)")
                        self.assertEqual(len(groups),1 if t==1 else 0,groups)
                        if t==1:self.assertEqual(set(groups[0].split(",")),{"1","2"})
                        frames.append(Image.open(io.BytesIO(page.locator("#tlPreview").screenshot(type="png",animations="allow"))).convert("RGB").tobytes())
                    self.assertEqual(frames[1],frames[3])
                    self.assertEqual(frames[0],frames[2])
                    mixed=sum(1 for i in range(0,len(frames[1]),3)
                        if max(frames[0][i:i+3])<=2 and frames[1][i]>8 and frames[1][i+2]>8)
                    self.assertGreater(mixed,10)
                finally:instance.close()

    def test_shared_glb_and_uniform_bloom_actual_fixed_scene(self):
        self.test_shared_uniform_bloom_actual_fixed_scene(with_glb=True)

    def test_hdr_uniform_material_exposure_fixed_frames(self):
        low=self.test_static_image_material_camera_bloom_fixed_frames(100)
        high=self.test_static_image_material_camera_bloom_fixed_frames(800)
        self.assertGreater(high,low+500)

    def test_v6_material_camera_bloom_fixed_frames(self):
        if not find_spec("playwright") or not shutil.which("ffmpeg"):
            if os.environ.get("TOKIE_REQUIRE_BROWSER_TEST")=="1":
                self.fail("Chromium smoke test dependencies are required")
            self.skipTest("optional Playwright/FFmpeg integration test")
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp)
            def clip(i,kind,layer,start,length,**extra):
                return dict(id=i,kind=kind,text=kind,name=kind,asset=None,start=start,length=length,
                    layer=layer,offset=0,fadeIn=0,fadeOut=0,props={"visible":True},animation={},effects={},**extra)
            caption=clip(1,"text",0,0,3,material={"text3D":True,"emission":100,"emissionColor":"#55aaff",
                "faceMaterialMode":"common","color":"#55aaff"})
            caption["text"]="I"
            # Native text defaults to y=400, which is outside this 90px project.
            # Center the actual V6 mesh so OFF frames provide a valid baseline.
            caption["props"].update(x=0,y=0,fontSize=48)
            camera=clip(2,"camera",1,1,1,cameraItem={"projection":"orthographic","x":0,"y":0,"z":2000,
                "rotationX":0,"rotationY":0,"rotationZ":0,"zoom":100,"fov":45,"bloomStrength":400,
                "bloomRadius":40,"bloomThreshold":0})
            doc={"schema":"tokie-project/1","name":"V6 material bloom","width":160,"height":90,"fps":1,
                "initialProjection":"orthographic","layerCount":2,"position":0,"assets":[],"items":[caption,camera]}
            project=browser.audio_project(doc,root,root,1)
            path=browser.capture(doc,{},project,root)
            raw=decode_video_frames(["ffmpeg","-v","error","-i",str(path),"-fps_mode","passthrough","-f","rawvideo","-pix_fmt","rgb24","-"])
            size=160*90*3
            self.assertEqual(len(raw),3*size)
            def energy(frame):
                return sum(raw[frame*size+2:(frame+1)*size:3])
            self.assertGreater(energy(0),1000)
            self.assertGreater(energy(1),energy(0)+500)
            self.assertGreater(energy(1),energy(2)+500)
            # The added energy must reach pixels outside the unlit silhouette,
            # not merely brighten the material itself.
            halo=sum(raw[size+i+2] for i in range(0,size,3)
                if max(raw[i:i+3])<=2 and max(raw[2*size+i:2*size+i+3])<=2)
            self.assertGreater(halo,500)

    def test_celestial_camera_bloom_fixed_frames(self):
        if not find_spec("playwright") or not shutil.which("ffmpeg"):
            if os.environ.get("TOKIE_REQUIRE_BROWSER_TEST")=="1":
                self.fail("Chromium smoke test dependencies are required")
            self.skipTest("optional Playwright/FFmpeg integration test")
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp)
            def clip(i,kind,layer,start,length,**extra):
                return dict(id=i,kind=kind,text=kind,name=kind,asset=None,start=start,length=length,
                    layer=layer,offset=0,fadeIn=0,fadeOut=0,props={"visible":True},animation={},effects={},**extra)
            sun=clip(1,"light",0,0,3,light={"lightType":"directional","props":{
                "directionalMode":"sun","rotationX":90,"celestialSize":3,"celestialHalo":0,
                "intensity":1000,"bloomContribution":100},"keys":[]})
            camera=clip(2,"camera",1,1,1,cameraItem={"projection":"orthographic","x":0,"y":0,"z":2000,
                "rotationX":0,"rotationY":0,"rotationZ":0,"zoom":100,"fov":45,"bloomStrength":200,
                "bloomRadius":40,"bloomThreshold":0})
            doc={"schema":"tokie-project/1","name":"Sun camera bloom","width":160,"height":90,"fps":1,
                "initialProjection":"orthographic","layerCount":2,"position":0,"assets":[],"items":[sun,camera]}
            project=browser.audio_project(doc,root,root,1)
            path=browser.capture(doc,{},project,root)
            raw=decode_video_frames(["ffmpeg","-v","error","-i",str(path),"-fps_mode","passthrough","-f","rawvideo","-pix_fmt","rgb24","-"])
            size=160*90*3
            self.assertEqual(len(raw),3*size)
            def energy(frame):
                return sum(raw[frame*size+(y*160+x)*3] for y in range(50,58) for x in range(73,88))
            self.assertGreater(energy(1),energy(0)+500)
            self.assertGreater(energy(1),energy(2)+500)

    def test_shared_sun_moon_analytic_bloom_fixed_scene(self):
        if not find_spec("playwright"):
            if os.environ.get("TOKIE_REQUIRE_BROWSER_TEST")=="1":
                self.fail("Playwright is required for shared sky bloom")
            self.skipTest("optional Chromium shared sky bloom")
        import io
        from PIL import Image
        from playwright.sync_api import sync_playwright
        def clip(i,kind,layer,start,length,**extra):
            return dict(id=i,kind=kind,text=kind,name=kind,asset=None,start=start,length=length,layer=layer,
                offset=0,fadeIn=0,fadeOut=0,props={"visible":True},animation={},effects={},**extra)
        p={"rotationX":90,"celestialSize":3,"celestialHalo":0,"intensity":1000,"bloomContribution":100}
        sun=clip(1,"light",0,0,3,light={"lightType":"directional","props":{**p,"directionalMode":"sun","rotationY":-8},"keys":[]})
        moon=clip(2,"light",1,0,3,light={"lightType":"directional","props":{**p,"directionalMode":"moon","rotationY":8,"moonPhase":50},"keys":[]})
        camera=clip(3,"camera",2,1,1,cameraItem={"projection":"orthographic","x":0,"y":0,"z":2000,
            "rotationX":0,"rotationY":0,"rotationZ":0,"zoom":100,"fov":45,"bloomStrength":200,
            "bloomRadius":40,"bloomThreshold":0,"bloomExposure":800})
        doc={"schema":"tokie-project/1","name":"Shared sky bloom","width":160,"height":90,"fps":1,
            "initialProjection":"orthographic","layerCount":3,"position":0,"assets":[],"items":[sun,moon,camera]}
        def route_static(route):
            if not route.request.url.startswith(browser.ORIGIN+"/"):route.abort();return
            path=browser.local_static(route.request.url[len(browser.ORIGIN):].split("?",1)[0])
            if path is None:route.abort();return
            route.fulfill(path=str(path))
        with sync_playwright() as pw:
            bundled=Path(pw.chromium.executable_path);executable=shutil.which("chromium") if not bundled.is_file() else None
            instance=pw.chromium.launch(headless=True,executable_path=executable,args=["--enable-unsafe-swiftshader"])
            try:
                page=instance.new_page(viewport={"width":160,"height":90},device_scale_factor=1,service_workers="block")
                page.route("**/*",route_static);page.goto(browser.render_url("v6"),wait_until="load")
                page.evaluate("doc=>TokieOfflineFrames.init(doc,160,90)",doc)
                frames=[]
                for at in (0,1,2,1):
                    page.evaluate("t=>TokieOfflineFrames.frameAt(t)",at)
                    groups=page.evaluate("()=>[...document.querySelectorAll('canvas[data-shared-analytic-bloom]')].map(c=>c.dataset.sharedAnalyticBloom)")
                    self.assertEqual(len(groups),1 if at==1 else 0,groups)
                    if at==1:self.assertEqual(set(groups[0].split(",")),{"1","2"})
                    frames.append(Image.open(io.BytesIO(page.locator("#tlPreview").screenshot(type="png",animations="allow"))).convert("RGB").tobytes())
                self.assertEqual(frames[1],frames[3])
                self.assertEqual(frames[0],frames[2])
                self.assertGreater(sum(frames[1]),sum(frames[0])+500)
            finally:instance.close()

    def test_camera_bloom_fixed_frames(self, hdr=False):
        if not find_spec("playwright") or not shutil.which("ffmpeg"):
            if os.environ.get("TOKIE_REQUIRE_BROWSER_TEST")=="1":
                self.fail("Chromium smoke test dependencies are required")
            self.skipTest("optional Playwright/FFmpeg integration test")
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp)
            def clip(i,kind,layer,start,length,**extra):
                return dict(id=i,kind=kind,text=kind,name=kind,asset=None,start=start,length=length,
                    layer=layer,offset=0,fadeIn=0,fadeOut=0,props={"visible":True},animation={},effects={},**extra)
            lamp=clip(1,"light",0,0,4,light={"lightType":"fluorescent","props":{
                "x":0,"y":0,"z":0,"tubeLength":70,"emitterSize":6,"rotationZ":90,"intensity":1000,
                "emitterStrength":45,"glassMaterial":False,"tubeBloomStrength":0},"keys":[]})
            camera=clip(2,"camera",1,1,1,cameraItem={"projection":"orthographic","x":0,"y":0,"z":2000,
                "rotationX":0,"rotationY":0,"rotationZ":0,"zoom":100,"fov":45,"bloomStrength":100,
                "bloomRadius":40,"bloomThreshold":10})
            strong=clip(3,"camera",1,2,1,cameraItem={**camera["cameraItem"],"bloomStrength":400})
            if hdr:
                camera["cameraItem"].update(bloomStrength=400,bloomExposure=800,bloomThreshold=0)
                strong["cameraItem"].update(bloomExposure=1600,bloomThreshold=0)
            doc={"schema":"tokie-project/1","name":"Camera bloom","width":160,"height":90,"fps":1,
                "initialProjection":"orthographic","layerCount":2,"position":0,"assets":[],"items":[lamp,camera,strong]}
            project=browser.audio_project(doc,root,root,1)
            path=browser.capture(doc,{},project,root)
            raw=decode_video_frames(["ffmpeg","-v","error","-i",str(path),"-fps_mode","passthrough","-f","rawvideo","-pix_fmt","rgb24","-"])
            size=160*90*3
            self.assertEqual(len(raw),4*size)
            def energy(frame):
                yr=range(72,82) if hdr else range(58,69)
                return sum(raw[frame*size+(y*160+x)*3+2] for y in yr for x in range(55,106))
            self.assertGreater(energy(1),energy(0)+100)
            self.assertGreater(energy(2),energy(1)+100)
            self.assertGreater(energy(2),energy(3)+(100 if hdr else 500))

    def test_fluorescent_surface_bloom_actual_fixed_scene(self):
        if not find_spec("playwright"):
            if os.environ.get("TOKIE_REQUIRE_BROWSER_TEST")=="1":
                self.fail("Playwright is required for surface bloom")
            self.skipTest("optional Chromium surface bloom")
        import io
        from PIL import Image
        from playwright.sync_api import sync_playwright
        def clip(i,kind,layer,start,length,**extra):
            return dict(id=i,kind=kind,text=kind,name=kind,asset=None,start=start,length=length,
                layer=layer,offset=0,fadeIn=0,fadeOut=0,props={"visible":True},animation={},effects={},**extra)
        lamp=clip(1,"light",0,0,3,light={"lightType":"fluorescent","props":{
            "tubeLength":100,"emitterSize":8,"rotationZ":90,"intensity":1000,"glassMaterial":True,
            "tubeBloomStrength":0,"color":"#e0f5ff"},"keys":[]})
        camera=clip(2,"camera",1,1,1,cameraItem={"projection":"orthographic","x":0,"y":0,"z":2000,
            "rotationX":0,"rotationY":0,"rotationZ":0,"zoom":100,"fov":45,"bloomStrength":400,
            "bloomRadius":32,"bloomThreshold":0,"bloomExposure":1600})
        doc={"schema":"tokie-project/1","name":"Surface tube bloom","width":160,"height":90,"fps":1,
            "initialProjection":"orthographic","layerCount":2,"position":0,"assets":[],"items":[lamp,camera]}
        def route_static(route):
            if not route.request.url.startswith(browser.ORIGIN+"/"):route.abort();return
            path=browser.local_static(route.request.url[len(browser.ORIGIN):].split("?",1)[0])
            if path is None:route.abort();return
            route.fulfill(path=str(path))
        with sync_playwright() as pw:
            bundled=Path(pw.chromium.executable_path);executable=shutil.which("chromium") if not bundled.is_file() else None
            instance=pw.chromium.launch(headless=True,executable_path=executable,args=["--enable-unsafe-swiftshader"])
            try:
                page=instance.new_page(viewport={"width":160,"height":90},device_scale_factor=1,service_workers="block")
                page.route("**/*",route_static);page.goto(browser.render_url("v6"),wait_until="load")
                page.evaluate("doc=>TokieOfflineFrames.init(doc,160,90)",doc)
                frames=[]
                for t in (0,1,2,1):
                    page.evaluate("t=>TokieOfflineFrames.frameAt(t)",t)
                    modes=page.evaluate("()=>[...document.querySelectorAll('canvas[data-tube-surface-bloom]')].filter(c=>!c.hidden).map(c=>c.dataset.tubeSurfaceBloom)")
                    if t==1:
                        self.assertEqual(len(modes),1)
                        self.assertIn(modes[0],["float","ldr"])
                    else:self.assertEqual(modes,[])
                    frames.append(Image.open(io.BytesIO(page.locator("#tlPreview").screenshot(type="png",animations="allow"))).convert("RGB").tobytes())
                self.assertEqual(frames[1],frames[3])
                self.assertEqual(frames[0],frames[2])
                self.assertGreater(sum(1 for i in range(0,len(frames[1]),3)
                    if max(frames[0][i:i+3])<=2 and frames[1][i+2]>8),30)
            finally:instance.close()

    def test_hdr_analytical_lamp_bloom_fixed_frames(self):
        self.test_camera_bloom_fixed_frames(hdr=True)

    def test_fluorescent_bloom_fixed_frames(self):
        if not find_spec("playwright") or not shutil.which("ffmpeg"):
            if os.environ.get("TOKIE_REQUIRE_BROWSER_TEST")=="1":
                self.fail("Chromium smoke test dependencies are required")
            self.skipTest("optional Playwright/FFmpeg integration test")
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp)
            light=dict(id=1,kind="light",text="bloom",name="bloom",asset=None,start=0,length=3,
                layer=0,offset=0,fadeIn=0,fadeOut=0,props={"visible":True},animation={},effects={},
                light={"lightType":"fluorescent","props":{
                    "x":0,"y":0,"z":0,"tubeLength":100,"emitterSize":10,"rotationZ":90,
                    "range":80,"intensity":1000,"glassMaterial":False,"tubeBloomRadius":400
                },"keys":[{"field":"tubeBloomStrength","time":1,"value":100,"ease":"hold"},
                          {"field":"intensity","time":1,"value":1000,"ease":"hold"},
                          {"field":"intensity","time":2,"value":0,"ease":"hold"}]})
            doc={"schema":"tokie-project/1","name":"Tube bloom","width":160,"height":90,"fps":1,
                "initialProjection":"orthographic","layerCount":1,"position":0,"assets":[],"items":[light]}
            project=browser.audio_project(doc,root,root,1)
            path=browser.capture(doc,{},project,root)
            raw=decode_video_frames(["ffmpeg","-v","error","-i",str(path),"-fps_mode","passthrough","-f","rawvideo","-pix_fmt","rgb24","-"])
            size=160*90*3
            self.assertEqual(len(raw),3*size)
            def energy(frame):
                return sum(raw[frame*size+(y*160+x)*3+2] for y in range(54,66) for x in range(50,111))
            self.assertGreater(energy(1),energy(0)+500)
            self.assertLess(energy(2),energy(1))

    def test_point_light_has_camera_starburst_highlights(self):
        if not find_spec("playwright") or not shutil.which("ffmpeg"):
            if os.environ.get("TOKIE_REQUIRE_BROWSER_TEST")=="1":
                self.fail("Chromium smoke test dependencies are required")
            self.skipTest("optional Playwright/FFmpeg integration test")
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp)
            light=dict(id=1,kind="light",text="point",name="point",asset=None,start=0,length=1,
                layer=0,offset=0,fadeIn=0,fadeOut=0,props={"visible":True},animation={},effects={},
                light={"lightType":"point","props":{
                    "x":0,"y":0,"z":0,"range":600,"intensity":1000,"color":"#fff4df",
                    "emitterVisible":True,"emitterSize":24,"emitterStrength":100,"flareStrength":100,"flareLength":100,"haloSize":100,"haloStrength":100,"targetMode":"scene"
                },"keys":[]})
            doc={"schema":"tokie-project/1","name":"Point light flare","width":160,"height":90,"fps":1,
                "initialProjection":"orthographic","layerCount":1,"position":0,"assets":[],"items":[light]}
            project=browser.audio_project(doc,root,root,1)
            path=browser.capture(doc,{},project,root)
            raw=subprocess.check_output(["ffmpeg","-v","error","-i",str(path),"-frames:v","1","-f","rawvideo","-pix_fmt","rgb24","-"])
            def pixel(x,y):
                i=(y*160+x)*3
                return tuple(raw[i:i+3])
            core=pixel(80,45);diagonal=pixel(112,13);horizontal=pixel(112,45);vertical=pixel(80,13);outside=pixel(8,10)
            self.assertGreater(min(core),180,core)
            self.assertGreater(max(diagonal),20,diagonal)
            self.assertGreater(max(horizontal),12,horizontal)
            self.assertGreater(max(vertical),12,vertical)
            self.assertLess(max(outside),8,outside)

    def test_mobile_glass_block_preview_png_and_glb(self):
        try:
            from playwright.sync_api import sync_playwright
        except ImportError:
            if os.environ.get("TOKIE_REQUIRE_BROWSER_TEST")=="1":
                self.fail("Playwright is required for the modeling smoke test")
            self.skipTest("optional Playwright modeling integration test")
        from base64 import b64decode
        from io import BytesIO
        import json
        import mimetypes
        import shutil
        import struct
        from urllib.parse import unquote,urlsplit
        from PIL import Image

        root=Path(__file__).resolve().parent.parent
        origin="http://tokie.test"
        def route_request(route):
            if not route.request.url.startswith(origin):route.abort();return
            relative=unquote(urlsplit(route.request.url).path).lstrip("/") or "index.html"
            target=(root/relative).resolve()
            if not target.is_relative_to(root) or not target.is_file():route.abort();return
            mime="application/javascript" if target.suffix==".js" else mimetypes.guess_type(target.name)[0] or "application/octet-stream"
            route.fulfill(path=str(target),content_type=mime,headers={"Cache-Control":"no-store"})

        with sync_playwright() as pw:
            bundled=Path(pw.chromium.executable_path)
            executable=shutil.which("chromium") if not bundled.is_file() else None
            try:
                chromium=pw.chromium.launch(headless=True,executable_path=executable,args=["--enable-unsafe-swiftshader"])
            except Exception as error:
                if os.environ.get("TOKIE_REQUIRE_BROWSER_TEST")=="1":raise
                self.skipTest(f"optional Chromium modeling integration test: {error}")
            try:
                context=chromium.new_context(viewport={"width":390,"height":844},device_scale_factor=2,is_mobile=True,has_touch=True,service_workers="block")
                context.route("**/*",route_request)
                page=context.new_page();page.set_default_timeout(30000)
                page.goto(origin+"/index.html",wait_until="load")
                page.locator("#mobMore").wait_for(state="visible")
                page.locator("#mobMore").click()
                page.locator("#modelingOpenMobile").click()
                self.assertFalse(page.locator("#mobMoreDialog").is_visible(),"opening modeling should close the mobile menu")
                page.wait_for_function("document.querySelector('#modelingStatus')?.textContent.includes('召喚して編集')",timeout=45000)
                page.locator("#modelingShape").select_option("glassBlock")
                page.locator("#modelingAdd").click()
                self.assertIn("ガラスブロック",page.locator("#modelingObjects option").first.text_content())
                image_data=page.locator("#modelingHost canvas").evaluate("canvas=>canvas.toDataURL('image/png')")
                preview=Image.open(BytesIO(b64decode(image_data.split(",",1)[1]))).convert("RGBA")
                self.assertGreater(sum(alpha>16 for alpha in preview.getchannel("A").tobytes()),100,"Three.js preview should draw visible pixels")
                page.locator("#modelingPNG").click()
                page.wait_for_function("document.querySelector('#modelingStatus')?.textContent.includes('透過PNGをタイムラインに追加')",timeout=30000)
                with page.expect_download(timeout=30000) as pending:
                    page.locator("#modelingGLB").click()
                glb=Path(pending.value.path()).read_bytes()
                self.assertEqual(glb[:4],b"glTF")
                json_length,chunk_type=struct.unpack_from("<II",glb,12)
                self.assertEqual(chunk_type,0x4E4F534A)
                document=json.loads(glb[20:20+json_length].decode("utf-8").rstrip("\0"))
                self.assertIn("KHR_materials_transmission",document["extensionsUsed"])
                material=document["materials"][0]["extensions"]
                self.assertAlmostEqual(material["KHR_materials_transmission"]["transmissionFactor"],1.0,places=2)
                self.assertAlmostEqual(material.get("KHR_materials_ior",{}).get("ior",1.5),1.5,places=2)
            finally:
                chromium.close()

    def test_offline_frame_waits_for_three_plane_without_model(self):
        if not find_spec("playwright"):
            if os.environ.get("TOKIE_REQUIRE_BROWSER_TEST") == "1":
                self.fail("Chromium integration test dependencies are required")
            self.skipTest("optional Playwright integration test")
        from io import BytesIO
        from PIL import Image
        from playwright.sync_api import sync_playwright

        image = BytesIO()
        Image.new("RGB", (64, 64), (37, 108, 192)).save(image, format="PNG")
        doc = dict(schema="tokie-project/1", name="Three frame", width=64, height=64,
                   fps=4, layerCount=3, position=0, initialProjection="orthographic",
                   assets=[dict(id=1, kind="image", name="tile.png", duration=1)],
                   items=[dict(id=2, kind="image", asset=1, text="Tile", name="Tile",
                               start=.25, length=2.0, offset=0, layer=0, fadeIn=0, fadeOut=0,
                               props={"visible": True}, animation={}, effects={})])
        camera = dict(projection="orthographic", x=0, y=0, z=2000,
                      rotationX=0, rotationY=0, rotationZ=0, zoom=100, fov=45)
        keys = [
            dict(time=0, frame=camera, ease="linear"),
            dict(time=.125, frame={**camera, "x": 16}, ease="linear"),
        ]
        for item_id, start, settings in [(3, .5, {"near": 2100}), (4, .75, {"far": 1900}),
                                         (5, .25, {"keys": keys}), (6, 0, {})]:
            doc["items"].append(dict(id=item_id, kind="camera", asset=None,
                                     text="Camera", name="Camera", start=start, length=.25,
                                     offset=0, layer=2, fadeIn=0, fadeOut=0,
                                     props={"visible": True}, animation={}, effects={},
                                     cameraItem={**camera, **settings}))
        doc["items"].append(dict(id=7, kind="light", asset=None, text="Light", name="Light",
                                 start=0, length=.25, offset=0, layer=1, fadeIn=0, fadeOut=0,
                                 props={"visible": True}, animation={}, effects={},
                                 light={"lightType": "point", "props": {
                                     "color": "#00ff00", "intensity": 500, "z": -10,
                                     "targetMode": "selected", "targetIds": "999",
                                     "emitterSize": 3,
                                 }}))
        # Keep camera geometry assertions in clear air. Separately verify that
        # a scoped light with a different target still removes neutral illumination.
        doc["items"].append({**doc["items"][-1], "id": 13, "start": 2, "length": .25,
                             "light": {"lightType": "point", "props": {
                                 "targetMode": "selected", "targetIds": "999",
                                 "intensity": 500, "emitterVisible": False}}})
        doc["items"].append(dict(id=8, kind="light", asset=None, text="Exposure", name="Exposure",
                                 start=1, length=.25, offset=0, layer=1, fadeIn=0, fadeOut=0,
                                 props={"visible": True}, animation={}, effects={},
                                 light={"lightType": "point", "props": {
                                     "color": "#ff0000", "intensity": 1000, "z": 4, "range": 24,
                                     "targetMode": "selected", "targetIds": "2", "emitterVisible": False,
                                     "autoRange": False,
                                 }}))
        doc["items"].append({**doc["items"][0], "id": 9, "layer": 2, "start": 1,
                             "length": .25, "props": {"visible": True, "x": 8, "z": 1, "scale": 10}})
        exposure_item = doc["items"][-2]
        for item_id, time, light_type, extra in [
            (10, 1.25, "spot", {"z": 12, "range": 50, "rotationX": -90, "angle": 40,
                                "emitterVisible": False}),
            (11, 1.50, "directional", {"rotationX": -90}),
            (12, 1.75, "area", {"z": 4, "range": 24, "width": 8, "height": 8,
                                "emitterVisible": False}),
        ]:
            doc["items"].append({**exposure_item, "id": item_id, "start": time, "light": {
                "lightType": light_type, "props": {
                    "color": "#ff0000", "intensity": 1000, "targetMode": "selected",
                    "targetIds": "2", **({"autoRange": False} if light_type != "directional" else {}), **extra
                }
            }})

        def route_static(route):
            if not route.request.url.startswith(browser.ORIGIN + "/"):
                route.abort()
                return
            relative = route.request.url[len(browser.ORIGIN):].split("?", 1)[0]
            if relative == "/__render_media/1":
                route.fulfill(body=image.getvalue(), content_type="image/png")
            elif path := browser.local_static(relative):
                route.fulfill(path=str(path))
            else:
                route.abort()

        with sync_playwright() as pw:
            instance = pw.chromium.launch(args=["--enable-unsafe-swiftshader"])
            try:
                page = instance.new_page(viewport={"width": 64, "height": 64}, service_workers="block")
                page.route("**/*", route_static)
                page.goto(browser.ORIGIN + "/?offlineRender=1")
                page.evaluate("doc => TokieOfflineFrames.init(doc, 64, 64)", doc)
                page.evaluate("TokieOfflineFrames.frameAt(0.25)")
                self.assertEqual(page.locator("#tlImage").evaluate("el => el.style.visibility"), "hidden")
                rgb = Image.open(BytesIO(page.locator("#tlPreview").screenshot())).convert("RGB")
                self.assertEqual(rgb.getpixel((32, 32)), (37, 108, 192))
                self.assertEqual(rgb.getpixel((56, 32)), (37, 108, 192))
                page.evaluate("TokieOfflineFrames.frameAt(0.375)")
                rgb = Image.open(BytesIO(page.locator("#tlPreview").screenshot())).convert("RGB")
                self.assertEqual(rgb.getpixel((56, 32)), (0, 0, 0))
                self.assertEqual(rgb.getpixel((32, 32)), (37, 108, 192))
                for time in (.5, .75):
                    page.evaluate("time => TokieOfflineFrames.frameAt(time)", time)
                    self.assertEqual(page.locator("#tlImage").evaluate("el => el.style.visibility"), "hidden")
                    rgb = Image.open(BytesIO(page.locator("#tlPreview").screenshot())).convert("RGB")
                    self.assertEqual(rgb.getpixel((32, 32)), (0, 0, 0))
                page.evaluate("TokieOfflineFrames.frameAt(2)")
                self.assertEqual(page.locator("#tlImage").evaluate("el => el.style.visibility"), "hidden")
                rgb = Image.open(BytesIO(page.locator("#tlPreview").screenshot())).convert("RGB")
                self.assertEqual(rgb.getpixel((32, 32)), (0, 0, 0))
                self.assertEqual(rgb.getpixel((2, 32)), (0, 0, 0))
                page.evaluate("TokieOfflineFrames.frameAt(1)")
                self.assertEqual(page.locator("#cameraStage img").evaluate_all(
                    "images => images.map(el => el.style.visibility)"), ["hidden", "hidden"])
                rgb = Image.open(BytesIO(page.locator("#tlPreview").screenshot())).convert("RGB")
                r, g, b = rgb.getpixel((32, 32))
                self.assertGreater(r, 40)
                self.assertLessEqual(max(g, b), 2)
                # The higher-layer image remains neutral; the unlit area of
                # the lower image must be dark even though it is still visible.
                self.assertEqual(rgb.getpixel((40, 32)), (37, 108, 192))
                self.assertLessEqual(max(rgb.getpixel((2, 32))), 2)
                for time in (1.25, 1.5, 1.75):
                    page.evaluate("time => TokieOfflineFrames.frameAt(time)", time)
                    self.assertEqual(page.locator("#tlImage").evaluate("el => el.style.visibility"), "hidden")
                    rgb = Image.open(BytesIO(page.locator("#tlPreview").screenshot())).convert("RGB")
                    r, g, b = rgb.getpixel((32, 32))
                    self.assertGreater(r, 10 if time == 1.25 else 40)
                    self.assertLessEqual(max(g, b), 2)
                    if time != 1.5:
                        self.assertLessEqual(max(rgb.getpixel((2, 32))), 2)
                    else:
                        self.assertGreater(rgb.getpixel((2, 32))[0], 40)
                page.evaluate("TokieOfflineFrames.frameAt(0)")
                rgb = Image.open(BytesIO(page.locator("#tlPreview").screenshot())).convert("RGB")
                r, g, b = rgb.getpixel((32, 32))
                self.assertGreater(g, 80)
                self.assertEqual((r, b), (0, 0))
                self.assertEqual(page.locator('#cameraStage canvas:not([hidden])').count(), 1)
                page.set_viewport_size({"width": 1280, "height": 800})
                page.evaluate("TokieOfflineFrames.frameAt(0.25)")
                page.locator('.tlclip.camera[data-id="5"]').focus()
                x_input = page.locator('[data-camera-item-field="x"]')
                x_input.fill("12")
                x_input.press("Tab")
                rgb = Image.open(BytesIO(page.locator("#tlPreview").screenshot())).convert("RGB")
                self.assertEqual(rgb.getpixel((56, 32)), (0, 0, 0))
                page.locator("#wsUndo").click()
                page.evaluate("TokieOfflineFrames.frameAt(0.25)")
                rgb = Image.open(BytesIO(page.locator("#tlPreview").screenshot())).convert("RGB")
                self.assertEqual(rgb.getpixel((56, 32)), (37, 108, 192))
            finally:
                instance.close()

    def test_three_timeline_surface_pixels_and_context_recovery(self):
        if not find_spec("playwright"):
            if os.environ.get("TOKIE_REQUIRE_BROWSER_TEST") == "1":
                self.fail("Chromium smoke test dependencies are required")
            self.skipTest("optional Playwright integration test")
        from playwright.sync_api import sync_playwright
        if not shutil.which("ffmpeg"):
            if os.environ.get("TOKIE_REQUIRE_BROWSER_TEST") == "1":
                self.fail("FFmpeg is required for the video fixture")
            self.skipTest("optional FFmpeg video fixture")
        video_fixture = subprocess.check_output([
            "ffmpeg", "-v", "error", "-f", "lavfi", "-i", "color=c=0x4466AA:s=16x16:r=4:d=1",
            "-c:v", "libvpx", "-threads", "1", "-f", "webm", "-"
        ])

        def route_static(route):
            prefix = "http://tokie.test/TokieEditor/"
            if not route.request.url.startswith(prefix):
                route.abort()
                return
            if route.request.url == prefix + "fixture.webm":
                route.fulfill(body=video_fixture, content_type="video/webm")
                return
            path = browser.local_static(route.request.url[len(prefix):].split("?", 1)[0])
            if path is None:
                route.abort()
                return
            route.fulfill(path=str(path))

        with sync_playwright() as pw:
            instance = pw.chromium.launch(args=["--enable-unsafe-swiftshader"])
            try:
                page = instance.new_page(service_workers="block")
                page.route("**/*", route_static)
                page.goto("http://tokie.test/TokieEditor/")
                page.evaluate("""async () => {
                    const T = await import("three");
                    if (T.REVISION !== "170") throw Error("Unexpected Three.js revision");
                    await Promise.all([
                        import("three/addons/controls/OrbitControls.js"),
                        import("three/addons/loaders/GLTFLoader.js"),
                        import("three/addons/exporters/GLTFExporter.js")
                    ]);
                    const source = document.createElement("canvas");
                    source.width = source.height = 64;
                    const ctx = source.getContext("2d");
                    ctx.fillStyle = "rgb(17, 128, 221)";
                    ctx.fillRect(16, 16, 32, 32);
                    const host = document.createElement("div");
                    document.body.append(host);
                    let gl, loseContext;
                    const create = TokieRendererCore.create;
                    TokieRendererCore.create = (...args) => {
                        const surface = create(...args);
                        gl = surface.canvas.getContext("webgl2");
                        loseContext = gl.getExtension("WEBGL_lose_context");
                        return surface;
                    };
                    const row = {id: 1, kind: "canvas", source, sourceSize: [64, 64],
                        sourceRevision: 1, pose: {x: 0, y: 0, z: 0, rx: 0, ry: 0, rz: 0, scale: 1},
                        rig: TokieCamera.defaultItem(), order: 1, opacity: 1};
                    const exposure = [{
                        x: 0, y: 0, z: 0, range: 0, color: "#ff0000",
                        gain: 1, falloff: 1, direction: [0, 0, 0], shape: [0, 0, 0]
                    }];
                    let error, rows = [row];
                    const timeline = TokieModelPreview.timelineRenderer({
                        host, onChange: () => {}, onError: (_, e) => {error = e;}
                    });
                    window.surfaceTest = {
                        draw() {
                            const drawn = timeline.draw(rows, 64, 64);
                            if (error) throw error;
                            return rows.every(item => drawn.has(item.id));
                        },
                        pixel(x, y) {
                            const rgba = new Uint8Array(4);
                            gl.readPixels(x, y, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, rgba);
                            return [...rgba];
                        },
                        split() {
                            rows = [row, {...row, id: 2, order: 2, opacity: 0.5}];
                        },
                        lightCanvas(enabled) {
                            rows = [{...row, exposure: enabled ? exposure : []}];
                        },
                        mirrorBall() {
                            const mirror = {...exposure[0], z:30, range:150, direction:[1,0,1],
                                shape:[4,64,512]};
                            rows = [{...row, exposure:[mirror]}];
                        },
                        mirrorRainbow(phase) {
                            const mirror = {...exposure[0], color:"#ffffff", z:0, range:32, direction:[1,0,phase],
                                shape:[4,10,16], mirrorColorMode:2};
                            rows = [{...row, exposure:[mirror]}];
                        },
                        flareSettings(strength) {
                            rows = [{...row, id:21, kind:"emitter",
                                emitter:{visible:true,color:"#ffffff",size:12,opacity:1,
                                    flareStrength:strength,flareLength:100,haloStrength:0,haloSize:100}}];
                        },
                        mirrorSphere(spin) {
                            rows = [{...row, id:20, kind:"emitter", pose:{...row.pose,z:30},
                                emitter:{visible:true, color:"#ffffff", size:36, opacity:1, mirrorBall:true, spin}}];
                        },
                        mirrorSamples() {
                            const values=[];
                            for(let y=20;y<=44;y+=4)for(let x=20;x<=44;x+=4)values.push(this.pixel(x,y));
                            return values;
                        },
                        async video() {
                            const video = document.createElement("video");
                            const file = await (await fetch("fixture.webm")).blob();
                            const url = URL.createObjectURL(file);
                            video.muted = true;
                            await new Promise((resolve, reject) => {
                                video.onloadeddata = resolve;
                                video.onerror = () => reject(Error("Video fixture failed to decode"));
                                video.src = url;
                            });
                            rows = [{...row, kind: "video", id: 5, video, url, videoSize: "16x16"}];
                        },
                        lightVideo() {
                            rows = [{...rows[0], exposure}];
                        },
                        pbrVideo(mode) {
                            const angle = mode === "side" ? Math.PI / 5 : 0;
                            const pbr = {color:"#ffffff",roughness:22,metallic:0,
                                reflectivity:100,emissionColor:"#000000",emission:0,
                                receiveLight:true};
                            const white = {x:0,y:0,z:30,range:150,color:"#ffffff",
                                gain:1,falloff:1,direction:[0,0,0],shape:[0,0,0]};
                            rows = [{...rows[0],pbr,exposure:mode==="off"?[]:[white],
                                rig:{...row.rig,x:2000*Math.sin(angle),z:2000*Math.cos(angle),
                                     rotationY:angle*180/Math.PI}}];
                        },
                        snapshots() {
                            return [...host.children].filter(canvas => !canvas.hidden).map(canvas =>
                                [...canvas.getContext("2d").getImageData(32, 32, 1, 1).data]);
                        },
                        async depth() {
                            async function image(id, order, z, color) {
                                const canvas = document.createElement("canvas");
                                canvas.width = canvas.height = 8;
                                const ctx = canvas.getContext("2d");
                                ctx.fillStyle = color;
                                ctx.fillRect(0, 0, 8, 8);
                                const file = await new Promise(resolve => canvas.toBlob(resolve));
                                return {...row, id, order, kind: "image", file,
                                    url: URL.createObjectURL(file), pose: {...row.pose, z}};
                            }
                            rows = await Promise.all([
                                image(3, 1, 20, "#ff0000"),
                                image(4, 2, 0, "#0000ff")
                            ]);
                        },
                        lose() {
                            return new Promise(resolve => {
                                gl.canvas.addEventListener("webglcontextlost", resolve, {once: true});
                                loseContext.loseContext();
                            });
                        },
                        restore() {loseContext.restoreContext();},
                        clear() {timeline.clear(); return host.childElementCount;}
                    };
                    surfaceTest.draw();
                }""")
                page.wait_for_function("surfaceTest.draw()")
                self.assertEqual(page.evaluate("surfaceTest.pixel(32, 32)"), [17, 128, 221, 255])
                self.assertEqual(page.evaluate("surfaceTest.pixel(1, 1)"), [0, 0, 0, 0])
                page.evaluate("surfaceTest.lightCanvas(true)")
                page.wait_for_function("surfaceTest.draw()")
                r, g, b, a = page.evaluate("surfaceTest.pixel(32, 32)")
                self.assertGreater(r, 17)
                self.assertEqual((g, b, a), (128, 221, 255))
                self.assertEqual(page.evaluate("surfaceTest.pixel(1, 1)"), [0, 0, 0, 0])
                page.evaluate("surfaceTest.mirrorBall()")
                page.wait_for_function("surfaceTest.draw()")
                mirror = page.evaluate("surfaceTest.pixel(32, 32)")
                self.assertGreater(mirror[0], 0)
                self.assertEqual(mirror[1:], [0, 0, 255])
                page.evaluate("surfaceTest.mirrorRainbow(0)")
                page.wait_for_function("surfaceTest.draw()")
                rainbow = page.evaluate("surfaceTest.mirrorSamples()")
                page.evaluate("surfaceTest.mirrorRainbow(120)")
                page.wait_for_function("surfaceTest.draw()")
                self.assertNotEqual(rainbow, page.evaluate("surfaceTest.mirrorSamples()"))
                page.evaluate("surfaceTest.flareSettings(100)")
                page.wait_for_function("surfaceTest.draw()")
                lit = page.evaluate("surfaceTest.mirrorSamples()")
                page.evaluate("surfaceTest.flareSettings(0)")
                page.wait_for_function("surfaceTest.draw()")
                self.assertNotEqual(lit, page.evaluate("surfaceTest.mirrorSamples()"))
                self.assertGreater(page.evaluate("surfaceTest.pixel(32, 32)")[3], 0)
                page.evaluate("surfaceTest.mirrorSphere(0)")
                page.wait_for_function("surfaceTest.draw()")
                sphere = page.evaluate("surfaceTest.mirrorSamples()")
                self.assertEqual(page.evaluate("surfaceTest.pixel(32, 32)")[3], 255)
                self.assertGreater(len({tuple(p) for p in sphere if p[3] == 255}), 4)
                self.assertEqual(page.evaluate("surfaceTest.pixel(1, 1)"), [0, 0, 0, 0])
                page.evaluate("surfaceTest.mirrorSphere(0.7)")
                page.wait_for_function("surfaceTest.draw()")
                self.assertNotEqual(sphere, page.evaluate("surfaceTest.mirrorSamples()"))
                page.evaluate("surfaceTest.lightCanvas(false)")
                page.wait_for_function("surfaceTest.draw()")
                page.evaluate("surfaceTest.lose()")
                page.wait_for_function("!surfaceTest.draw()")
                page.evaluate("surfaceTest.restore()")
                page.wait_for_function("surfaceTest.draw()")
                self.assertEqual(page.evaluate("surfaceTest.pixel(32, 32)"), [17, 128, 221, 255])
                page.evaluate("surfaceTest.split()")
                page.wait_for_function("surfaceTest.draw()")
                self.assertEqual(page.evaluate("surfaceTest.snapshots()"), [[17, 128, 221, 255]] * 2)
                page.evaluate("surfaceTest.depth()")
                page.wait_for_function("surfaceTest.draw()")
                # The nearer red plane wins even though blue is on a higher timeline layer.
                self.assertEqual(page.evaluate("surfaceTest.pixel(32, 32)"), [255, 0, 0, 255])
                page.evaluate("surfaceTest.video()")
                page.wait_for_function("surfaceTest.draw()")
                unlit = page.evaluate("surfaceTest.pixel(32, 32)")
                self.assertGreater(unlit[2], 130)
                page.evaluate("surfaceTest.lightVideo()")
                page.wait_for_function("surfaceTest.draw()")
                lit = page.evaluate("surfaceTest.pixel(32, 32)")
                self.assertGreater(lit[0], unlit[0] + 15)
                self.assertEqual(lit[1:], unlit[1:])
                page.evaluate('surfaceTest.pbrVideo("off")')
                page.wait_for_function("surfaceTest.draw()")
                pbr_off = page.evaluate("surfaceTest.pixel(32, 32)")
                self.assertTrue(all(abs(a-b)<=2 for a,b in zip(pbr_off,unlit)), (pbr_off,unlit))
                page.evaluate('surfaceTest.pbrVideo("front")')
                page.wait_for_function("surfaceTest.draw()")
                front = page.evaluate("surfaceTest.pixel(32, 32)")
                page.evaluate('surfaceTest.pbrVideo("side")')
                page.wait_for_function("surfaceTest.draw()")
                side = page.evaluate("surfaceTest.pixel(32, 32)")
                self.assertGreater(front[0],side[0]+5,(front,side))
                self.assertEqual((front[3],side[3]),(255,255))
                self.assertEqual(page.evaluate("surfaceTest.clear()"), 0)
            finally:
                instance.close()

    def test_mobile_timeline_clip_width_matches_time(self):
        if not find_spec("playwright"):
            if os.environ.get("TOKIE_REQUIRE_BROWSER_TEST")=="1":
                self.fail("Chromium smoke test dependencies are required")
            self.skipTest("optional Playwright integration test")
        import re
        from playwright.sync_api import sync_playwright
        root=Path(__file__).resolve().parent.parent
        html=(root/"index.html").read_text(encoding="utf-8")
        css="\n".join(re.findall(r"<style[^>]*>([\s\S]*?)</style>",html))
        css+="\n"+(root/"ui/workspace.css").read_text(encoding="utf-8")
        css+="\n"+(root/"ui/mobile.css").read_text(encoding="utf-8")
        with sync_playwright() as pw:
            instance=pw.chromium.launch(headless=True,args=["--no-sandbox"])
            try:
                page=instance.new_page(viewport={"width":390,"height":844},is_mobile=True,has_touch=True)
                page.set_content('<meta name="viewport" content="width=device-width, initial-scale=1"><style>'+css+'</style><div id="lane" style="position:relative;width:300px;height:48px"><div id="first" class="tlclip audio mobileTrim selected" style="left:0;width:6px"><span class="wsClipLabel"><span class="wsClipName">short clip</span></span><span class="tlhandle left"></span><span class="tlhandle right"></span></div><div id="second" class="tlclip video" style="left:6px;width:20px">next</div></div>')
                page.evaluate("document.body.className='wsPortrait';document.documentElement.className='wsPortraitRoot'")
                for mode in ("scroll","edit","multi"):
                    page.evaluate("(mode)=>document.body.dataset.mobileMode=mode",mode)
                    for width in (0.5,2,6,12,40):
                        page.evaluate("(w)=>{document.querySelector('#first').style.width=w+'px';document.querySelector('#second').style.left=w+'px'}",width)
                        boxes=page.evaluate("()=>{const a=document.querySelector('#first').getBoundingClientRect(),b=document.querySelector('#second').getBoundingClientRect();return [a.width,a.right,b.left]}")
                        self.assertLessEqual(abs(boxes[0]-width),0.1,(mode,width,boxes))
                        self.assertLessEqual(boxes[1],boxes[2]+0.1,(mode,width,boxes))
            finally:
                instance.close()

    def test_light_material_pixel_and_export(self):
        if not find_spec("playwright") or not shutil.which("ffmpeg"):
            if os.environ.get("TOKIE_REQUIRE_BROWSER_TEST")=="1":
                self.fail("Chromium smoke test dependencies are required")
            self.skipTest("optional Playwright/FFmpeg integration test")
        from PIL import Image,ImageDraw
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp)
            img=Image.new("RGBA",(160,90),(0,0,0,0))
            ImageDraw.Draw(img).rectangle((65,35,94,54),fill=(48,48,48,255))
            # Opaque black must not become a white/colored veil under fallback lighting.
            ImageDraw.Draw(img).rectangle((77,39,83,43),fill=(0,0,0,255))
            img.save(root/"tile.png")
            def clip(i,kind,start,length,layer,props,**extra):
                return dict(id=i,kind=kind,text=kind,name=kind,asset=1 if kind=="image" else None,
                    start=start,length=length,layer=layer,offset=0,fadeIn=0,fadeOut=0,
                    props=props,animation={},effects={},**extra)
            doc={"schema":"tokie-project/1","name":"Light smoke","width":160,"height":90,"fps":4,
                "layerCount":5,"position":0,"assets":[{"id":1,"kind":"image","name":"tile.png","duration":1.5}],
                "items":[
                    clip(2,"image",0,1.5,0,{"x":-42,"visible":True}),
                    clip(3,"image",0,1.5,1,{"visible":True},material={"castShadow":True,"reflectionStrength":40,"reflectionFade":100}),
                    clip(4,"light",.25,.75,2,{"visible":True},light={"lightType":"ambient",
                        "props":{"targetMode":"selected","targetIds":"3","color":"#ff0000","intensity":0},
                        "keys":[{"field":"intensity","time":.25,"value":500,"ease":"linear"}]}),
                    clip(6,"image",0,1.5,3,{"x":0,"y":-25,"visible":True}),
                    clip(7,"image",0,1.5,4,{"x":0,"y":25,"visible":True}),
                    clip(5,"light",1,.5,3,{"visible":True},light={"lightType":"point",
                        "props":{"targetMode":"scene","x":0,"y":0,"z":0,"range":160,"intensity":100,"color":"#0000ff"}})
                ]}
            original=copy.deepcopy(doc)
            project=browser.audio_project(doc,root,root,4)
            self.assertEqual(doc,original)
            self.assertEqual(project[3],1.5)
            path=browser.capture(doc,browser.media_paths(doc,root),project,root)
            raw=subprocess.check_output(["ffmpeg","-v","error","-i",str(path),"-f","rawvideo","-pix_fmt","rgb24","-"])
            frame_size=160*90*3
            self.assertEqual(len(raw),6*frame_size)
            def rgb(frame,x,y):
                i=frame*frame_size+(y*160+x)*3
                return tuple(raw[i:i+3])
            baseline=rgb(0,80,45)
            target=rgb(2,80,45)
            other=rgb(2,38,45)
            self.assertGreater(baseline[0],25)
            self.assertGreater(target[0],baseline[0]+15)
            self.assertLess(max(rgb(2,80,41)),8)
            # Ambient base is off for every lower layer, even the non-target.
            self.assertLess(max(target[1:]),8)
            self.assertGreater(rgb(0,38,45)[0],25)
            self.assertLess(max(other),8)
            self.assertTrue(all(abs(a-b)<8 for a,b in zip(rgb(3,80,45),target)))
            self.assertGreater(rgb(4,80,45)[2],baseline[2]+5)
            self.assertLess(max(rgb(4,80,41)),8)
            self.assertLess(max(rgb(4,38,41)),8)
            self.assertLess(max(rgb(4,80,45)[:2]),8)
            for y in (20,70):
                self.assertGreater(rgb(0,80,y)[0],25)
                self.assertTrue(all(abs(a-b)<8 for a,b in zip(rgb(4,80,y),rgb(0,80,y))))
            # Exercise final mux/codec path, not just the intermediate lossless frames.
            output=root/"light.mp4"
            browser.render(doc,root,output,fps=4)
            self.assertGreater(output.stat().st_size,0)
            self.assertEqual(doc,original)

    def test_camera_item_scoped_projection(self):
        if not find_spec("playwright") or not shutil.which("ffmpeg"):
            if os.environ.get("TOKIE_REQUIRE_BROWSER_TEST")=="1":
                self.fail("Chromium smoke test dependencies are required")
            self.skipTest("optional Playwright/FFmpeg integration test")
        from PIL import Image,ImageDraw
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp)
            img=Image.new("RGBA",(160,90),(0,0,0,0))
            ImageDraw.Draw(img).rectangle((74,39,85,50),fill=(240,240,240,255))
            img.save(root/"tile.png")
            def clip(i,kind,layer,x=0,**extra):
                return dict(id=i,kind=kind,text=kind,name=kind,asset=1 if kind=="image" else None,
                    start=.25 if kind=="camera" else 0,length=.5 if kind=="camera" else 1,
                    layer=layer,offset=0,fadeIn=0,fadeOut=0,props={"x":x,"visible":True},
                    animation={},effects={},**extra)
            doc={"schema":"tokie-project/1","name":"Camera smoke","width":160,"height":90,"fps":4,
                "layerCount":3,"position":0,"assets":[{"id":1,"kind":"image","name":"tile.png","duration":1}],
                "items":[clip(2,"image",0,-40),clip(3,"image",1,0),clip(4,"image",2,40),
                    clip(5,"camera",1,cameraItem={"projection":"orthographic","x":20,"y":10,"z":2000,
                        "rotationX":0,"rotationY":0,"rotationZ":0,"zoom":100,"fov":45})]}
            project=browser.audio_project(doc,root,root,4)
            path=browser.capture(doc,browser.media_paths(doc,root),project,root)
            raw=subprocess.check_output(["ffmpeg","-v","error","-i",str(path),"-f","rawvideo","-pix_fmt","rgb24","-"])
            def red(frame,x,y):
                return raw[(frame*160*90+y*160+x)*3]
            self.assertGreater(red(0,40,45),180)
            self.assertGreater(red(1,20,55),180)
            self.assertLess(red(1,40,45),80)
            self.assertGreater(red(2,20,55),180)
            self.assertGreater(red(3,40,45),180)
            for frame in range(4):
                self.assertGreater(red(frame,80,45),180)
                self.assertGreater(red(frame,120,45),180)

    def test_camera_projection_switch_and_z_scale(self):
        if not find_spec("playwright") or not shutil.which("ffmpeg"):
            if os.environ.get("TOKIE_REQUIRE_BROWSER_TEST")=="1":
                self.fail("Chromium smoke test dependencies are required")
            self.skipTest("optional Playwright/FFmpeg integration test")
        from PIL import Image,ImageDraw
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp)
            img=Image.new("RGBA",(160,90),(0,0,0,0))
            ImageDraw.Draw(img).rectangle((70,35,89,54),fill=(240,240,240,255))
            img.save(root/"tile.png")

            def item(i,kind,layer,start,length,props,**extra):
                return dict(id=i,kind=kind,text=kind,name=kind,
                    asset=1 if kind=="image" else None,start=start,length=length,
                    layer=layer,offset=0,fadeIn=0,fadeOut=0,
                    props={"visible":True,**props},animation={},effects={},**extra)

            rig=dict(x=0,y=0,z=200,rotationX=0,rotationY=0,rotationZ=0,
                zoom=100,fov=45)
            doc={"schema":"tokie-project/1","name":"Projection smoke",
                "width":160,"height":90,"fps":4,"layerCount":3,"position":0,
                "assets":[{"id":1,"kind":"image","name":"tile.png","duration":.75}],
                "items":[
                    item(2,"image",0,0,.75,{"x":-40,"z":0}),
                    item(3,"image",1,0,.75,{"x":40,"z":100}),
                    item(4,"camera",2,0,.25,{},cameraItem={**rig,"projection":"orthographic"}),
                    item(5,"camera",2,.25,.25,{},cameraItem={**rig,"projection":"perspective"}),
                    item(6,"camera",2,.5,.25,{},cameraItem={**rig,"projection":"orthographic"})
                ]}
            original=copy.deepcopy(doc)
            project=browser.audio_project(doc,root,root,4)
            path=browser.capture(doc,browser.media_paths(doc,root),project,root)
            raw=subprocess.check_output(["ffmpeg","-v","error","-i",str(path),
                "-f","rawvideo","-pix_fmt","rgb24","-"])
            frame_size=160*90*3
            self.assertEqual(len(raw),3*frame_size)

            def bounds(frame,left,right):
                points=[(x,y) for y in range(90) for x in range(left,right)
                    if raw[frame*frame_size+(y*160+x)*3]>160]
                self.assertTrue(points,"projected tile must remain visible")
                xs,ys=zip(*points)
                return min(xs),min(ys),max(xs),max(ys)

            def size(b):
                return b[2]-b[0]+1,b[3]-b[1]+1

            ortho=[bounds(0,0,80),bounds(0,80,160)]
            perspective=[bounds(1,0,80),bounds(1,80,160)]
            restored=[bounds(2,0,80),bounds(2,80,160)]
            for b in ortho:
                for dimension in size(b):
                    self.assertLessEqual(abs(dimension-20),2)
            for a,b in zip(ortho,restored):
                self.assertTrue(all(abs(x-y)<=1 for x,y in zip(a,b)))
            # At 45 degrees vertical FOV the focal length is about 109 px.
            # The tiles lie 200 and 100 units from the perspective camera.
            for dimension in size(perspective[0]):
                self.assertLessEqual(abs(dimension-11),2)
            for dimension in size(perspective[1]):
                self.assertLessEqual(abs(dimension-22),2)
            self.assertEqual(doc,original)

    def test_fixed_initial_camera_without_camera_item(self):
        if not find_spec("playwright") or not shutil.which("ffmpeg"):
            if os.environ.get("TOKIE_REQUIRE_BROWSER_TEST")=="1":
                self.fail("Chromium smoke test dependencies are required")
            self.skipTest("optional Playwright/FFmpeg integration test")
        from PIL import Image,ImageDraw
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp)
            img=Image.new("RGBA",(160,90),(0,0,0,0))
            ImageDraw.Draw(img).rectangle((70,35,89,54),fill=(240,240,240,255))
            img.save(root/"tile.png")
            def tile(i,layer,x,z):
                return dict(id=i,kind="image",text="tile",name="tile",asset=1,
                    start=0,length=.5,layer=layer,offset=0,fadeIn=0,fadeOut=0,
                    props={"visible":True,"x":x,"y":10,"z":z},animation={},effects={})
            doc={"schema":"tokie-project/1","name":"Fixed camera smoke",
                "initialProjection":"orthographic","planarCoordinates":"y-up","width":160,"height":90,
                "fps":4,"layerCount":2,"position":0,
                "assets":[{"id":1,"kind":"image","name":"tile.png","duration":.5}],
                "items":[tile(2,0,-40,-1000),tile(3,1,40,1000)]}
            original=copy.deepcopy(doc)
            project=browser.audio_project(doc,root,root,4)
            path=browser.capture(doc,browser.media_paths(doc,root),project,root)
            raw=subprocess.check_output(["ffmpeg","-v","error","-i",str(path),
                "-f","rawvideo","-pix_fmt","rgb24","-"])
            self.assertEqual(len(raw),2*160*90*3)
            for frame in range(2):
                for cx in (40,120):
                    points=[(x,y) for y in range(90) for x in range(cx-30,cx+30)
                        if raw[(frame*160*90+y*160+x)*3]>160]
                    self.assertTrue(points)
                    xs,ys=zip(*points)
                    self.assertLessEqual(abs(max(xs)-min(xs)+1-20),2)
                    self.assertLessEqual(abs(max(ys)-min(ys)+1-20),2)
                    self.assertLessEqual(abs((min(xs)+max(xs))/2-cx),1)
                    self.assertLessEqual(abs((min(ys)+max(ys))/2-34.5),1)
            self.assertEqual(doc,original)

if __name__=="__main__":unittest.main()


class RefractionBrowserTests(unittest.TestCase):
    def test_transmissive_glb_bends_opaque_timeline_backdrop(self):
        if not find_spec("playwright"):
            if os.environ.get("TOKIE_REQUIRE_BROWSER_TEST") == "1":
                self.fail("Chromium refraction test dependencies are required")
            self.skipTest("optional Playwright integration test")
        from io import BytesIO
        from PIL import Image
        from playwright.sync_api import sync_playwright

        def route_static(route):
            prefix = "http://tokie.test/TokieEditor/"
            if not route.request.url.startswith(prefix):
                route.abort()
                return
            path = browser.local_static(route.request.url[len(prefix):].split("?", 1)[0])
            if path is None:
                route.abort()
                return
            route.fulfill(path=str(path))

        with sync_playwright() as pw:
            instance = pw.chromium.launch(args=["--enable-unsafe-swiftshader"])
            try:
                page = instance.new_page(viewport={"width": 96, "height": 96}, service_workers="block")
                page.route("**/*", route_static)
                page.goto("http://tokie.test/TokieEditor/")
                page.wait_for_function("window.TokieModelPreview && window.TokieRendererCore")
                setup = page.evaluate("""async () => {
                    const T = await import("three");
                    const {GLTFExporter} = await import("three/addons/exporters/GLTFExporter.js");
                    const gltfScene = new T.Scene();
                    const glass = new T.Mesh(new T.BoxGeometry(1, 1, 1),
                        new T.MeshPhysicalMaterial({color:0xffffff,roughness:.04,transmission:1,
                            ior:1.5,thickness:.65,clearcoat:1,clearcoatRoughness:.04}));
                    glass.rotation.y = Math.PI / 5;
                    gltfScene.add(glass);
                    const bytes = await new GLTFExporter().parseAsync(gltfScene,{binary:true});
                    const modelFile = new File([bytes],"refractive.glb",{type:"model/gltf-binary"});
                    const source = document.createElement("canvas");
                    source.width = source.height = 64;
                    const ctx = source.getContext("2d");
                    ctx.fillStyle = "#ff0000";ctx.fillRect(0,0,32,64);
                    ctx.fillStyle = "#0000ff";ctx.fillRect(32,0,32,64);
                    const imageBlob = await new Promise(resolve => source.toBlob(resolve,"image/png"));
                    const imageFile = new File([imageBlob],"backdrop.png",{type:"image/png"});
                    const rig = TokieCamera.defaultItem();
                    const pose = {x:0,y:0,z:0,rx:0,ry:0,rz:0,scale:.15};
                    const rows = [
                        {id:501,kind:"image",file:imageFile,url:URL.createObjectURL(imageFile),
                            pose:{...pose,z:-80,scale:4},rig,opacity:1,order:1,lights:[],hasTimelineLights:true},
                        {id:502,kind:"model",file:modelFile,pose,rig,opacity:1,order:2,lights:[],hasTimelineLights:true}
                    ];
                    const host = document.createElement("div");
                    host.id = "refractionTestHost";
                    host.style.cssText = "position:fixed;left:0;top:0;width:64px;height:64px;z-index:999999";
                    document.body.append(host);
                    const timeline = TokieModelPreview.timelineRenderer({
                        host,onChange:()=>{},onError:(_,e)=>{throw e;}
                    });
                    window.__refractionTest = {timeline,rows,host};
                    timeline.draw([rows[0]],64,64);
                    await timeline.settle();
                    timeline.draw([rows[0]],64,64);
                    await new Promise(requestAnimationFrame);
                    return {backdropReady:true};
                }""")
                self.assertTrue(setup["backdropReady"])
                backdrop = Image.open(BytesIO(page.locator("#refractionTestHost").screenshot())).convert("RGB")
                result = page.evaluate("""async () => {
                    const {timeline,rows,host} = window.__refractionTest;
                    timeline.draw(rows,64,64);
                    await timeline.settle();
                    const drawn = timeline.draw(rows,64,64);
                    await new Promise(requestAnimationFrame);
                    return {drawn:[...drawn],canvasCount:host.querySelectorAll("canvas:not([hidden])").length};
                }""")
                self.assertEqual(set(result["drawn"]), {501, 502})
                self.assertEqual(result["canvasCount"], 1)
                refracted = Image.open(BytesIO(page.locator("#refractionTestHost").screenshot())).convert("RGB")

                def red_blue_boundary(image):
                    scores=[]
                    for x in range(20,45):
                        red,_,blue=image.getpixel((x,32))
                        scores.append(blue-red)
                    return min(range(20,45),key=lambda i:abs(scores[i-20])),scores

                backdrop_edge,backdrop_scores=red_blue_boundary(backdrop)
                glass_edge,glass_scores=red_blue_boundary(refracted)
                self.assertGreater(abs(glass_edge-backdrop_edge),1,
                    f"background edge did not bend: backdrop={backdrop_edge}/{backdrop_scores}, glass={glass_edge}/{glass_scores}")
            finally:
                instance.close()
