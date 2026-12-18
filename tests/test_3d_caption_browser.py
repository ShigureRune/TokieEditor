"""Chromium integration check for Japanese extruded/PBR caption rendering."""
import shutil
import unittest
import os
from pathlib import Path
from urllib.parse import unquote

import sys
ROOT=Path(__file__).resolve().parent.parent
sys.path.insert(0,str(ROOT/"scripts"))
import render_browser as browser


class ThreeDimensionalCaptionTests(unittest.TestCase):
    def test_direct_screen_output_pixels_v6(self):
        """A6c1: real V6 geometry in an isolated output viewport, no feed texture."""
        try:
            from playwright.sync_api import sync_playwright
        except ImportError:
            if os.environ.get("TOKIE_REQUIRE_BROWSER_TEST")=="1":
                self.fail("Playwright is required")
            self.skipTest("optional direct screen integration")
        prefix="http://tokie.test/TokieEditor/"
        def route_static(route):
            if not route.request.url.startswith(prefix):
                route.abort(); return
            path=browser.local_static(unquote(route.request.url[len(prefix):].split("?",1)[0]))
            if path is None:
                route.abort(); return
            route.fulfill(path=str(path),content_type="application/javascript" if path.suffix in (".js",".mjs") else None)
        with sync_playwright() as pw:
            executable=shutil.which("chromium") if not Path(pw.chromium.executable_path).is_file() else None
            chromium=pw.chromium.launch(headless=True,executable_path=executable,args=["--enable-unsafe-swiftshader"])
            try:
                page=chromium.new_page(service_workers="block")
                page.context.route("**/*",route_static)
                page.goto(prefix,wait_until="load")
                page.wait_for_function("typeof TokieRendererCore !== 'undefined' && typeof TokieCaption3DV6 !== 'undefined'")
                result=page.evaluate("""async()=>{
                    await document.fonts.ready;
                    const T=await import('three'),renderer=TokieRendererCore.create(T,()=>{});
                    const root=new T.Scene(),feed=new T.Scene();
                    const camera=new T.OrthographicCamera(-160,160,90,-90,1,10000);
                    camera.position.z=2000;camera.updateMatrixWorld(true);
                    // Fill the root with blue at a depth nearer than the V6 mesh.
                    // The direct screen must clear its own depth, but not outside.
                    const backgroundGeometry=new T.PlaneGeometry(320,180);
                    const backgroundMaterial=new T.MeshBasicMaterial({color:0x0000ff});
                    const background=new T.Mesh(backgroundGeometry,backgroundMaterial);
                    background.position.z=1900;root.add(background);
                    const p=TokieMaterials.normalize({text3D:true,color:'#ff0000',sideColor:'#ff0000',
                        bevelColor:'#ff0000',emissionColor:'#ff0000',emission:100,
                        extrusionDepth:64,bevelEnabled:false});
                    const spec={text:'O',size:112,lineHeight:1,stroke:0,font:'700 112px sans-serif',anchor:[50,50]};
                    let caption;
                    try{
                        caption=await TokieCaption3DV6.load(spec,{extrusionDepth:64,bevelEnabled:false},p);
                        caption.model.rotation.y=Math.PI/2;feed.add(caption.model);
                        const read=()=>{
                            // Only test readback uses a 2D copy; renderer writes directly.
                            const c=document.createElement('canvas');
                            c.width=renderer.canvas.width;c.height=renderer.canvas.height;
                            const ctx=c.getContext('2d');ctx.drawImage(renderer.canvas,0,0);
                            return ctx.getImageData(0,0,c.width,c.height).data;
                        };
                        function measure(s){
                            const w=320*s,h=180*s,rect={x:40*s,y:10*s,w:240*s,h:135*s};
                            if(!renderer.render(root,camera,w,h))throw Error('root render failed');
                            const before=read();
                            const rejected=!renderer.renderDirectScreen(feed,camera,{...rect,w:0});
                            const unchanged=read().every((v,i)=>v===before[i]);
                            if(!renderer.renderDirectScreen(feed,camera,rect))throw Error('direct pass failed');
                            const data=read();let red=0,outsideChanged=0;
                            for(let y=0;y<h;y++)for(let x=0;x<w;x++){
                                const i=(y*w+x)*4,inside=x>=rect.x&&x<rect.x+rect.w&&y>=rect.y&&y<rect.y+rect.h;
                                if(inside&&data[i]>120&&data[i]>data[i+1]+60&&data[i]>data[i+2]+60)red++;
                                if(!inside&&(data[i]!==before[i]||data[i+1]!==before[i+1]||data[i+2]!==before[i+2]||data[i+3]!==before[i+3]))outsideChanged++;
                            }
                            const px=(x,y)=>Array.from(data.slice((y*w+x)*4,(y*w+x)*4+4));
                            const insideBlack=px(rect.x+2*s,rect.y+2*s);
                            const fullSize=renderer.canvas.width===w&&renderer.canvas.height===h;
                            // A subsequent full root draw must not inherit clipping.
                            if(!renderer.render(root,camera,w,h))throw Error('root redraw failed');
                            const restored=read().every((v,i)=>v===before[i]);
                            return {red,outsideChanged,insideBlack,fullSize,restored,rejected,unchanged};
                        }
                        function compareCrop(cam,rect){
                            const {x,y,w,h}=rect,ow=320,oh=180;
                            // Ground truth: draw the complete screen at the same pixel
                            // density, then compare only the region that should be visible.
                            renderer.render(root,camera,w,h);
                            if(!renderer.renderDirectScreen(feed,cam,{x:0,y:0,w,h}))throw Error('reference failed');
                            const reference=read();
                            renderer.render(root,camera,ow,oh);
                            const before=read(),projection=cam.projectionMatrix.elements.slice();
                            if(!renderer.renderDirectScreen(feed,cam,rect))throw Error('cropped pass failed');
                            const data=read();let red=0,expectedRed=0,mismatch=0,outsideChanged=0;
                            const isRed=(d,i)=>d[i]>120&&d[i]>d[i+1]+60&&d[i]>d[i+2]+60;
                            for(let py=0;py<oh;py++)for(let px=0;px<ow;px++){
                                const i=(py*ow+px)*4,u=px-x,v=py-y;
                                if(u>=0&&u<w&&v>=0&&v<h){
                                    const j=(v*w+u)*4,actual=isRed(data,i),expected=isRed(reference,j);
                                    red+=actual;expectedRed+=expected;mismatch+=actual!==expected;
                                }else if(data.slice(i,i+4).some((value,k)=>value!==before[i+k]))outsideChanged++;
                            }
                            const noOp=renderer.renderDirectScreen(feed,cam,{x:-1000,y:-1000,w:100,h:100})&&read().every((v,i)=>v===data[i]);
                            return {red,expectedRed,mismatch,outsideChanged,noOp,fullSize:renderer.canvas.width===ow&&renderer.canvas.height===oh,
                                cameraUnchanged:cam.projectionMatrix.elements.every((v,i)=>v===projection[i])};
                        }
                        const perspective=new T.PerspectiveCamera(6,16/9,1,10000);
                        perspective.position.z=2000;perspective.updateMatrixWorld(true);
                        const small=measure(1),large=measure(6);
                        const crops=[
                            compareCrop(camera,{x:-220,y:-120,w:640,h:360}),
                            compareCrop(camera,{x:-80,y:20,w:400,h:225}),
                            compareCrop(perspective,{x:40,y:-90,w:640,h:360})
                        ];
                        return {small,large,crops};
                    }finally{caption?.dispose();backgroundGeometry.dispose();backgroundMaterial.dispose();renderer.dispose();}
                }""")
                for sample in (result["small"],result["large"]):
                    self.assertGreater(sample["red"],500,result)
                    self.assertEqual(sample["outsideChanged"],0,result)
                    self.assertEqual(sample["insideBlack"],[0,0,0,255],result)
                    for key in ("fullSize","restored","rejected","unchanged"):
                        self.assertTrue(sample[key],result)
                # A 1440px-wide screen is rendered at output density, not 960px.
                self.assertGreater(result["large"]["red"],result["small"]["red"]*30,result)
                for crop in result["crops"]:
                    self.assertGreater(crop["expectedRed"],500,result)
                    self.assertGreater(crop["red"],500,result)
                    self.assertLess(crop["mismatch"],max(50,crop["expectedRed"]*.03),result)
                    self.assertEqual(crop["outsideChanged"],0,result)
                    for key in ("noOp","fullSize","cameraUnchanged"):
                        self.assertTrue(crop[key],result)
                print("A6c1 direct screen pixel counts:",result,flush=True)
            finally:
                chromium.close()

    def test_fixed_single_surface_capture_v6_and_glb(self):
        try:
            from playwright.sync_api import sync_playwright
        except ImportError:
            if os.environ.get("TOKIE_REQUIRE_BROWSER_TEST")=="1": self.fail("Playwright is required")
            self.skipTest("optional 3D capture integration")
        prefix="http://tokie.test/TokieEditor/"
        def route_static(route):
            if not route.request.url.startswith(prefix): route.abort(); return
            path=browser.local_static(unquote(route.request.url[len(prefix):].split("?",1)[0]))
            if path is None: route.abort(); return
            route.fulfill(path=str(path),content_type="application/javascript" if path.suffix in (".js",".mjs") else None)
        with sync_playwright() as pw:
            executable=shutil.which("chromium") if not Path(pw.chromium.executable_path).is_file() else None
            chromium=pw.chromium.launch(headless=True,executable_path=executable,args=["--enable-unsafe-swiftshader"])
            try:
                page=chromium.new_page(service_workers="block")
                page.context.route("**/*",route_static)
                page.goto(prefix,wait_until="load")
                page.wait_for_function("typeof TokieModelPreview !== 'undefined'")
                result=page.evaluate("""async()=>{
                    await document.fonts.ready;
                    const errors=[],host=document.createElement('div');
                    const timeline=TokieModelPreview.timelineRenderer({host,onChange:()=>{},onError:(id,e)=>errors.push(String(e))});
                    const pose=(x=0,ry=0)=>TokieCamera.legacyPoseToWorld({x,y:0,z:0,rx:0,ry,rz:0,scale:.5});
                    const base={rig:TokieCamera.defaultItem(),pose:pose(),opacity:.6,order:2,lights:[],exposure:[],hasTimelineLights:false,shadowCaster:false,shadowScope:[]};
                    const spec={text:'O',size:100,lineHeight:1,stroke:0,font:'700 100px sans-serif',anchor:[50,50]},geometry={extrusionDepth:32,bevelEnabled:false};
                    const caption={...base,id:1,kind:'caption3d',caption:spec,captionKey:JSON.stringify(spec),geometry,geometryKey:JSON.stringify(geometry),captionTime:0,pbr:TokieMaterials.preset('gold')};
                    // Real GLB 2.0 triangle; no external asset or mocked renderer.
                    const positions=new Float32Array([-1,-1,0,1,-1,0,0,1,0]);
                    const gltf={asset:{version:'2.0'},scene:0,scenes:[{nodes:[0]}],nodes:[{mesh:0}],meshes:[{primitives:[{attributes:{POSITION:0},material:0}]}],materials:[{doubleSided:true,pbrMetallicRoughness:{baseColorFactor:[1,.1,.05,1],metallicFactor:0,roughnessFactor:1}}],buffers:[{byteLength:positions.byteLength}],bufferViews:[{buffer:0,byteOffset:0,byteLength:positions.byteLength,target:34962}],accessors:[{bufferView:0,componentType:5126,count:3,type:'VEC3',min:[-1,-1,0],max:[1,1,0]}]};
                    const json=new TextEncoder().encode(JSON.stringify(gltf)),n=(json.length+3)&~3,buffer=new ArrayBuffer(28+n+positions.byteLength),view=new DataView(buffer),bytes=new Uint8Array(buffer);
                    for(const [at,value] of [[0,0x46546c67],[4,2],[8,buffer.byteLength],[12,n],[16,0x4e4f534a],[20+n,positions.byteLength],[24+n,0x004e4942]])view.setUint32(at,value,true);
                    bytes.fill(32,20,20+n);bytes.set(json,20);bytes.set(new Uint8Array(positions.buffer),28+n);
                    const model={...base,id:2,kind:'model',file:new File([buffer],'triangle.glb')};
                    const opts={motion:false,temporal:'fixed'};
                    const draw=row=>timeline.draw([row],320,180,opts);
                    const pixels=row=>row.surface.getContext('2d').getImageData(0,0,row.surface.width,row.surface.height).data;
                    const count=data=>{let visible=0,transparent=0;for(let i=3;i<data.length;i+=4){if(data[i]>127)visible++;if(data[i]===0)transparent++;}return {visible,transparent};};
                    try{
                        draw(caption);const pending=timeline.captureSingleSurface(1)===null;
                        await timeline.settle();const ready=draw(caption).has(1),first=timeline.captureSingleSurface(1);
                        if(!first)throw Error('caption capture unavailable: '+errors.join(','));
                        const before=Array.from(pixels(first)),alpha=count(before);
                        draw({...caption,pose:pose(40,55)});const shifted=timeline.captureSingleSurface(1);
                        if(!shifted)throw Error('shifted capture unavailable');
                        const changed=pixels(shifted).some((v,i)=>v!==before[i]);
                        // Compare a non-central projection crop against pixels
                        // of the full V6 capture at the very same sample density.
                        const crop={x:110,y:70,width:320,height:180,fullWidth:640,fullHeight:360};
                        function cropCheck(row){
                            if(!timeline.draw([row],320,180,{...opts,rasterSize:{width:640,height:360}}).has(row.id))throw Error('full raster failed');
                            const full=timeline.captureSingleSurface(row.id);
                            if(!full)throw Error('full capture failed');
                            if(!timeline.draw([row],320,180,{...opts,rasterSize:{width:crop.width,height:crop.height,crop}}).has(row.id))throw Error('crop raster failed');
                            const part=timeline.captureSingleSurface(row.id);
                            if(!part)throw Error('crop capture failed');
                            const a=full.surface.getContext('2d').getImageData(crop.x,crop.y,crop.width,crop.height).data,b=pixels(part);
                            let mismatch=0,visible=0;
                            for(let i=3;i<a.length;i+=4){const on=a[i]>127;visible+=on;mismatch+=on!==(b[i]>127);}
                            const result={visible,mismatch,width:part.surface.width,height:part.surface.height};
                            full.surface.width=full.surface.height=1;part.surface.width=part.surface.height=1;
                            return result;
                        }
                        const captionCrop=cropCheck({...caption,pose:pose(12,55)});
                        draw(model);await timeline.settle();const modelReady=draw(model).has(2),mesh=timeline.captureSingleSurface(2);
                        if(!mesh)throw Error('GLB capture unavailable: '+errors.join(','));
                        const modelAlpha=count(pixels(mesh)),wrong=timeline.captureSingleSurface(1)===null;
                        const modelCrop=cropCheck(model);
                        timeline.draw([model,caption],320,180,opts);const multi=timeline.captureSingleSurface(2)===null;
                        timeline.clear();const cleared=timeline.captureSingleSurface(2)===null;
                        const owned=pixels(first).every((v,i)=>v===before[i]);
                        return {version:TokieModelPreview.caption3DVersion(),pending,ready,modelReady,alpha,modelAlpha,changed,wrong,multi,cleared,owned,captionCrop,modelCrop,opacity:first.opacity,order:first.order,errors};
                    }finally{timeline.clear();}
                }""")
                self.assertEqual(result["version"],"v6",result)
                self.assertFalse(result["errors"],result)
                for key in ("pending","ready","modelReady","changed","wrong","multi","cleared","owned"):
                    self.assertTrue(result[key],result)
                for key in ("alpha","modelAlpha"):
                    self.assertGreater(result[key]["visible"],100,result)
                    self.assertGreater(result[key]["transparent"],100,result)
                for key in ("captionCrop","modelCrop"):
                    sample=result[key]
                    self.assertEqual((sample["width"],sample["height"]),(320,180),result)
                    self.assertGreater(sample["visible"],100,result)
                    self.assertLessEqual(sample["mismatch"],max(40,sample["visible"]*.03),result)
                self.assertAlmostEqual(result["opacity"],60)
                self.assertEqual(result["order"],2)
            finally: chromium.close()

    def test_timeline_renderer_picks_3d_surface_and_keeps_ordered_alpha_filters(self):
        try:
            from playwright.sync_api import sync_playwright
        except ImportError:
            if os.environ.get("TOKIE_REQUIRE_BROWSER_TEST")=="1": self.fail("Playwright is required for 3D surface picking")
            self.skipTest("optional Playwright surface-picking integration test")
        prefixes=("http://tokie.test/TokieEditor/","http://127.0.0.1:8765/")
        def route_static(route):
            prefix=next((value for value in prefixes if route.request.url.startswith(value)),None)
            if not prefix: route.abort(); return
            path=browser.local_static(unquote(route.request.url[len(prefix):].split("?",1)[0]))
            if path is None: route.abort(); return
            route.fulfill(path=str(path),headers={"Cache-Control":"no-store"})
        with sync_playwright() as pw:
            bundled=Path(pw.chromium.executable_path)
            executable=shutil.which("chromium") if not bundled.is_file() else None
            try: chromium=pw.chromium.launch(headless=True,executable_path=executable,args=["--enable-unsafe-swiftshader"])
            except Exception as error:
                if os.environ.get("TOKIE_REQUIRE_BROWSER_TEST")=="1": raise
                self.skipTest(str(error))
            try:
                page=chromium.new_page(viewport={"width":640,"height":480},service_workers="block")
                page.context.route("**/*",route_static)
                page.goto(prefixes[0]+"?caption3dv2=0",wait_until="load")
                page.wait_for_function("window.TokieModelPreview && typeof TokieVisualFilters !== 'undefined'")
                result=page.evaluate("""async()=>{
                    await document.fonts.ready;
                    const host=document.createElement('div');host.style.cssText='position:relative;width:320px;height:180px';document.body.append(host);
                    const errors=[],renderer=TokieModelPreview.timelineRenderer({host,onChange:()=>{},onError:(id,e)=>errors.push(String(e))});
                    const p=TokieMaterials.preset('gold'),spec={text:'日',size:64,lineHeight:1,stroke:0,font:'700 64px sans-serif',anchor:[50,50]},geometry={extrusionDepth:16,bevelEnabled:false,bevelSize:0,bevelThickness:0,bevelSegments:1};
                    const shatter={count:8,duration:2,spread:30,gravity:0,spin:0,hold:0,seed:1};
                    const visualChain=[{type:'meshShatter',value:shatter},{type:'outline',value:{width:4,color:'#ffffff'}},{type:'glow',value:{radius:8,color:'#55ddff'}}];
                    const row={id:99,kind:'caption3d',caption:spec,captionKey:JSON.stringify(spec),geometry,geometryKey:JSON.stringify(geometry),captionTime:0,shatter,shatterTime:1,pose:TokieCamera.legacyPoseToWorld({x:0,y:0,z:0,rx:0,ry:0,rz:0,scale:1}),rig:TokieCamera.defaultItem(),opacity:1,lights:[],exposure:[],pbr:p,glint:TokieVisualFilters.css({visualChain},320),order:1};
                    renderer.draw([row],320,180);await renderer.settle();renderer.draw([row],320,180);
                    let picked=null;for(let y=30;y<150&&!picked;y+=4)for(let x=90;x<230&&!picked;x+=4)picked=renderer.pickWorldAt(x,y,{left:0,top:0,width:320,height:180});
                    const canvas=[...host.querySelectorAll('canvas')].find(c=>!c.classList.contains('tokieModelPlane'));
                    const filter=canvas?.style.filter||'';renderer.clear();host.remove();return {picked,filter,errors};
                }""")
                self.assertIsNotNone(result["picked"],result)
                self.assertTrue(all(isinstance(result["picked"][axis],(int,float)) for axis in ("x","y","z")),result)
                self.assertIn("drop-shadow",result["filter"],result)
                self.assertFalse(result["errors"],result)
            finally: chromium.close()

    def test_japanese_glyph_bevel_and_timeline_render(self):
        try:
            from playwright.sync_api import sync_playwright
        except ImportError:
            if os.environ.get("TOKIE_REQUIRE_BROWSER_TEST")=="1":
                self.fail("Playwright is required for 3D caption rendering")
            self.skipTest("optional Playwright caption integration test")

        prefixes=("http://tokie.test/TokieEditor/","http://127.0.0.1:8765/")
        def route_static(route):
            prefix=next((value for value in prefixes if route.request.url.startswith(value)),None)
            if not prefix:
                route.abort();return
            path=browser.local_static(unquote(route.request.url[len(prefix):].split("?",1)[0]))
            if path is None:
                route.abort();return
            route.fulfill(path=str(path),headers={"Cache-Control":"no-store"})

        with sync_playwright() as pw:
            bundled=Path(pw.chromium.executable_path)
            executable=shutil.which("chromium") if not bundled.is_file() else None
            try:
                chromium=pw.chromium.launch(headless=True,executable_path=executable,args=["--enable-unsafe-swiftshader"])
            except Exception as error:
                if os.environ.get("TOKIE_REQUIRE_BROWSER_TEST")=="1":raise
                self.skipTest(f"optional Chromium 3D caption integration test: {error}")
            try:
                page=chromium.new_page(viewport={"width":640,"height":480},service_workers="block")
                errors=[]
                page.on("pageerror",lambda error:errors.append(str(error)))
                page.context.route("**/*",route_static)
                page.goto(prefixes[0]+"?caption3dv2=0",wait_until="load")
                page.wait_for_function("typeof TokieModelPreview !== 'undefined' && typeof Tokie3DText !== 'undefined'")
                result=page.evaluate("""async capture => {
                    await document.fonts.ready;
                    const p={...TokieMaterials.preset('gold'),textureStyle:'facets',opacity:82,outline1Width:6,outline1Color:'#ff00cc',outline2Width:3,outline2Color:'#ffffff',outerGlowStrength:75,outerGlowBlur:8,shadowStrength:35,innerGlowStrength:30,innerShadowStrength:25,highlightStrength:70,highlightSpeed:160};
                    const spec={text:'日',size:64,lineHeight:1,stroke:0,font:'700 64px "Noto Sans CJK JP"',anchor:[50,50]};
                    const shape={extrusionDepth:18,bevelEnabled:true,bevelSize:3,bevelThickness:2,bevelSegments:5,outline1Width:6,outline2Width:3};
                    const glyph=await TokieModelPreview.loadCaption3D(spec,shape,p);
                    const geometry=glyph.model.geometry;
                    // A lit-pixel count alone accepts a badly clipped, vertically flipped glyph.
                    // Compare an asymmetric glyph's actual textured silhouette to its solid mesh,
                    // using a shifted anchor so the real geometry integration is also exercised.
                    const T=await import('three');
                    const plain={...TokieMaterials.preset('gold'),textureStyle:'none',opacity:100,outline1Width:0,outline2Width:0,outline3Width:0,outline4Width:0,outerGlowStrength:0,shadowStrength:0,highlightStrength:0,innerGlowStrength:0,innerShadowStrength:0};
                    const asym=await TokieModelPreview.loadCaption3D({...spec,text:'上 F',font:'700 64px "Noto Sans CJK JP", sans-serif',anchor:[20,75]},{...shape,bevelEnabled:false,bevelSize:0,bevelThickness:0},plain);
                    const geo=asym.model.geometry, bounds=geo.boundingBox, w=bounds.max.x-bounds.min.x+8, h=bounds.max.y-bounds.min.y+8, cx=(bounds.max.x+bounds.min.x)/2, cy=(bounds.max.y+bounds.min.y)/2;
                    const view=new T.OrthographicCamera(cx-w/2,cx+w/2,cy+h/2,cy-h/2,.1,1000);
                    view.position.z=100;view.updateMatrixWorld();
                    const render=new T.WebGLRenderer({alpha:true,antialias:false,preserveDrawingBuffer:true});
                    render.setSize(320,180,false);render.setClearColor(0,0);
                    // Match the V1 production face material: its alphaTest is .01.
                    // A .5 test-only cutoff discards antialiased CanvasTexture edge coverage
                    // that the renderer intentionally preserves.
                    const productionAlphaTest=asym.model.material[0].alphaTest;
                    const solid=new T.MeshBasicMaterial({color:0xffffff}),mapped=new T.MeshBasicMaterial({color:0xffffff,map:asym.model.material[0].map,alphaTest:productionAlphaTest});
                    const scene=new T.Scene(),mesh=new T.Mesh(geo,[solid,solid,solid]);scene.add(mesh);
                    function readMask(){render.render(scene,view);const gl=render.getContext(),data=new Uint8Array(320*180*4);gl.readPixels(0,0,320,180,gl.RGBA,gl.UNSIGNED_BYTE,data);return data;}
                    const faceCanvas=asym.model.material[0].map.image;
                    const clearCorner=faceCanvas.getContext("2d").getImageData(0,0,1,1).data[3];
                    const textureSize=[faceCanvas.width,faceCanvas.height];
                    const fontProbe=document.createElement('canvas').getContext('2d');fontProbe.font='700 64px "Noto Sans CJK JP", sans-serif';
                    const fontMetrics=fontProbe.measureText('上 F');
                    const images={},face=asym.model.material[0];
                    const describe=m=>({alphaTest:m.alphaTest,opacity:m.opacity,alphaMap:!!m.alphaMap,transparent:m.transparent,depthWrite:m.depthWrite,depthTest:m.depthTest,side:m.side});
                    const diagnostics={face:describe(face),comparison:describe(mapped),groups:geo.groups,textureSize};
                    let intersection=0,union=0,solidPixels=0,texturedPixels=0;
                    try{
                        const reference=readMask();mesh.material=[mapped,solid,solid];const actual=readMask();
                        for(let i=3;i<reference.length;i+=4){const a=reference[i]>127,b=actual[i]>127;if(a)solidPixels++;if(b)texturedPixels++;if(a&&b)intersection++;if(a||b)union++;}
                        if(intersection<=union*.90 || capture){
                            for(const name of ['solid','textured','diff']){
                                const c=document.createElement('canvas');c.width=320;c.height=180;
                                const ctx=c.getContext('2d'),im=ctx.createImageData(320,180);
                                for(let i=0;i<320*180;i++){
                                    const k=i*4+3,a=reference[k]>127,b=actual[k]>127;
                                    const value=name==='solid'?reference[k]:actual[k];
                                    const rgb=name!=='diff'?[value,value,value]:a&&b?[150,150,150]:a?[255,40,40]:b?[0,200,255]:[0,0,0];
                                    im.data.set([...rgb,255],4*((179-Math.floor(i/320))*320+i%320));
                                }
                                ctx.putImageData(im,0,0);images[name]=c.toDataURL();
                            }
                            images.face=faceCanvas.toDataURL();
                        }
                    }finally{solid.dispose();mapped.dispose();render.dispose();asym.dispose();}
                    const silhouetteIoU=union?intersection/union:0;
                    const ring=await TokieModelPreview.loadCaption3D({...spec,text:'O',font:'700 64px sans-serif'},shape,p),holes=ring.holeCount,contours=glyph.contourCount;
                    ring.dispose();
                    const bevel=geometry.groups.find(group=>group.materialIndex===2);
                    const faceMaterial=glyph.model.material[0],maps={normal:!!faceMaterial.normalMap,roughness:!!faceMaterial.roughnessMap,opacity:faceMaterial.opacity,textureVersion:faceMaterial.map.version},effectVisible=glyph.model.children[0]?.visible,highlight=glyph.model.children[1],highlightVisible=highlight?.visible,highlightVersion=highlight?.material.map.version;
                    glyph.updateTime(.75,p);
                    const movingHighlightVersion=highlight.material.map.version;
                    glyph.updatePBR({...p,textureStyle:'gradient',gradientStart:'#22aaff',gradientEnd:'#ff55cc',gradientAngle:35});
                    const gradientMaps={normal:!!faceMaterial.normalMap,roughness:!!faceMaterial.roughnessMap,opacity:faceMaterial.opacity,textureVersion:faceMaterial.map.version};
                    const groups=geometry.groups.map(group=>({materialIndex:group.materialIndex,count:group.count}));
                    const beveledVertices=geometry.index?.count||geometry.attributes.position.count;
                    glyph.updateGeometry({...shape,bevelEnabled:false,bevelSize:0,bevelThickness:0});
                    const flatVertices=glyph.model.geometry.index?.count||glyph.model.geometry.attributes.position.count;
                    glyph.dispose();

                    const host=document.createElement('div');host.style.cssText='position:relative;width:320px;height:180px;';document.body.append(host);
                    const rendererErrors=[];const renderer=TokieModelPreview.timelineRenderer({host,onChange:()=>{},onError:(id,error)=>rendererErrors.push(String(error))});
                    const row={id:1,kind:'caption3d',caption:spec,captionKey:JSON.stringify(spec),geometry:shape,geometryKey:JSON.stringify(shape),captionTime:.4,pose:TokieCamera.legacyPoseToWorld({x:0,y:0,z:0,rx:0,ry:0,rz:0,scale:1}),rig:TokieCamera.defaultItem(),opacity:1,lights:[],exposure:[],pbr:p,hasTimelineLights:false,shadowCaster:true,shadowScope:[],order:1};
                    renderer.draw([row],320,180);await renderer.settle();const ids=renderer.draw([row],320,180);
                    const canvas=[...host.querySelectorAll('canvas')].find(node=>!node.classList.contains('tokieModelPlane'));
                    const gl=canvas?.getContext('webgl2'),pixels=new Uint8Array(320*180*4);if(gl)gl.readPixels(0,0,320,180,gl.RGBA,gl.UNSIGNED_BYTE,pixels);
                    let lit=0;for(let i=3;i<pixels.length;i+=4)if(pixels[i]>0&&pixels[i-1]>8)lit++;
                    renderer.clear();host.remove();
                    return {images,diagnostics,silhouetteIoU,solidPixels,texturedPixels,productionAlphaTest,clearCorner,textureSize,fontCheck:document.fonts.check('700 64px "Noto Sans CJK JP"','上'),fontMetrics:{width:fontMetrics.width,left:fontMetrics.actualBoundingBoxLeft,right:fontMetrics.actualBoundingBoxRight,ascent:fontMetrics.actualBoundingBoxAscent,descent:fontMetrics.actualBoundingBoxDescent},contours,holes,bevelCount:bevel?.count||0,groups,beveledVertices,flatVertices,maps,gradientMaps,effectVisible,highlightVisible,highlightVersion,movingHighlightVersion,rendered:ids.has(1),lit,rendererErrors};
                }""",bool(os.environ.get("TOKIE_GLYPH_DIR")))
                images=result.pop("images")
                if images:
                    import base64, json
                    out=Path(os.environ.get("TOKIE_GLYPH_DIR") or ROOT/"windows-results"/"v1-glyph")
                    out.mkdir(parents=True,exist_ok=True)
                    for name,url in images.items():
                        (out/(name+".png")).write_bytes(base64.b64decode(url.split(",",1)[1]))
                    (out/"metrics.json").write_text(json.dumps(result,indent=2),encoding="utf-8")
                    print("V1 IoU",result["silhouetteIoU"],out)
                self.assertGreater(result["solidPixels"],500,result)
                self.assertGreater(result["silhouetteIoU"],.90,result)
                self.assertEqual(result["clearCorner"],0,result)
                self.assertTrue(result["rendered"],result)
                self.assertGreater(result["bevelCount"],0,result)
                self.assertGreater(result["holes"],0,result)
                self.assertGreater(result["beveledVertices"],result["flatVertices"],result)
                self.assertTrue(result["maps"]["normal"] and result["maps"]["roughness"],result)
                self.assertEqual(result["maps"]["opacity"],.82,result)
                self.assertTrue(result["gradientMaps"]["normal"] and result["gradientMaps"]["roughness"],result)
                self.assertEqual(result["gradientMaps"]["opacity"],.82,result)
                self.assertGreater(result["gradientMaps"]["textureVersion"],result["maps"]["textureVersion"],result)
                self.assertTrue(result["effectVisible"],result)
                self.assertTrue(result["highlightVisible"],result)
                self.assertGreater(result["movingHighlightVersion"],result["highlightVersion"],result)
                self.assertGreater(result["lit"],50,result)
                self.assertFalse(result["rendererErrors"],result)
                self.assertFalse(errors,errors)
            finally:
                chromium.close()


    def test_v6_studio_lighting_and_debug_mesh(self):
        try:
            from playwright.sync_api import sync_playwright
        except ImportError:
            if os.environ.get("TOKIE_REQUIRE_BROWSER_TEST")=="1": self.fail("Playwright is required")
            self.skipTest("optional V6 integration test")
        prefix="http://tokie.test/TokieEditor/"
        def route_static(route):
            if not route.request.url.startswith(prefix): route.abort(); return
            path=browser.local_static(unquote(route.request.url[len(prefix):].split("?",1)[0]))
            if path is None: route.abort(); return
            route.fulfill(path=str(path),content_type="application/javascript" if path.suffix in (".js",".mjs") else None,headers={"Cache-Control":"no-store"})
        with sync_playwright() as pw:
            bundled=Path(pw.chromium.executable_path)
            executable=shutil.which("chromium") if not bundled.is_file() else None
            try: chromium=pw.chromium.launch(headless=True,executable_path=executable,args=["--enable-unsafe-swiftshader"])
            except Exception as error:
                if os.environ.get("TOKIE_REQUIRE_BROWSER_TEST")=="1": raise
                self.skipTest(str(error))
            try:
                page=chromium.new_page(viewport={"width":640,"height":480},service_workers="block")
                page.context.route("**/*",route_static)
                page.goto(prefix,wait_until="load")
                page.wait_for_function("typeof TokieCaption3DV6 !== 'undefined' && typeof TokieModelPreview !== 'undefined'")
                result=page.evaluate("""async (requireKanji) => {
                    await document.fonts.ready;
                    const T=await import('three'),spec={text:'O',size:64,lineHeight:1,stroke:0,font:'700 64px sans-serif',anchor:[50,50]},geometry={extrusionDepth:16,bevelEnabled:false},pbr={color:'#ffffff',sideColor:'#aabbcc',opacity:100,roughness:75,metallic:0};
                    const selected=TokieModelPreview.caption3DVersion(),normal=await TokieModelPreview.loadCaption3D(spec,geometry,pbr), diagnostic=await TokieCaption3DV6.load(spec,geometry,pbr,true);
                    const a=normal.model.geometry,b=diagnostic.model.geometry,collisionDefault=a.userData.v6.collisionCheck,same=a.index.array.every((v,i)=>v===b.index.array[i])&&a.attributes.position.array.every((v,i)=>v===b.attributes.position.array[i]);
                    const renderer=new T.WebGLRenderer({alpha:true,antialias:false,preserveDrawingBuffer:true}),scene=new T.Scene(),camera=new T.OrthographicCamera(-64,64,64,-64,.1,1000);
                    renderer.setSize(128,128,false);renderer.setClearColor(0,0);camera.position.z=100;scene.add(normal.model);renderer.render(scene,camera);
                    const gl=renderer.getContext(),pixels=new Uint8Array(128*128*4);gl.readPixels(0,0,128,128,gl.RGBA,gl.UNSIGNED_BYTE,pixels);
                    let lit=0;for(let i=0;i<pixels.length;i+=4)if(pixels[i+3]>127&&pixels[i]>35)lit++;
                    normal.setTimelineLighting(true);
                    renderer.render(scene,camera);gl.readPixels(0,0,128,128,gl.RGBA,gl.UNSIGNED_BYTE,pixels);
                    let studioLeak=0;for(let i=0;i<pixels.length;i+=4)if(pixels[i+3]>127&&Math.max(pixels[i],pixels[i+1],pixels[i+2])>5)studioLeak++;
                    const studioDisabled=normal.model.material.every(m=>m.envMapIntensity===0);
                    normal.setTimelineLighting(false);
                    const studioRestored=normal.model.material.every(m=>m.envMapIntensity===1.35);
                    const custom={...pbr,bevelColor:'#123456',sidePbrOverride:true,sideRoughness:12,bevelPbrOverride:true,bevelMetallic:50};
                    normal.updatePBR(custom);
                    const individual=normal.model.material[1].roughness===.12&&normal.model.material[2].metalness===.5;
                    normal.updatePBR({...custom,faceMaterialMode:'common'});
                    const common=normal.model.material.every(m=>m.color.getHex()===normal.model.material[0].color.getHex()&&m.roughness===normal.model.material[0].roughness&&m.metalness===normal.model.material[0].metalness);
                    normal.updatePBR(custom);
                    const restored=normal.model.material[1].roughness===.12&&normal.model.material[2].metalness===.5&&normal.model.geometry===a;
                    const ice=TokieMaterials.preset('ice');
                    normal.updatePBR({...ice,faceMaterialMode:'common'});
                    const map=normal.model.material[0].map,normalMap=normal.model.material[0].normalMap,roughMap=normal.model.material[0].roughnessMap;
                    const iceMaps=[map,normalMap,roughMap].every(t=>t?.image?.width===1024&&t?.image?.height===1024&&t.generateMipmaps&&t.minFilter===T.LinearMipmapLinearFilter)&&normal.model.material.every(m=>m.map===map&&m.normalMap===normalMap&&m.roughnessMap===roughMap&&m.transmission===.62)&&normal.model.geometry===a;
                    normal.updatePBR({...ice,faceMaterialMode:'individual',roughness:25});
                    const reused=normal.model.material[0].map===map;
                    let released=0;for(const tex of [map,normalMap,roughMap])tex?.addEventListener('dispose',()=>released++);
                    renderer.render(scene,camera);
                    normal.updatePBR({...ice,textureStyle:'gradient'});
                    const gradient=!!normal.model.material[0].map&&!normal.model.material[0].normalMap&&!normal.model.material[0].roughnessMap&&released===3;
                    normal.updatePBR(TokieMaterials.preset('gold'));
                    const cleared=normal.model.material.every(m=>!m.map&&!m.normalMap&&!m.roughnessMap)&&normal.model.geometry===a;
                    renderer.dispose();normal.dispose();diagnostic.dispose();
                    // Exercise the timeline renderer, not only the isolated V6 material.
                    const timelineHost=document.createElement('div');document.body.append(timelineHost);
                    const timelineErrors=[],timeline=TokieModelPreview.timelineRenderer({host:timelineHost,onChange:()=>{},onError:(id,error)=>timelineErrors.push(String(error))});
                    const timelineRow={id:1,kind:'caption3d',caption:spec,captionKey:'studio-off',geometry,geometryKey:'16',captionTime:0,pose:TokieCamera.legacyPoseToWorld({x:0,y:0,z:0,rx:0,ry:0,rz:0,scale:1}),rig:TokieCamera.defaultItem(),opacity:1,lights:[],exposure:[],pbr:TokieMaterials.normalize({text3D:true,color:'#ffffff',metallic:0,emission:0}),hasTimelineLights:false,disableStudio:true,shadowCaster:false,shadowScope:[],order:1};
                    function timelinePixels(){
                        const canvas=[...timelineHost.querySelectorAll('canvas')].find(node=>!node.classList.contains('tokieModelPlane'));
                        const g=canvas.getContext('webgl2'),data=new Uint8Array(canvas.width*canvas.height*4);
                        g.readPixels(0,0,canvas.width,canvas.height,g.RGBA,g.UNSIGNED_BYTE,data);
                        let opaque=0,bright=0;for(let i=0;i<data.length;i+=4)if(data[i+3]>127){opaque++;if(Math.max(data[i],data[i+1],data[i+2])>5)bright++;}
                        return {opaque,bright};
                    }
                    let timelineDark,timelineLit,timelineDrawn,glassExport;
                    try{
                        timeline.draw([timelineRow],128,128);await timeline.settle();
                        timelineDrawn=timeline.draw([timelineRow],128,128).has(1);
                        timelineDark=timelinePixels();
                        const lamp={x:0,y:0,z:0,range:0,color:'#ffffff',gain:1,falloff:1,direction:[0,0,0],shape:[0,0,0]};
                        timeline.draw([{...timelineRow,hasTimelineLights:true,exposure:[lamp]}],128,128);
                        timelineLit=timelinePixels();
                        // Fixed export consumes the same native mesh surfaces and alpha.
                        const output=document.createElement('canvas');output.width=output.height=128;
                        const ctx=output.getContext('2d');
                        const glass={...timelineRow,pbr:TokieMaterials.preset('glass3d'),disableStudio:false,hasTimelineLights:false,exposure:[]};
                        const capture=row=>{
                            const ids=timeline.draw([row],128,128,{motion:false,temporal:"fixed"});
                            const surfaces=TokieMobileExport.solidRows(timelineHost);
                            const bg=document.createElement('canvas');bg.width=bg.height=128;
                            const b=bg.getContext('2d');b.fillStyle='#204060';b.fillRect(0,0,128,128);
                            TokieMobileExport.paint(ctx,128,128,[{surface:bg,order:0,opacity:100,scale:100},...surfaces]);
                            return {drawn:ids.has(1),count:surfaces.length,pixels:ctx.getImageData(0,0,128,128).data};
                        };
                        const first=capture(glass),again=capture(glass),opaque=capture({...glass,pbr:{...glass.pbr,transmission:0}});
                        let visible=0,changed=0;
                        for(let i=0;i<first.pixels.length;i+=4){
                            if(first.pixels[i]!==32||first.pixels[i+1]!==64||first.pixels[i+2]!==96)visible++;
                            if(first.pixels[i]!==opaque.pixels[i]||first.pixels[i+1]!==opaque.pixels[i+1]||first.pixels[i+2]!==opaque.pixels[i+2])changed++;
                        }
                        glassExport={drawn:first.drawn&&again.drawn&&opaque.drawn,count:first.count,visible,changed,repeat:first.pixels.every((v,i)=>v===again.pixels[i])};
                    }finally{timeline.clear();timelineHost.remove();}
                    const host=document.createElement('div');host.style.cssText='display:block;width:500px;height:400px';document.body.append(host);
                    const mod=await import('./engine/tokie-caption3d-debug-preview.mjs'),view=mod.mount(host,()=>{});
                    try{
                        await view.update({id:1,caption:spec,captionKey:'O',geometry,geometryKey:'16',pbr});
                        const info=host.shadowRoot.getElementById('info').textContent;
                        const save=!host.shadowRoot.getElementById('save').disabled;
                        const bevelOpts={...geometry,bevelEnabled:true,bevelSize:1,bevelThickness:2,collisionCheck:true};
                        await view.update({id:1,caption:spec,captionKey:'O',geometry:bevelOpts,geometryKey:'bevel',pbr});
                        const bevelInfo=host.shadowRoot.getElementById('info').textContent;
                        const actual=[];
                        for(const text of ['O','=']){
                            const cut=await TokieModelPreview.loadCaption3D({...spec,text},bevelOpts,pbr);
                            try{actual.push({text,regions:cut.model.geometry.userData.v6.regions.map(r=>({width:r.clip?.width||0,depth:r.clip?.depth||0,reason:r.clip?.reason,bevelCount:r.bevelCount}))});}finally{cut.dispose();}
                        }
                        let kanji=[];
                        if(requireKanji){
                            const japanese=await TokieModelPreview.loadCaption3D({...spec,text:'字幕',size:128,font:'700 128px "Noto Sans CJK JP", sans-serif'},{...bevelOpts,bevelSize:3},pbr);
                            try{
                                kanji=japanese.model.geometry.userData.v6.regions.map(r=>({bounds:r.bounds,center:r.center,width:r.clip?.width||0,depth:r.clip?.depth||0,reason:r.clip?.reason,bevelCount:r.bevelCount}));
                            }finally{japanese.dispose();}
                        }
                        await view.update({id:2,caption:{...spec,text:'='},captionKey:'=',geometry,geometryKey:'16',pbr});
                        const splitInfo=host.shadowRoot.getElementById('info').textContent;
                        const checkbox=[...host.shadowRoot.querySelectorAll('#legend label')].find(l=>l.textContent==='領域色分け')?.querySelector('input');
                        const checked=checkbox?.checked;checkbox?.click();
                        const centers=[...host.shadowRoot.querySelectorAll('#legend label')].find(l=>l.textContent==='領域中心')?.querySelector('input');
                        const centerChecked=centers?.checked;centers?.click();
                        return {selected,collisionDefault,same,lit,studioLeak,studioDisabled,studioRestored,timelineDark,timelineLit,timelineDrawn,timelineErrors,glassExport,individual,common,restored,iceMaps,reused,gradient,cleared,info,save,bevelInfo,actual,kanji,splitInfo,checked,toggled:checkbox?.checked===false,centerChecked,centerToggled:centers?.checked===false};
                    }finally{view.dispose();host.remove();}
                }""", os.environ.get("TOKIE_REQUIRE_V6_KANJI_TEST")=="1")
                self.assertEqual(result["selected"],"v6",result)
                for key in ("individual","common","restored","iceMaps","reused","gradient","cleared"): self.assertTrue(result[key],result)
                self.assertFalse(result["collisionDefault"],result)
                self.assertIn("オフセット衝突判定 OFF",result["info"])
                self.assertIn("オフセット衝突判定 ON",result["bevelInfo"])
                self.assertTrue(result["same"],result)
                self.assertGreater(result["lit"],100,result)
                self.assertTrue(result["studioDisabled"] and result["studioRestored"],result)
                self.assertEqual(result["studioLeak"],0,result)
                self.assertTrue(result["timelineDrawn"],result)
                self.assertFalse(result["timelineErrors"],result)
                self.assertGreater(result["timelineDark"]["opaque"],100,result)
                self.assertEqual(result["timelineDark"]["bright"],0,result)
                self.assertGreater(result["timelineLit"]["bright"],100,result)
                glass=result["glassExport"]
                self.assertTrue(glass["drawn"] and glass["repeat"],result)
                self.assertEqual(glass["count"],1,result)
                self.assertGreater(glass["visible"],20,result)
                self.assertGreater(glass["changed"],20,result)
                self.assertIn("V6 |",result["info"])
                self.assertIn("四角形",result["info"])
                self.assertTrue(result["save"],result)
                self.assertIn("独立領域 2",result["splitInfo"])
                self.assertTrue(result["checked"] and result["toggled"],result)
                self.assertIn("固定中心 2",result["splitInfo"])
                self.assertIn("領域 1: 幅",result["bevelInfo"])
                for sample in result["actual"]:
                    self.assertTrue(sample["regions"],sample)
                    for region in sample["regions"]:
                        self.assertIn(region["width"],(0,1),sample)
                        self.assertEqual(region["width"]>0,region["depth"]>0,sample)
                        self.assertEqual(region["width"]>0,region["bevelCount"]>0,sample)
                        if not region["width"]:
                            self.assertIn("auto shrink off",region["reason"],sample)
                if os.environ.get("TOKIE_REQUIRE_V6_KANJI_TEST")=="1":
                    self.assertGreaterEqual(len(result["kanji"]),3,result["kanji"])
                    main_regions=[r for r in result["kanji"] if min(r["bounds"]["maxX"]-r["bounds"]["minX"],r["bounds"]["maxY"]-r["bounds"]["minY"])>=8]
                    self.assertGreaterEqual(len(main_regions),3,result["kanji"])
                    for region in main_regions:
                        # Reject intermediate widths: full requested bevel or explicit flat fallback.
                        self.assertIn(region["width"],(0,3),result["kanji"])
                        if not region["width"]:
                            self.assertIn("auto shrink off",region["reason"],result["kanji"])
                        self.assertEqual(region["width"]>0,region["bevelCount"]>0,result["kanji"])
                    print("V6 kanji bevel measurements:", result["kanji"], flush=True)
                self.assertTrue(result["centerChecked"] and result["centerToggled"],result)
            finally:
                chromium.close()

    def test_v2_side_view_extrusion_depth(self):
        try:
            from playwright.sync_api import sync_playwright
        except ImportError:
            if os.environ.get("TOKIE_REQUIRE_BROWSER_TEST")=="1":self.fail("Playwright is required for V2 caption rendering")
            self.skipTest("optional V2 caption integration test")
        prefix="http://tokie.test/TokieEditor/"
        def route_static(route):
            if not route.request.url.startswith(prefix):route.abort();return
            path=browser.local_static(unquote(route.request.url[len(prefix):].split("?",1)[0]))
            if path is None:route.abort();return
            route.fulfill(path=str(path),headers={"Cache-Control":"no-store"})
        with sync_playwright() as pw:
            bundled=Path(pw.chromium.executable_path)
            executable=shutil.which("chromium") if not bundled.is_file() else None
            try:chromium=pw.chromium.launch(headless=True,executable_path=executable,args=["--enable-unsafe-swiftshader"])
            except Exception as error:
                if os.environ.get("TOKIE_REQUIRE_BROWSER_TEST")=="1":raise
                self.skipTest(f"optional V2 caption integration test: {error}")
            try:
                page=chromium.new_page(viewport={"width":640,"height":480},service_workers="block")
                page.context.route("**/*",route_static)
                page.goto(prefix+"?caption3dv2=1&caption3dv3=0&caption3dsolid=1",wait_until="load")
                page.wait_for_function("typeof TokieCaption3DV2 !== 'undefined' && typeof TokieModelPreview !== 'undefined'")
                result=page.evaluate("""async () => {
                    await document.fonts.ready;
                    const T=await import('three'),p=TokieMaterials.preset('gold');
                    const spec={text:'O',size:64,lineHeight:1,stroke:0,font:'700 64px sans-serif',anchor:[50,50]};
                    const opts={extrusionDepth:16,bevelEnabled:true,bevelSize:3,bevelThickness:2,bevelSegments:4};
                    const loaded=await TokieModelPreview.loadCaption3D(spec,opts,p);
                    const scene=new T.Scene();scene.add(loaded.model);
                    const camera=new T.OrthographicCamera(-128,128,90,-90,.1,1000);
                    camera.position.set(300,0,0);camera.lookAt(0,0,0);camera.updateMatrixWorld();
                    const renderer=new T.WebGLRenderer({alpha:true,antialias:false,preserveDrawingBuffer:true});
                    renderer.setSize(256,180,false);renderer.setClearColor(0,0);
                    function measure(){
                        renderer.render(scene,camera);
                        const gl=renderer.getContext(),pixels=new Uint8Array(256*180*4);
                        gl.readPixels(0,0,256,180,gl.RGBA,gl.UNSIGNED_BYTE,pixels);
                        let left=256,right=-1;
                        for(let y=0;y<180;y++)for(let x=0;x<256;x++)if(pixels[(y*256+x)*4+3]>127){left=Math.min(left,x);right=Math.max(right,x);}
                        return right>=left?right-left+1:0;
                    }
                    try{
                        const version=loaded.model.geometry.userData.caption3DVersion,holes=loaded.holeCount,small=measure();
                        loaded.updateGeometry({...opts,extrusionDepth:100});
                        const large=measure(),geometry=loaded.model.geometry;
                        loaded.updatePBR(TokieMaterials.preset('silver'));
                        const sameGeometry=geometry===loaded.model.geometry,depth=geometry.boundingBox.max.z-geometry.boundingBox.min.z;
                        const jp=await TokieModelPreview.loadCaption3D({...spec,text:'字幕',size:128,font:'700 128px "Noto Sans CJK JP", sans-serif'},{...opts,bevelEnabled:false},p);
                        try{
                            jp.updateGeometry({...opts,bevelSize:32,bevelThickness:32,bevelSegments:12});
                            const data=jp.model.geometry.userData,report=data.bevelRegions.map((r,i)=>({...r,...data.bevelDiagnostics[i]}));
                            const total=report.reduce((n,r)=>n+r.area,0),coverage=report.filter(r=>r.width>.25).reduce((n,r)=>n+r.area,0)/total;
                            const curtain=await TokieModelPreview.loadCaption3D({...spec,text:'幕',size:256,font:'700 256px "Noto Sans CJK JP", sans-serif'},{...opts,bevelSize:3,bevelThickness:2},p);
                            let curtainReport;try{const d=curtain.model.geometry.userData;curtainReport=d.bevelRegions.map((r,i)=>({...r,...d.bevelDiagnostics[i]}));}finally{curtain.dispose();}
                            const glyphChecks=[];
                            for(const text of ['h','幕','充電しろ']){
                                const glyph=await TokieModelPreview.loadCaption3D({...spec,text,size:64,font:'700 64px "Noto Sans CJK JP", sans-serif'},opts,p);
                                try{
                                    const bevel=glyph.model.geometry.userData.outlineIoU,diagnostics=glyph.model.geometry.userData.bevelDiagnostics;
                                    glyph.updateGeometry({...opts,bevelEnabled:false});
                                    glyphChecks.push({text,bevel,flat:glyph.model.geometry.userData.outlineIoU,diagnostics});
                                }finally{glyph.dispose();}
                            }
                            const v3Checks=[];
                            for(const text of ['幕','h','8']){
                                const glyph=await TokieModelPreview.loadCaption3D({...spec,text,size:64,font:'700 64px "Noto Sans CJK JP", sans-serif'},{...opts,centerlineBevel:true},p);
                                try{
                                    const d=glyph.model.geometry.userData;
                                    v3Checks.push({text,iou:d.outlineIoU,used:d.bevelDiagnostics.some(r=>r.centerlineBevel),worker:!!d.geometryWorker,diagnostics:d.bevelDiagnostics});
                                }finally{glyph.dispose();}
                            }
                            const v5Checks=[];
                            for(const text of ['O','幕','鬱']){
                                const glyph=await TokieModelPreview.loadCaption3D({...spec,text,size:64,font:'700 64px "Noto Sans CJK JP", sans-serif'},{...opts,sweepBevel:true,centerlineBevel:true},p);
                                try{
                                    const d=glyph.model.geometry.userData;
                                    v5Checks.push({text,version:d.caption3DVersion,iou:d.outlineIoU,worker:!!d.geometryWorker,regions:d.bevelDiagnostics.filter(r=>r.sweepBevel).length,quads:d.bevelDiagnostics.reduce((sum,r)=>sum+(r.quads||0),0),localSections:d.bevelDiagnostics.reduce((sum,r)=>sum+(r.localSections||0),0),axisFallback:d.bevelDiagnostics.filter(r=>r.axisFallback).length,gridPatches:d.bevelDiagnostics.reduce((sum,r)=>sum+(r.gridPatches||0),0),gridFallback:d.bevelDiagnostics.filter(r=>r.gridFallback).length});
                                }finally{glyph.dispose();}
                            }
                            const significant=report.filter(r=>r.area>=total*.05);
                            return {version,holes,small,large,depth,sameGeometry,report,curtainReport,glyphChecks,v3Checks,v5Checks,coverage,significantMin:Math.min(...significant.map(r=>r.width)),japaneseBevel:Math.max(...report.map(r=>r.width)),japaneseDepth:Math.max(...report.map(r=>r.depth)),japaneseHasBevel:jp.model.geometry.groups.some(r=>r.materialIndex===2)};
                        }finally{jp.dispose();}
                    }finally{loaded.dispose();renderer.dispose();}
                }""")
                self.assertEqual(result["version"],2,result)
                self.assertGreater(result["holes"],0,result)
                self.assertGreater(result["small"],12,result)
                self.assertLess(result["small"],20,result)
                self.assertGreater(result["large"],95,result)
                self.assertLess(result["large"],105,result)
                self.assertEqual(result["depth"],100,result)
                self.assertTrue(result["sameGeometry"],result)
                self.assertTrue(result["japaneseHasBevel"],result)
                self.assertGreater(result["japaneseBevel"],.25,result)
                self.assertGreaterEqual(result["coverage"],.85,result)
                self.assertGreater(result["significantMin"],.25,result)
                self.assertTrue(any(glyph["worker"] for glyph in result["v3Checks"]),result["v3Checks"])
                for glyph in result["v3Checks"]:
                    self.assertGreaterEqual(glyph["iou"],.92,glyph)
                    self.assertTrue(glyph["used"],glyph)
                    self.assertTrue(all(r.get('triangles',0)<=4000 for r in glyph['diagnostics'] if r.get('centerlineBevel')),glyph)
                for glyph in result["v5Checks"]:
                    self.assertEqual(glyph["version"],5,glyph)
                    self.assertGreaterEqual(glyph["iou"],.92,glyph)
                self.assertGreater(result["v5Checks"][0]["quads"]+result["v5Checks"][0]["localSections"],0,result["v5Checks"])
                self.assertTrue(result["v5Checks"][0]["worker"],result["v5Checks"])
                for glyph in result["glyphChecks"]:
                    self.assertGreaterEqual(glyph["bevel"],.92,glyph)
                    self.assertGreaterEqual(glyph["flat"],.92,glyph)
                self.assertGreater(sum(r["edgeCoverage"]*r["perimeter"] for r in result["curtainReport"])/sum(r["perimeter"] for r in result["curtainReport"]),.5,result)
                self.assertAlmostEqual(result["japaneseDepth"],7.84)
            finally:chromium.close()

    def test_v2_timeline_rotation_depth_and_camera(self):
        try:
            from playwright.sync_api import sync_playwright
        except ImportError:
            if os.environ.get("TOKIE_REQUIRE_BROWSER_TEST")=="1":self.fail("Playwright is required for V2 timeline rendering")
            self.skipTest("optional V2 timeline test")
        prefix="http://tokie.test/TokieEditor/"
        def route_static(route):
            if not route.request.url.startswith(prefix):route.abort();return
            path=browser.local_static(unquote(route.request.url[len(prefix):].split("?",1)[0]))
            if path is None:route.abort();return
            route.fulfill(path=str(path),headers={"Cache-Control":"no-store"})
        with sync_playwright() as pw:
            bundled=Path(pw.chromium.executable_path)
            executable=shutil.which("chromium") if not bundled.is_file() else None
            try:chromium=pw.chromium.launch(headless=True,executable_path=executable,args=["--enable-unsafe-swiftshader"])
            except Exception as error:
                if os.environ.get("TOKIE_REQUIRE_BROWSER_TEST")=="1":raise
                self.skipTest(f"optional V2 timeline test: {error}")
            try:
                page=chromium.new_page(viewport={"width":640,"height":480},service_workers="block")
                page.context.route("**/*",route_static)
                page.goto(prefix+"?caption3dv2=1&caption3dv3=0&caption3dsolid=1",wait_until="load")
                page.wait_for_function("typeof TokieCaption3DV2 !== 'undefined' && typeof TokieModelPreview !== 'undefined'")
                result=page.evaluate("""async () => {
                    await document.fonts.ready;
                    const p=TokieMaterials.preset('gold'),spec={text:'O',size:64,lineHeight:1,stroke:0,font:'700 64px sans-serif',anchor:[50,50]};
                    const host=document.createElement('div');host.style.cssText='position:relative;width:320px;height:180px';document.body.append(host);
                    const errors=[],renderer=TokieModelPreview.timelineRenderer({host,onChange:()=>{},onError:(id,error)=>errors.push(String(error))});
                    const make=(depth,rotation,scale=1,rig=TokieCamera.defaultItem(),pbr=p)=>{
                        const geometry={extrusionDepth:depth,bevelEnabled:true,bevelSize:3,bevelThickness:2,bevelSegments:4};
                        return {id:1,kind:'caption3d',caption:spec,captionKey:JSON.stringify(spec),geometry,geometryKey:JSON.stringify(geometry),captionTime:0,pose:TokieCamera.legacyPoseToWorld({x:0,y:0,z:0,rx:0,ry:rotation,rz:0,scale}),rig,opacity:1,lights:[],exposure:[],pbr,hasTimelineLights:false,shadowCaster:false,shadowScope:[],order:1};
                    };
                    async function measure(row){
                        renderer.draw([row],320,180);await renderer.settle();
                        const ids=renderer.draw([row],320,180),canvas=[...host.querySelectorAll('canvas')].find(node=>!node.classList.contains('tokieModelPlane')&&!node.hidden);
                        if(!ids.has(1)||!canvas)return {width:0,height:0};
                        const gl=canvas.getContext('webgl2'),data=new Uint8Array(320*180*4);gl.readPixels(0,0,320,180,gl.RGBA,gl.UNSIGNED_BYTE,data);
                        let l=320,r=-1,b=180,t=-1;
                        for(let y=0;y<180;y++)for(let x=0;x<320;x++)if(data[(y*320+x)*4+3]>127){l=Math.min(l,x);r=Math.max(r,x);b=Math.min(b,y);t=Math.max(t,y);}
                        return {width:Math.max(0,r-l+1),height:Math.max(0,t-b+1)};
                    }
                    try{
                        const front=await measure(make(16,0)),side16=await measure(make(16,90)),side100=await measure(make(100,90)),side45=await measure(make(100,45)),half=await measure(make(100,90,.5));
                        const cameraSide=await measure(make(100,0,1,{...TokieCamera.defaultItem(),x:2000,z:0,rotationY:90}));
                        const silver=await measure(make(100,90,1,TokieCamera.defaultItem(),TokieMaterials.preset('silver')));
                        const cachedCanvas=host.querySelector('.tokieModelPlane');
                        renderer.draw([],320,180);
                        const hidden=cachedCanvas.hidden&&cachedCanvas.width===1&&cachedCanvas.height===1&&host.contains(cachedCanvas);
                        const activeReport=renderer.captionBevelReport(1)===null;
                        const resumed=renderer.draw([make(100,90,1,TokieCamera.defaultItem(),TokieMaterials.preset('silver'))],320,180).has(1);
                        const reused=host.querySelector('.tokieModelPlane')===cachedCanvas;
                        const resumedSize=await measure(make(100,90,1,TokieCamera.defaultItem(),TokieMaterials.preset('silver')));
                        const large=make(100,90);
                        renderer.draw([large],1920,1080,{motion:true});
                        const output=()=>[...host.querySelectorAll('canvas')].find(node=>!node.hidden&&!node.classList.contains('tokieModelPlane'));
                        const moving=[output()?.width,output()?.height];
                        renderer.draw([large],1920,1080);
                        const paused=[output()?.width,output()?.height];
                        renderer.clear();
                        const cleared=!host.contains(cachedCanvas);
                        return {front,side16,side100,side45,half,cameraSide,silver,errors,hidden,activeReport,resumed,reused,resumedSize,cleared,moving,paused};
                    }finally{renderer.clear();host.remove();}
                }""")
                self.assertFalse(result["errors"],result)
                self.assertGreater(result["front"]["width"],30,result)
                self.assertGreater(result["front"]["height"],30,result)
                for key,target in [("side16",16),("side100",100),("half",50),("cameraSide",100),("silver",100)]:
                    self.assertLessEqual(abs(result[key]["width"]-target),3,result)
                self.assertGreater(result["side45"]["width"],70,result)
                self.assertEqual(result["side100"],result["silver"],result)
                for key in ["hidden","activeReport","resumed","reused","cleared"]:
                    self.assertTrue(result[key],result)
                self.assertEqual(result["silver"],result["resumedSize"],result)
                self.assertEqual(result["moving"],[960,540],result)
                # Existing timelinePose limits the normal WebGL surface to 1280px.
                self.assertEqual(result["paused"],[1280,720],result)
            finally:chromium.close()

    def test_v2_pbr_changes_color_without_changing_mesh(self):
        try:
            from playwright.sync_api import sync_playwright
        except ImportError:
            if os.environ.get("TOKIE_REQUIRE_BROWSER_TEST")=="1":self.fail("Playwright is required for V2 PBR")
            self.skipTest("optional V2 PBR test")
        prefix="http://tokie.test/TokieEditor/"
        def route_static(route):
            if not route.request.url.startswith(prefix):route.abort();return
            path=browser.local_static(unquote(route.request.url[len(prefix):].split("?",1)[0]))
            if path is None:route.abort();return
            route.fulfill(path=str(path),headers={"Cache-Control":"no-store"})
        with sync_playwright() as pw:
            bundled=Path(pw.chromium.executable_path)
            executable=shutil.which("chromium") if not bundled.is_file() else None
            try:chromium=pw.chromium.launch(headless=True,executable_path=executable,args=["--enable-unsafe-swiftshader"])
            except Exception as error:
                if os.environ.get("TOKIE_REQUIRE_BROWSER_TEST")=="1":raise
                self.skipTest(f"optional V2 PBR test: {error}")
            try:
                page=chromium.new_page(viewport={"width":640,"height":480},service_workers="block")
                errors=[];page.on("pageerror",lambda e:errors.append(str(e)))
                page.on("console",lambda m:errors.append(m.text) if m.type=="error" and ("Shader Error" in m.text or "THREE.WebGLProgram" in m.text) else None)
                page.context.route("**/*",route_static)
                page.goto(prefix+"?caption3dv5=1",wait_until="load")
                page.wait_for_function("typeof TokieCaption3DV2 !== 'undefined' && typeof TokieModelPreview !== 'undefined'")
                result=page.evaluate("""async () => {
                    await document.fonts.ready;
                    const T=await import('three'),p=TokieMaterials.preset('gold');
                    const spec={text:'O',size:64,lineHeight:1,stroke:0,font:'700 64px sans-serif',anchor:[50,50]};
                    const opts={extrusionDepth:32,bevelEnabled:true,bevelSize:3,bevelThickness:2,bevelSegments:4};
                    const loaded=await TokieModelPreview.loadCaption3D(spec,opts,p),geometry=loaded.model.geometry;
                    const scene=new T.Scene();scene.add(loaded.model);loaded.model.rotation.y=.45;
                    const camera=new T.OrthographicCamera(-128,128,90,-90,.1,1000);camera.position.z=300;camera.updateMatrixWorld();
                    const renderer=new T.WebGLRenderer({alpha:true,antialias:false,preserveDrawingBuffer:true});renderer.setSize(256,180,false);renderer.setClearColor(0,0);
                    function read(){
                        renderer.render(scene,camera);
                        const gl=renderer.getContext(),pixels=new Uint8Array(256*180*4);
                        gl.readPixels(0,0,256,180,gl.RGBA,gl.UNSIGNED_BYTE,pixels);
                        let count=0,r=0,g=0,b=0;
                        for(let i=0;i<pixels.length;i+=4)if(pixels[i+3]>127){count++;r+=pixels[i];g+=pixels[i+1];b+=pixels[i+2];}
                        return {count,r:r/Math.max(1,count),g:g/Math.max(1,count),b:b/Math.max(1,count)};
                    }
                    try{
                        const gold=read();
                        const lights=new T.Group();scene.add(lights);loaded.model.rotation.y=0;
                        loaded.setTimelineLighting(true);
                        const row={x:20,y:0,z:100,range:400,color:'#ffffff',gain:1,falloff:2,direction:[0,0,0],shape:[0,0,0]};
                        TokieRendererLighting.addPlanePBRLights(T,lights,[row],null,256,true);
                        const near=read(),decay=lights.children[0].decay;
                        TokieRendererLighting.clearLights(lights);
                        TokieRendererLighting.addPlanePBRLights(T,lights,[{...row,z:-100}],null,256,true);
                        const behind=read();TokieRendererLighting.clearLights(lights);scene.remove(lights);loaded.setTimelineLighting(false);loaded.model.rotation.y=.45;
                        loaded.updatePBR(TokieMaterials.preset('silver'));const silver=read();
                        loaded.updatePBR(TokieMaterials.preset('glass3d'));const glass=read();
                        const transmission=loaded.model.material[0].transmission;
                        loaded.updatePBR(TokieMaterials.preset('neon'));const neon=read();
                        return {version:geometry.userData.caption3DVersion,selected:TokieModelPreview.caption3DVersion(),sweep:geometry.userData.bevelDiagnostics.some(r=>r.sweepBevel),gold,silver,glass,neon,near,behind,decay,transmission,sameGeometry:loaded.model.geometry===geometry,depth:geometry.boundingBox.max.z-geometry.boundingBox.min.z};
                    }finally{loaded.dispose();renderer.dispose();}
                }""")
                self.assertFalse(errors,errors)
                self.assertEqual(result["version"],5,result)
                self.assertEqual(result["selected"],"v5",result)
                self.assertTrue(result["sweep"],result)
                self.assertTrue(result["sameGeometry"],result)
                self.assertEqual(result["depth"],32,result)
                self.assertGreater(result["gold"]["count"],500,result)
                self.assertEqual(result["decay"],2,result)
                self.assertGreater(sum(abs(result["near"][k]-result["behind"][k]) for k in ("r","g","b")),3,result)
                self.assertEqual(result["gold"]["count"],result["silver"]["count"],result)
                self.assertGreater(result["gold"]["r"],result["gold"]["b"]+10,result)
                self.assertGreater(result["silver"]["b"],result["gold"]["b"]+5,result)
                self.assertAlmostEqual(result["transmission"],.94)
                self.assertGreater(result["neon"]["count"],500,result)
            finally:chromium.close()

    def test_v2_decorations_leave_solid_mesh_unchanged(self):
        try:
            from playwright.sync_api import sync_playwright
        except ImportError:
            if os.environ.get("TOKIE_REQUIRE_BROWSER_TEST")=="1":self.fail("Playwright is required for V2 decorations")
            self.skipTest("optional V2 decorations test")
        prefix="http://tokie.test/TokieEditor/"
        def route_static(route):
            if not route.request.url.startswith(prefix):route.abort();return
            path=browser.local_static(unquote(route.request.url[len(prefix):].split("?",1)[0]))
            if path is None:route.abort();return
            route.fulfill(path=str(path),headers={"Cache-Control":"no-store"})
        with sync_playwright() as pw:
            bundled=Path(pw.chromium.executable_path)
            executable=shutil.which("chromium") if not bundled.is_file() else None
            try:chromium=pw.chromium.launch(headless=True,executable_path=executable,args=["--enable-unsafe-swiftshader"])
            except Exception as error:
                if os.environ.get("TOKIE_REQUIRE_BROWSER_TEST")=="1":raise
                self.skipTest(f"optional V2 decorations test: {error}")
            try:
                page=chromium.new_page(viewport={"width":640,"height":480},service_workers="block")
                errors=[];page.on("pageerror",lambda e:errors.append(str(e)));page.on("console",lambda m:errors.append(m.text) if m.type=="error" and ("Shader Error" in m.text or "THREE.WebGLProgram" in m.text) else None)
                page.context.route("**/*",route_static)
                page.goto(prefix+"?caption3dv2=1&caption3dv3=0",wait_until="load")
                page.wait_for_function("typeof TokieCaption3DV2 !== 'undefined' && typeof TokieModelPreview !== 'undefined'")
                result=page.evaluate("""async () => {
                    await document.fonts.ready;
                    const T=await import('three'),p=TokieMaterials.preset('gold'),spec={text:'上 O',size:64,lineHeight:1,stroke:0,font:'700 64px sans-serif',anchor:[20,75]},opts={extrusionDepth:32,bevelEnabled:true,bevelSize:3,bevelThickness:2,bevelSegments:4};
                    const loaded=await TokieModelPreview.loadCaption3D(spec,opts,p),g=loaded.model.geometry,positions=g.attributes.position.array.slice(),m=loaded.model.material[0];
                    const decorated={...p,textureStyle:'gradient',gradientStart:'#ff2244',gradientEnd:'#22aaff',outline1Width:10,outline1Color:'#000000',outline2Width:4,outline2Color:'#ffffff',outerGlowStrength:70,innerGlowStrength:30,innerShadowStrength:20,shadowStrength:50,highlightStrength:80,highlightSpeed:120};
                    const scene=new T.Scene();scene.add(loaded.model);const camera=new T.OrthographicCamera(-160,160,120,-120,.1,1000);camera.position.z=300;camera.updateMatrixWorld();
                    const renderer=new T.WebGLRenderer({alpha:true,antialias:false,preserveDrawingBuffer:true});renderer.setSize(320,240,false);renderer.setClearColor(0,0);
                    const lit=()=>{renderer.render(scene,camera);const gl=renderer.getContext(),a=new Uint8Array(320*240*4);gl.readPixels(0,0,320,240,gl.RGBA,gl.UNSIGNED_BYTE,a);let n=0;for(let i=3;i<a.length;i+=4)if(a[i]>30)n++;return n;};
                    try{
                        const plain=lit();loaded.updatePBR(decorated);const plane=loaded.model.getObjectByName('Caption3DV2Decorations'),map=m.map,version=map.version;
                        const painted=lit();loaded.updateTime(.8);const animated=map.version>version;
                        const opaque=map.image.getContext('2d').getImageData(0,0,map.image.width,map.image.height).data.every((v,i)=>i%4!==3||v===255);
                        const same=loaded.model.geometry===g&&positions.every((v,i)=>v===g.attributes.position.array[i]),mapped=!!m.normalMap&&!!m.roughnessMap,visible=plane.visible;
                        loaded.updatePBR(p);const restored=!m.map&&!m.normalMap&&!m.roughnessMap&&!plane.visible;
                        loaded.updateGeometry({...opts,extrusionDepth:100});const depth=loaded.model.geometry.boundingBox.max.z-loaded.model.geometry.boundingBox.min.z;
                        return {plain,painted,animated,opaque,same,mapped,visible,restored,depth,overlayZ:plane.position.z};
                    }finally{loaded.dispose();renderer.dispose();}
                }""")
                self.assertFalse(errors,errors)
                for key in ["animated","opaque","same","mapped","visible","restored"]:self.assertTrue(result[key],result)
                self.assertGreater(result["plain"],100,result)
                self.assertGreater(result["painted"],result["plain"],result)
                self.assertEqual(result["depth"],100,result)
                self.assertAlmostEqual(result["overlayZ"],-50.05)
            finally:chromium.close()

    def test_v2_offline_export_preserves_side_view_and_project(self):
        try:
            from playwright.sync_api import sync_playwright
        except ImportError:
            if os.environ.get("TOKIE_REQUIRE_BROWSER_TEST")=="1":self.fail("Playwright is required for V2 offline rendering")
            self.skipTest("optional V2 offline test")
        prefix="http://127.0.0.1:8765/"
        def route_static(route):
            if not route.request.url.startswith(prefix):route.abort();return
            path=browser.local_static(unquote(route.request.url[len(prefix):].split("?",1)[0]))
            if path is None:route.abort();return
            route.fulfill(path=str(path),headers={"Cache-Control":"no-store"})
        with sync_playwright() as pw:
            bundled=Path(pw.chromium.executable_path)
            executable=shutil.which("chromium") if not bundled.is_file() else None
            try:chromium=pw.chromium.launch(headless=True,executable_path=executable,args=["--enable-unsafe-swiftshader"])
            except Exception as error:
                if os.environ.get("TOKIE_REQUIRE_BROWSER_TEST")=="1":raise
                self.skipTest(f"optional V2 offline test: {error}")
            try:
                page=chromium.new_page(viewport={"width":320,"height":180},service_workers="block")
                errors=[];page.on("pageerror",lambda e:errors.append(str(e)))
                page.context.route("**/*",route_static)
                page.goto(browser.render_url("v2"),wait_until="load")
                page.wait_for_function("typeof TokieOfflineFrames !== 'undefined'")
                result=page.evaluate("""async () => {
                    await document.fonts.ready;
                    const doc={schema:'tokie-project/1',name:'V2 export',fps:24,width:320,height:180,layerCount:4,position:0,initialProjection:'orthographic',assets:[],items:[{id:1,kind:'text',text:'上 O',name:'V2',asset:null,start:0,length:1,offset:0,fadeIn:0,fadeOut:0,layer:0,props:{x:0,y:0,fontSize:64,rotationY:90},animation:{},effects:{},material:{...TokieMaterials.preset('gold'),extrusionDepth:100}}]};
                    const saved=JSON.stringify(doc);await TokieOfflineFrames.init(doc,320,180);await TokieOfflineFrames.frameAt(.5);
                    const canvas=[...document.querySelectorAll('#cameraStage canvas')].find(node=>!node.classList.contains('tokieModelPlane')&&!node.hidden);
                    if(!canvas)return {ready:false,width:0};
                    const gl=canvas.getContext('webgl2'),data=new Uint8Array(canvas.width*canvas.height*4);gl.readPixels(0,0,canvas.width,canvas.height,gl.RGBA,gl.UNSIGNED_BYTE,data);
                    let l=canvas.width,r=-1;
                    for(let y=0;y<canvas.height;y++)for(let x=0;x<canvas.width;x++)if(data[(y*canvas.width+x)*4+3]>127){l=Math.min(l,x);r=Math.max(r,x);}
                    return {ready:true,width:r-l+1,unchanged:JSON.stringify(doc)===saved,mesh:!!document.querySelector('[data-caption3d-state="v2-mesh"]')};
                }""")
                self.assertTrue(result["ready"] and result["mesh"],result)
                self.assertTrue(result["unchanged"],result)
                self.assertLessEqual(abs(result["width"]-100),3,result)
                self.assertFalse(errors,errors)
            finally:chromium.close()

    def test_offline_export_frame_uses_3d_caption_renderer(self):
        try:
            from playwright.sync_api import sync_playwright
        except ImportError:
            if os.environ.get("TOKIE_REQUIRE_BROWSER_TEST")=="1":self.fail("Playwright is required for offline 3D caption rendering")
            self.skipTest("optional Playwright offline caption integration test")

        prefixes=("http://127.0.0.1:8765/",)
        def route_static(route):
            prefix=next((value for value in prefixes if route.request.url.startswith(value)),None)
            if not prefix:route.abort();return
            path=browser.local_static(unquote(route.request.url[len(prefix):].split("?",1)[0]))
            if path is None:route.abort();return
            route.fulfill(path=str(path),headers={"Cache-Control":"no-store"})

        with sync_playwright() as pw:
            bundled=Path(pw.chromium.executable_path)
            executable=shutil.which("chromium") if not bundled.is_file() else None
            try:chromium=pw.chromium.launch(headless=True,executable_path=executable,args=["--enable-unsafe-swiftshader"])
            except Exception as error:
                if os.environ.get("TOKIE_REQUIRE_BROWSER_TEST")=="1":raise
                self.skipTest(f"optional offline 3D caption integration test: {error}")
            try:
                page=chromium.new_page(viewport={"width":320,"height":180},service_workers="block")
                errors=[];page.on("pageerror",lambda error:errors.append(str(error)));page.context.route("**/*",route_static)
                page.goto("http://127.0.0.1:8765/?offlineRender=1",wait_until="load")
                page.wait_for_function("typeof TokieOfflineFrames !== 'undefined'")
                result=page.evaluate("""async () => {
                    await document.fonts.ready;
                    const doc={schema:'tokie-project/1',name:'3D caption export',fps:24,width:320,height:180,layerCount:4,position:0,initialProjection:'orthographic',assets:[],items:[{id:1,kind:'text',text:'日',name:'日',asset:null,start:0,length:1,offset:0,fadeIn:0,fadeOut:0,layer:0,props:{y:0},animation:{},effects:{},material:{...TokieMaterials.preset('crystal'),outline1Width:4,outerGlowStrength:25,highlightStrength:35}}]};
                    await TokieOfflineFrames.init(doc,320,180);
                    await TokieOfflineFrames.frameAt(.5);
                    const canvas=[...document.querySelectorAll('#cameraStage canvas')].find(node=>!node.classList.contains('tokieModelPlane')),gl=canvas?.getContext('webgl2'),pixels=new Uint8Array(320*180*4);
                    if(gl)gl.readPixels(0,0,320,180,gl.RGBA,gl.UNSIGNED_BYTE,pixels);
                    let lit=0;for(let i=3;i<pixels.length;i+=4)if(pixels[i]>0&&pixels[i-1]>8)lit++;
                    return {ready:!!canvas,lit};
                }""")
                self.assertTrue(result["ready"],result)
                self.assertGreater(result["lit"],50,result)
                self.assertFalse(errors,errors)
            finally:chromium.close()


if __name__=="__main__":unittest.main()
