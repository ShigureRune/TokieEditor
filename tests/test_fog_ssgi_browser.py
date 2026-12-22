"""Real browser canvas and experimental SSGI rendering checks."""
import os
import shutil
import sys
import unittest
from pathlib import Path
from importlib.util import find_spec

ROOT=Path(__file__).resolve().parent.parent
sys.path.insert(0,str(ROOT/"scripts"))
import render_browser as browser

class FogSSGIBrowserTests(unittest.TestCase):
    def test_bounded_fog_canvas_pixels_and_legacy_exclusion(self):
        if not find_spec("playwright"):
            if os.environ.get("TOKIE_REQUIRE_BROWSER_TEST")=="1":
                self.fail("Playwright required")
            self.skipTest("optional Chromium fog integration")
        from playwright.sync_api import sync_playwright
        with sync_playwright() as pw:
            bundled=Path(pw.chromium.executable_path)
            executable=shutil.which("chromium") if not bundled.is_file() else None
            instance=pw.chromium.launch(headless=True,executable_path=executable,args=["--enable-unsafe-swiftshader"])
            try:
                page=instance.new_page(viewport={"width":390,"height":844},is_mobile=True,has_touch=True)
                page.set_content("<canvas id='fog'></canvas>")
                for name in ("environment-particles.js","tokie-world-environment.js","tokie-lights.js","tokie-volume-fog.js","tokie-cumulus.js","tokie-light-render.js","tokie-camera.js"):
                    page.add_script_tag(content=(ROOT/"engine"/name).read_text(encoding="utf-8"))
                values=page.evaluate("""()=>{
                    const canvas=document.querySelector('#fog'),clip={kind:'particle',id:1,layer:1,start:0,length:5};
                    const row=TokieLightRender.fogEffectRow(clip,EnvironmentParticles.normalize({type:'fog',fogWidth:800,fogHeight:800,fogNoise:100,fogEdge:0,fogDensity:300}),1);
                    TokieVolumeFog.paint(canvas,[row],()=>TokieCamera.defaultItem(),1920,1080);
                    const pixels=canvas.getContext('2d').getImageData(0,0,canvas.width,canvas.height).data;
                    const alpha=Array.from(pixels).filter((_,i)=>i%4===3);
                    const snapshot=()=>canvas.getContext('2d').getImageData(0,0,canvas.width,canvas.height).data;
                    const paint=rows=>TokieVolumeFog.paint(canvas,rows,()=>TokieCamera.defaultItem(),1920,1080);
                    canvas.width=1;paint([row]);const resized=snapshot();
                    const noFog=paint([]),cleared=snapshot().every(v=>v===0);
                    paint([row]);const repeated=snapshot();
                    const same=(a,b)=>a.length===b.length&&a.every((v,i)=>v===b[i]);
                    const old={item:TokieLights.create('fog')},modern={item:TokieLights.createNew('fog')};
                    return {outside:alpha[0],max:Math.max(...alpha),unique:new Set(alpha).size,
                            legacy:TokieLightRender.legacyFogAppearance([old]).alpha,
                            modern:TokieLightRender.legacyFogAppearance([modern,row]).alpha,
                            mode:modern.item.props.fogMode,
                            resizedEqual:same(pixels,resized),repeatedEqual:same(pixels,repeated),noFog,cleared};
                }""")
                self.assertEqual(values["outside"],0,values)
                self.assertGreater(values["max"],20,values)
                self.assertGreater(values["unique"],5,values)
                self.assertGreater(values["legacy"],0,values)
                self.assertEqual(values["modern"],0,values)
                self.assertEqual(values["mode"],"volume")
                self.assertTrue(values["resizedEqual"],values)
                self.assertTrue(values["repeatedEqual"],values)
                self.assertFalse(values["noFog"],values)
                self.assertTrue(values["cleared"],values)
            finally:
                instance.close()

    def test_ssgi_shader_three_light_types(self):
        if not find_spec("playwright"):
            if os.environ.get("TOKIE_REQUIRE_BROWSER_TEST")=="1":
                self.fail("Playwright required")
            self.skipTest("optional Chromium SSGI integration")
        from playwright.sync_api import sync_playwright
        prefix="http://tokie.test/TokieEditor/"
        def route_static(route):
            url=route.request.url
            if not url.startswith(prefix):
                route.abort()
                return
            rel=url[len(prefix):].split("?",1)[0]
            path=ROOT/"tests"/"ssgi-webgl-smoke.html" if rel=="tests/ssgi-webgl-smoke.html" else browser.local_static(rel)
            if path is None:
                route.abort()
                return
            route.fulfill(path=str(path))
        with sync_playwright() as pw:
            bundled=Path(pw.chromium.executable_path)
            executable=shutil.which("chromium") if not bundled.is_file() else None
            instance=pw.chromium.launch(headless=True,executable_path=executable,args=["--enable-unsafe-swiftshader"])
            try:
                page=instance.new_page(service_workers="block")
                errors=[]
                page.on("pageerror",lambda e:errors.append(str(e)))
                page.on("console",lambda m:errors.append(m.text) if m.type=="error" and ("Shader Error" in m.text or "THREE.WebGLProgram" in m.text) else None)
                page.route("**/*",route_static)
                page.goto(prefix+"tests/ssgi-webgl-smoke.html",wait_until="load")
                page.wait_for_function("document.querySelector('#result').textContent!=='Running...'",timeout=30000)
                result=page.locator("#result").inner_text()
                self.assertNotIn("FAIL / UNAVAILABLE",result)
                for light in ("directional","point","spot"):
                    self.assertIn(light+": render OK",result)
                self.assertFalse(errors,errors)
            finally:
                instance.close()

    def test_volume_exposure_survives_transparent_canvas_copy(self):
        if not find_spec("playwright"):
            if os.environ.get("TOKIE_REQUIRE_BROWSER_TEST")=="1":
                self.fail("Playwright required")
            self.skipTest("optional Chromium volume exposure integration")
        from playwright.sync_api import sync_playwright
        prefix="http://tokie.test/TokieEditor/"
        def route_static(route):
            url=route.request.url
            if not url.startswith(prefix):
                route.abort()
                return
            path=browser.local_static(url[len(prefix):].split("?",1)[0])
            if path is None:
                route.abort()
                return
            route.fulfill(path=str(path))
        with sync_playwright() as pw:
            bundled=Path(pw.chromium.executable_path)
            executable=shutil.which("chromium") if not bundled.is_file() else None
            instance=pw.chromium.launch(headless=True,executable_path=executable,args=["--enable-unsafe-swiftshader"])
            try:
                page=instance.new_page(service_workers="block")
                errors=[]
                page.on("pageerror",lambda e:errors.append(str(e)))
                page.on("console",lambda m:errors.append(m.text) if m.type=="error" and ("Shader Error" in m.text or "THREE.WebGLProgram" in m.text) else None)
                page.route("**/*",route_static)
                page.goto(prefix,wait_until="load")
                values=page.evaluate("""async()=>{
                    const T=await import('three'),source=TokieRendererLighting.emitter(T),surface=TokieRendererCore.create(T,()=>{});
                    const w=160,h=90,scene=new T.Scene(),camera=new T.OrthographicCamera(-80,80,45,-45,.1,500);
                    camera.position.z=200;camera.updateMatrixWorld(true);
                    source.model.position.y=40;scene.add(source.model);
                    for(const obj of source.model.children)obj.visible=obj===source.beam.mesh;
                    const mesh=source.beam.mesh.children.find(m=>m.userData.tokieVolumeRaster);
                    const fog=TokieLightRender.volumetricFog([{item:TokieLights.create('fog',{fogMode:'volume',intensity:180,fogAnisotropy:.45,fogMultipleScattering:25})}]);
                    const canvas=document.createElement('canvas');canvas.width=w;canvas.height=h;
                    const ctx=canvas.getContext('2d'),gl=surface.canvas.getContext('webgl2');
                    function sample(intensity,split,parallel=false,gain=100){
                        const range=parallel?160:80;
                        const settings={...fog,...(parallel?{direction:[0,-1,0],half:80}:{}),strength:TokieLightRender.volumeLightStrength(intensity,gain)};
                        source.beam.update(range,65,'#90cfff',0,settings);
                        if(!surface.render(scene,camera,w,h,split?[mesh]:null,null,0,1))throw Error('volume render failed');
                        const raw=new Uint8Array(w*h*4);gl.readPixels(0,0,w,h,gl.RGBA,gl.UNSIGNED_BYTE,raw);
                        ctx.fillStyle='#000';ctx.fillRect(0,0,w,h);ctx.drawImage(surface.canvas,0,0);
                        const copied=ctx.getImageData(0,0,w,h).data;
                        let peak=0,sum=0,copyPeak=0,invalid=0,visible=0,saturated=0;
                        for(let i=0;i<raw.length;i+=4){
                            const rgb=Math.max(raw[i],raw[i+1],raw[i+2]);
                            peak=Math.max(peak,rgb);sum+=rgb;copyPeak=Math.max(copyPeak,copied[i],copied[i+1],copied[i+2]);
                            if(rgb>raw[i+3]+2)invalid++;
                            if(rgb>8)visible++;
                            if(rgb>=254)saturated++;
                        }
                        return {peak,sum,copyPeak,invalid,visible,saturated};
                    }
                    const result={zero:sample(0,false),low:sample(50,false),high:sample(220,false),split:sample(220,true),spotPreset:sample(220,false,false,200),directional:sample(220,false,true),directionalPreset:sample(220,false,true,35),directionalSplit:sample(220,true,true,35),directionalOff:sample(220,false,true,0)};
                    source.dispose();surface.dispose();return result;
                }""")
                self.assertEqual(values["zero"]["peak"],0,values)
                self.assertGreater(values["high"]["peak"],10,values)
                self.assertGreater(values["high"]["visible"],30,values)
                self.assertGreater(values["high"]["sum"],values["low"]["sum"]*2,values)
                self.assertGreater(values["spotPreset"]["sum"],values["high"]["sum"],values)
                self.assertGreater(values["directional"]["sum"],values["directionalPreset"]["sum"],values)
                self.assertGreater(values["directionalPreset"]["visible"],0,values)
                self.assertEqual(values["directionalOff"]["peak"],0,values)
                self.assertLessEqual(values["directionalPreset"]["saturated"],values["directional"]["saturated"],values)
                self.assertGreater(values["directionalSplit"]["visible"],0,values)
                for mode in ("high","split"):
                    self.assertEqual(values[mode]["invalid"],0,values)
                    self.assertGreater(values[mode]["copyPeak"],values[mode]["peak"]*.8,values)
                    self.assertGreater(values[mode]["visible"],30,values)
                self.assertFalse(errors,errors)
            finally:
                instance.close()

    def test_surface_fog_and_colored_light_are_independent(self):
        if not find_spec("playwright"):
            if os.environ.get("TOKIE_REQUIRE_BROWSER_TEST")=="1":
                self.fail("Playwright required")
            self.skipTest("optional Chromium surface color integration")
        from playwright.sync_api import sync_playwright
        prefix="http://tokie.test/TokieEditor/"
        def route_static(route):
            url=route.request.url
            path=browser.local_static(url[len(prefix):].split("?",1)[0]) if url.startswith(prefix) else None
            if path is None:
                route.abort()
                return
            route.fulfill(path=str(path))
        with sync_playwright() as pw:
            bundled=Path(pw.chromium.executable_path)
            executable=shutil.which("chromium") if not bundled.is_file() else None
            instance=pw.chromium.launch(headless=True,executable_path=executable,args=["--enable-unsafe-swiftshader"])
            try:
                page=instance.new_page(service_workers="block")
                page.route("**/*",route_static)
                page.goto(prefix,wait_until="load")
                values=page.evaluate("""async()=>{
                    const T=await import('three');
                    const {GLTFExporter}=await import('three/addons/exporters/GLTFExporter.js');
                    const {GLTFLoader}=await import('three/addons/loaders/GLTFLoader.js');
                    const source=new T.Mesh(new T.BoxGeometry(60,60,60),new T.MeshStandardMaterial({color:'#db3030',roughness:.75,metalness:0}));
                    const bytes=await new GLTFExporter().parseAsync(source,{binary:true});
                    const gltf=await new GLTFLoader().parseAsync(bytes,'');
                    const scene=new T.Scene(),camera=new T.OrthographicCamera(-80,80,45,-45,.1,500);
                    camera.position.z=200;camera.updateMatrixWorld(true);
                    scene.add(gltf.scene);
                    const light=new T.DirectionalLight(0xffffff,2);
                    light.position.set(0,0,200);scene.add(light,light.target);
                    const surface=TokieRendererCore.create(T,()=>{});
                    const gl=surface.canvas.getContext('webgl2');
                    const medium={fogMode:'volume',color:'#637a9b',intensity:450,fogDistance:100};
                    const row=gain=>({item:TokieLights.create('fog',{...medium,fogSurfaceStrength:gain})});
                    function sample(fog,color){
                        light.color.set(color);
                        scene.fog=fog?new T.FogExp2(fog.color,fog.density):null;
                        if(!surface.render(scene,camera,160,90))throw Error('surface render failed');
                        const rgba=new Uint8Array(4);gl.readPixels(80,45,1,1,gl.RGBA,gl.UNSIGNED_BYTE,rgba);
                        return Array.from(rgba);
                    }
                    const full=TokieLightRender.depthFog([row(100)]),off=TokieLightRender.depthFog([row(0)]);
                    const out={baseline:sample(null,0xffffff),fog:sample(full,0xffffff),off:sample(off,0xffffff),
                        blue:sample(off,0x0000ff),material:gltf.scene.children[0].material.color.getHexString(),
                        volumeEqual:JSON.stringify(TokieLightRender.volumetricFog([row(0)]))===JSON.stringify(TokieLightRender.volumetricFog([row(100)]))};
                    surface.dispose();return out;
                }""")
                self.assertEqual(values["material"],"db3030",values)
                self.assertGreater(values["baseline"][0],values["baseline"][2]+30,values)
                self.assertGreater(values["fog"][2],values["fog"][0],values)
                self.assertEqual(values["off"],values["baseline"],values)
                self.assertLess(values["blue"][0],values["baseline"][0],values)
                self.assertTrue(values["volumeEqual"],values)
            finally:
                instance.close()

    def test_celestial_disks_canvas_pixels(self):
        if not find_spec("playwright"):
            if os.environ.get("TOKIE_REQUIRE_BROWSER_TEST")=="1":
                self.fail("Playwright required")
            self.skipTest("optional Chromium celestial integration")
        from playwright.sync_api import sync_playwright
        with sync_playwright() as pw:
            bundled=Path(pw.chromium.executable_path)
            executable=shutil.which("chromium") if not bundled.is_file() else None
            instance=pw.chromium.launch(headless=True,executable_path=executable)
            try:
                page=instance.new_page()
                page.set_content("<canvas id='sky'></canvas>")
                for name in ("tokie-world-environment.js","tokie-lights.js","tokie-volume-fog.js","tokie-cumulus.js","tokie-light-render.js","tokie-camera.js"):
                    page.add_script_tag(content=(ROOT/"engine"/name).read_text(encoding="utf-8"))
                values=page.evaluate("""()=>{
                    const canvas=document.querySelector('#sky'),rig=TokieCamera.defaultItem(),ctx=canvas.getContext('2d');
                    function sample(mode,phase=50,rotationX=90){
                        const row={item:TokieLights.create('directional',{directionalMode:mode,rotationX,celestialSize:12,celestialHalo:50,moonPhase:phase})};
                        const drawn=TokieLightRender.paintCelestials(canvas,[row],()=>rig,320,180,TokieCamera.itemViewPoint);
                        const pixel=(x,y)=>Array.from(ctx.getImageData(x,y,1,1).data);
                        return {drawn,center:pixel(160,90),left:pixel(150,90),right:pixel(170,90),corner:pixel(0,0),halo:pixel(200,90)};
                    }
                    const values={normal:sample('normal'),sun:sample('sun'),full:sample('moon'),newMoon:sample('moon',0),half:sample('moon',25),behind:sample('sun',50,-90)};
                    const row=(id,props)=>({id,layer:0,time:0,item:TokieLights.create('directional',{directionalMode:'sun',rotationX:90,celestialSize:12,celestialHalo:50,...props})});
                    const hidden=[row(1,{celestialVisible:false}),row(2,{enabled:false}),row(3,{intensity:0}),row(4,{celestialOpacity:0})];
                    const paint=rows=>{
                        const drawn=TokieLightRender.paintCelestials(canvas,rows,()=>rig,320,180,TokieCamera.itemViewPoint);
                        return {drawn,pixels:ctx.getImageData(0,0,320,180).data};
                    };
                    const a=paint([row(5,{})]),b=paint([...hidden,row(5,{})]),c=paint(hidden);
                    values.budget={drawn:b.drawn,equal:a.pixels.every((v,i)=>v===b.pixels[i]),hiddenDrawn:c.drawn,hiddenClear:c.pixels.every(v=>v===0)};
                    return values;
                }""")
                self.assertFalse(values["normal"]["drawn"],values)
                self.assertFalse(values["behind"]["drawn"],values)
                self.assertEqual(values["budget"],{"drawn":True,"equal":True,"hiddenDrawn":False,"hiddenClear":True},values)
                self.assertGreater(values["sun"]["center"][0],240,values)
                self.assertGreater(values["sun"]["halo"][3],0,values)
                self.assertGreater(values["full"]["center"][2],100,values)
                self.assertLess(values["newMoon"]["center"][2],20,values)
                self.assertGreater(values["half"]["right"][2],values["half"]["left"][2]+50,values)
                for mode in ("normal","sun","full","newMoon","half","behind"):
                    self.assertEqual(values[mode]["corner"][3],0,values)
            finally:
                instance.close()

    def test_ambient_stars_deterministic_sky_pixels(self):
        if not find_spec("playwright"):
            if os.environ.get("TOKIE_REQUIRE_BROWSER_TEST")=="1":
                self.fail("Playwright required")
            self.skipTest("optional Chromium star sky integration")
        from playwright.sync_api import sync_playwright
        with sync_playwright() as pw:
            bundled=Path(pw.chromium.executable_path)
            executable=shutil.which("chromium") if not bundled.is_file() else None
            instance=pw.chromium.launch(headless=True,executable_path=executable,args=["--enable-unsafe-swiftshader"])
            try:
                page=instance.new_page(viewport={"width":390,"height":844},is_mobile=True,has_touch=True)
                page.set_content("<canvas id='sky'></canvas>")
                for name in ("tokie-world-environment.js","tokie-lights.js","tokie-volume-fog.js","tokie-cumulus.js","tokie-light-render.js","tokie-camera.js"):
                    page.add_script_tag(content=(ROOT/"engine"/name).read_text(encoding="utf-8"))
                values=page.evaluate("""()=>{
                    const canvas=document.querySelector('#sky'),ctx=canvas.getContext('2d'),rig=TokieCamera.defaultItem();
                    const make=props=>({item:TokieLights.create('ambient',{ambientMode:'stars',starDensity:180,starSize:3,...props}),time:0});
                    const moon={item:TokieLights.create('directional',{directionalMode:'moon',rotationX:90,celestialSize:10,celestialHalo:0})};
                    function sample(rows,camera=rig){
                        const drawn=TokieLightRender.paintCelestials(canvas,rows,()=>camera,640,360,TokieCamera.itemViewPoint);
                        const data=ctx.getImageData(0,0,640,360).data;
                        let visible=0,hash=2166136261;
                        for(let i=0;i<data.length;i+=4){if(data[i+3]>0)visible++;hash=Math.imul(hash^data[i+3],16777619);}
                        return {drawn,visible,hash,center:Array.from(ctx.getImageData(320,180,1,1).data)};
                    }
                    const stars=make({}),steady=make({starTwinkle:0});
                    return {normal:sample([make({ambientMode:'normal'})]),off:sample([make({starVisible:false})]),base:sample([stars]),
                        repeat:sample([stars]),translated:sample([stars],{...rig,x:300,y:100,z:4500}),
                        rotated:sample([stars],{...rig,rotationY:15}),later:sample([{...stars,time:2}]),
                        steady:sample([steady]),steadyLater:sample([{...steady,time:2}]),moon:sample([moon]),both:sample([moon,stars]),
                        dense:sample([make({starDensity:360})])};
                }""")
                self.assertFalse(values["normal"]["drawn"],values)
                self.assertFalse(values["off"]["drawn"],values)
                self.assertEqual(values["normal"]["visible"],0,values)
                self.assertGreater(values["base"]["visible"],30,values)
                self.assertEqual(values["base"],values["repeat"],values)
                self.assertEqual(values["base"],values["translated"],values)
                self.assertNotEqual(values["base"]["hash"],values["rotated"]["hash"],values)
                self.assertNotEqual(values["base"]["hash"],values["later"]["hash"],values)
                self.assertEqual(values["steady"],values["steadyLater"],values)
                self.assertGreater(values["dense"]["visible"],values["base"]["visible"],values)
                self.assertEqual(values["both"]["center"],values["moon"]["center"],values)
            finally:
                instance.close()
