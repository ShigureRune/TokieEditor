"""Optional real Chromium depth-prepass pixel regression."""
import os
import shutil
import unittest
from pathlib import Path
from urllib.parse import unquote
import sys

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "scripts"))
import render_browser as browser


class SharedOpaqueDepthTests(unittest.TestCase):
    def test_independent_color_passes_keep_occlusion_and_cutout(self):
        try:
            from playwright.sync_api import sync_playwright
        except ImportError:
            if os.environ.get("TOKIE_REQUIRE_BROWSER_TEST") == "1":
                self.fail("Playwright required")
            self.skipTest("optional Chromium pixel test")
        prefix = "http://tokie.test/TokieEditor/"
        def route_static(route):
            if not route.request.url.startswith(prefix):
                route.abort()
                return
            path = browser.local_static(unquote(route.request.url[len(prefix):].split("?", 1)[0]))
            if path is None:
                route.abort()
            else:
                route.fulfill(path=str(path), headers={"Cache-Control": "no-store"})
        with sync_playwright() as pw:
            executable = None if Path(pw.chromium.executable_path).is_file() else shutil.which("chromium")
            try:
                chromium = pw.chromium.launch(headless=True, executable_path=executable, args=["--enable-unsafe-swiftshader"])
            except Exception as error:
                if os.environ.get("TOKIE_REQUIRE_BROWSER_TEST") == "1":
                    raise
                self.skipTest(str(error))
            try:
                page = chromium.new_page(service_workers="block")
                page.context.route("**/*", route_static)
                page.goto(prefix, wait_until="load")
                result = page.evaluate("""async () => {
                    const T=await import('three');
                    const surface=TokieRendererCore.create(T,()=>{});
                    const camera=new T.OrthographicCamera(-1,1,1,-1,.1,10);
                    camera.position.z=3;camera.updateMatrixWorld(true);
                    const scene=new T.Scene(),depth=new T.Scene();
                    const geometry=new T.PlaneGeometry(2,2);
                    const backMaterial=new T.MeshBasicMaterial({color:0xff0000});
                    const back=new T.Mesh(geometry,backMaterial);scene.add(back);
                    const tex=new T.DataTexture(new Uint8Array([255,255,255,255,255,255,255,0]),2,1,T.RGBAFormat);
                    tex.needsUpdate=true;tex.magFilter=T.NearestFilter;tex.minFilter=T.NearestFilter;
                    const frontMaterial=new T.MeshBasicMaterial({color:0x00ff00,map:tex,alphaTest:.5});
                    const front=new T.Mesh(geometry,frontMaterial);front.position.z=1;depth.add(front);
                    const canvas=document.createElement('canvas');canvas.width=canvas.height=64;
                    const ctx=canvas.getContext('2d');
                    const pixel=(x,y)=>Array.from(ctx.getImageData(x,y,1,1).data);
                    const capture=()=>{ctx.clearRect(0,0,64,64);ctx.drawImage(surface.canvas,0,0);};
                    try{
                        const ok=surface.renderWithOpaqueDepth(scene,depth,camera,64,64);
                        capture();const blocked=pixel(16,32),hole=pixel(48,32),restored=frontMaterial.colorWrite;
                        surface.render(scene,camera,64,64);capture();const next=pixel(16,32);
                        // The alpha receiver must respect opaque holes behind
                        // the front plane, and blend when moved in front.
                        backMaterial.transparent=true;backMaterial.opacity=.5;backMaterial.depthWrite=false;
                        backMaterial.needsUpdate=true;
                        surface.renderWithOpaqueDepth(scene,depth,camera,64,64);capture();
                        const softBlocked=pixel(16,32),softHole=pixel(48,32);
                        back.position.z=2;
                        surface.renderWithOpaqueDepth(scene,depth,camera,64,64);capture();
                        const softFront=pixel(16,32);
                        // Intersecting alpha planes stay separate color passes; both
                        // must still test against the original opaque cutout.
                        const other=new T.Mesh(geometry,backMaterial);
                        back.position.z=0;back.rotation.y=.3;other.rotation.y=-.3;
                        const planRows=[
                            {id:1,order:1,opacity:1,opaque:true,depthSafe:true,camera:{projection:"orthographic"},sharedLightKey:"a"},
                            ...[2,3].map(id=>({id,order:id,opacity:1,opaque:false,depthBlend:true,depthReceiverSafe:true,camera:{projection:"orthographic"},sharedLightKey:"b",depthRange:[2.5,3.5]}))
                        ];
                        const passes=TokieModelPreview.sharedModelPasses(planRows);
                        const plan=TokieModelPreview.depthPrepassOccluders(passes);
                        const samples=[];
                        for(const [i,mesh] of [back,other].entries()){
                            scene.clear();scene.add(mesh);
                            const occluders=plan.get(passes[i+1])||[];
                            surface.renderWithOpaqueDepth(scene,occluders.length?depth:new T.Scene(),camera,64,64);
                            capture();samples.push({blocked:pixel(16,32),hole:pixel(48,32),ids:occluders.map(r=>r.id)});
                        }
                        // Exact bounded two-plane color ordering. Red tilts
                        // toward the camera on the left, blue is flat.
                        const blueMaterial=new T.MeshBasicMaterial({color:0x0000ff,transparent:true,opacity:.5,depthWrite:false,side:T.DoubleSide});
                        const blue=new T.Mesh(geometry,blueMaterial);
                        scene.clear();scene.add(back,blue);back.rotation.y=.6;back.position.z=0;
                        const noDepth=new T.Scene();
                        try{
                            const pairOK=surface.renderWithOpaqueDepth(scene,noDepth,camera,64,64,{first:back,second:blue,plane:[0,0,1,0]});
                            capture();const left=pixel(16,32),right=pixel(48,32);
                            const pairRestored=back.visible&&blue.visible&&!backMaterial.clippingPlanes;
                            surface.render(scene,camera,64,64);capture();const normal=pixel(16,32);
                            // Real scene integration with separate native lights:
                            // white Lambert planes lit only red or blue.
                            const materials=[0xff0000,0x0000ff,0x00ff00,0xffffff].map(()=>new T.MeshLambertMaterial({color:0xffffff,transparent:true,opacity:.5,depthWrite:false,side:T.DoubleSide}));
                            const rig={projection:"orthographic",left:-1,right:1,top:1,bottom:-1,near:.1,far:10,zoom:1,position:[0,0,3],rotation:[0,0,0]};
                            const makeRow=(id,color,material,rotation)=>{
                                const model=new T.Mesh(geometry,material);model.rotation.y=rotation;
                                const pivot=new T.Group(),extraLights=new T.Group();
                                pivot.add(model);extraLights.add(new T.AmbientLight(color,1));
                                return {id,order:id,opacity:1,depthBlend:true,depthReceiverSafe:true,sharedLightKey:String(color),camera:rig,v:{width:64,height:64},hasTimelineLights:true,lights:[],node:{pivot,extraLights,loaded:{model,T}}};
                            };
                            const rows=[makeRow(1,0xff0000,materials[0],.6),makeRow(2,0x0000ff,materials[1],0)];
                            try{
                                const renderer=TokieRendererScene.create(T);
                                const scopedOK=renderer.render(surface,rows,[],1,0,1,null,[],[0,0,1,0]);
                                capture();const scopedLeft=pixel(16,32),scopedRight=pixel(48,32);
                                const scopeRestored=rows.every(r=>r.node.extraLights.visible&&r.node.loaded.model.visible&&!r.node.loaded.model.material.clippingPlanes);
                                renderer.render(surface,[rows[1]],[],1);capture();const soloBlue=pixel(16,32);
                                renderer.render(surface,rows,[],1,0,1,null,[],[0,0,1,0]);capture();const repeat=pixel(16,32);
                                const green=makeRow(3,0x00ff00,materials[2],-.6),white=makeRow(4,0xffffff,materials[3],0);
                                white.node.loaded.model.position.z=-.8;
                                const groupRows=[...rows,green,white];
                                for(const row of groupRows){
                                    const mesh=row.node.loaded.model;mesh.updateWorldMatrix(true,false);
                                    row.alphaPlane={corners:[[-1,-1],[1,-1],[1,1],[-1,1]].map(([x,y])=>mesh.localToWorld(new T.Vector3(x,y,0)).toArray()),toward:[0,0,1]};
                                    row.depthRange=[1,5];
                                }
                                const groupSamples=[];
                                for(const count of [3,4]){
                                    const subset=groupRows.slice(0,count),passes=TokieModelPreview.sharedModelPasses(subset);
                                    const plan=TokieModelPreview.planAlphaPairs(passes,new Map());
                                    const group=plan.passes[0],spec=plan.pairs.get(group);
                                    const groupOK=!!spec?.draws&&renderer.render(surface,group,[],1,0,1,null,[],spec);
                                    capture();
                                    groupSamples.push({count,groupOK,draws:spec?.draws?.length||0,left:pixel(16,32),right:pixel(48,32),
                                        restored:subset.every(r=>r.node.extraLights.visible&&r.node.loaded.model.visible&&!r.node.loaded.model.material.clippingPlanes)});
                                }
                                // Use the production PBR plane shader and texture alpha,
                                // not a stand-in shader or a material-opacity override.
                                const alphaTex=new T.DataTexture(new Uint8Array([255,255,255,128]),1,1);
                                alphaTex.needsUpdate=true;
                                const base=new T.MeshBasicMaterial({map:alphaTex,transparent:true,depthWrite:false,side:T.DoubleSide});
                                const physical=TokieRendererLighting.planePBR(T,base);
                                const settings={color:"#ff0000",roughness:70,metallic:0,reflectivity:0,emissionColor:"#000000",emission:0,receiveLight:false};
                                TokieRendererLighting.updatePlanePBR(physical,settings,[],false);
                                const legacy=new T.MeshBasicMaterial({map:alphaTex,color:0x0000ff,transparent:true,depthWrite:false,side:T.DoubleSide,toneMapped:false});
                                try{
                                    const red=makeRow(1,0xff0000,physical,.6),blue=makeRow(2,0x0000ff,legacy,0);
                                    for(const row of [red,blue]){
                                        row.node.extraLights.clear();row.hasTimelineLights=false;
                                        const mesh=row.node.loaded.model;mesh.updateWorldMatrix(true,false);
                                        row.alphaPlane={corners:[[-1,-1],[1,-1],[1,1],[-1,1]].map(([x,y])=>mesh.localToWorld(new T.Vector3(x,y,0)).toArray()),toward:[0,0,1]};
                                        row.depthRange=[1,5];
                                    }
                                    red.pbr=true;red.receiveLight=false;red.pbrAlphaSafe=TokieModelPreview.pbrAlphaPlaneSafe(red.node.loaded.model,T);
                                    const raw=TokieModelPreview.sharedModelPasses([red,blue]),plan=TokieModelPreview.planAlphaPairs(raw,new Map()),pass=plan.passes[0],spec=plan.pairs.get(pass);
                                    const pbrOK=!!spec&&renderer.render(surface,pass,[],1,0,1,null,[],spec);
                                    capture();const pbrLeft=pixel(16,32),pbrRight=pixel(48,32);
                                    renderer.render(surface,[red],[],1);capture();const pbrSolo=pixel(16,32);
                                    renderer.render(surface,pass,[],1,0,1,null,[],spec);capture();const pbrRepeat=pixel(16,32);
                                    const opacitySamples=[];
                                    for(const opacity of [50,0,100]){
                                        TokieRendererLighting.updatePlanePBR(physical,{...settings,opacity},[],false);
                                        red.pbrAlphaSafe=TokieModelPreview.pbrAlphaPlaneSafe(red.node.loaded.model,T);
                                        const raw=TokieModelPreview.sharedModelPasses([red,blue]),plan=TokieModelPreview.planAlphaPairs(raw,new Map()),pass=plan.passes[0],spec=plan.pairs.get(pass);
                                        const success=!!spec&&renderer.render(surface,pass,[],1,0,1,null,[],spec);
                                        capture();const combined=pixel(16,32);
                                        renderer.render(surface,[red],[],1);capture();const solo=pixel(16,32);
                                        opacitySamples.push({opacity,success,combined,solo,depthWrite:physical.depthWrite});
                                    }
                                    const binaryTex=new T.DataTexture(new Uint8Array([255,255,255,255,255,255,255,0]),2,1);
                                    binaryTex.needsUpdate=true;
                                    const binaryBase=new T.MeshBasicMaterial({map:binaryTex,alphaTest:.5,depthWrite:true,side:T.DoubleSide});
                                    const binary=TokieRendererLighting.planePBR(T,binaryBase);
                                    try{
                                        const cut=makeRow(1,0xff0000,binary,0);cut.pbr=true;cut.node.extraLights.clear();cut.hasTimelineLights=false;
                                        const cutoutSamples=[];
                                        for(const opacity of [25,100]){
                                            TokieRendererLighting.updatePlanePBR(binary,{...settings,opacity},[],false);
                                            renderer.render(surface,[cut],[],1);capture();
                                            cutoutSamples.push({opacity,left:pixel(16,32),right:pixel(48,32),depthWrite:binary.depthWrite,transparent:binary.transparent});
                                        }
                                        // Native Three refraction needs opaque COLOR, not just depth.
                                        const backdropMaterial=new T.MeshPhysicalMaterial({color:0x000000,emissive:0x00ff00,emissiveIntensity:1,roughness:1,toneMapped:false});
                                        const glassMaterial=new T.MeshPhysicalMaterial({color:0xffffff,transmission:1,ior:1.01,thickness:0,roughness:0,metalness:0,toneMapped:false});
                                        const glassGeometry=new T.PlaneGeometry(1.2,1.2);
                                        try{
                                            const backdrop=makeRow(1,0xffffff,backdropMaterial,0),glassRow=makeRow(2,0xffffff,glassMaterial,0);
                                            glassRow.node.loaded.model.geometry=glassGeometry;
                                            glassRow.node.loaded.model.position.z=.5;
                                            for(const row of [backdrop,glassRow]){
                                                row.pbr=true;row.sharedLightKey="native";row.hasTimelineLights=false;row.disableStudio=true;row.node.extraLights.clear();
                                                row.depthBlend=false;row.depthReceiverSafe=false;
                                                row.camera={projection:"perspective",fov:45,aspect:1,near:.1,far:10,zoom:1,position:[0,0,3],rotation:[0,0,0]};
                                            }
                                            backdrop.opaque=true;backdrop.depthSafe=TokieModelPreview.depthOccluderSafe(backdrop.node.loaded.model,T);
                                            glassRow.opaque=false;glassRow.transmissive=true;
                                            glassRow.nativeRefractionSafe=TokieModelPreview.nativeRefractionSafe(glassRow.node.loaded.model,T);
                                            const refractivePasses=TokieModelPreview.sharedModelPasses([backdrop,glassRow]);
                                            const refractiveOK=refractivePasses.length===1&&renderer.render(surface,refractivePasses[0],[],1);
                                            capture();const refractedGreen=pixel(32,32);
                                            backdropMaterial.emissive.setHex(0xff0000);
                                            renderer.render(surface,refractivePasses[0],[],1);capture();const refractedRed=pixel(32,32);
                                            renderer.render(surface,[glassRow],[],1);capture();const isolatedGlass=pixel(32,32);
                                            const opaqueTex=new T.DataTexture(new Uint8Array([255,255,255,255]),1,1);opaqueTex.needsUpdate=true;
                                            const imageBase=new T.MeshBasicMaterial({map:opaqueTex,side:T.DoubleSide});
                                            const imageGlass=TokieRendererLighting.planePBR(T,imageBase);
                                            try{
                                                const opts={...settings,color:"#ffffff",roughness:4,transmission:100,ior:1.01,thickness:0,opacity:100};
                                                TokieRendererLighting.updatePlanePBR(imageGlass,opts,[],false,true);
                                                const imageRow=makeRow(2,0xffffff,imageGlass,0);
                                                imageRow.node.loaded.model.geometry=glassGeometry;imageRow.node.loaded.model.position.z=.5;
                                                imageRow.node.loaded.alphaMode="opaque";imageRow.kind="image";
                                                Object.assign(imageRow,{pbr:true,sharedLightKey:"native",hasTimelineLights:false,disableStudio:true,depthBlend:false,depthReceiverSafe:false,camera:glassRow.camera,opaque:false,transmissive:true,nativePlaneRefraction:true});
                                                imageRow.node.extraLights.clear();
                                                imageRow.nativeRefractionSafe=TokieModelPreview.nativeRefractionSafe(imageRow.node.loaded.model,T);
                                                backdropMaterial.emissive.setHex(0x00ff00);
                                                const imagePass=TokieModelPreview.retainNativePlanePasses(TokieModelPreview.sharedModelPasses([backdrop,imageRow]));
                                                const imageOK=imagePass.length===1&&imagePass[0].length===2&&renderer.render(surface,imagePass[0],[],1);
                                                capture();const imageGreen=pixel(32,32);
                                                backdropMaterial.emissive.setHex(0x0000ff);
                                                renderer.render(surface,imagePass[0],[],1);capture();const imageBlue=pixel(32,32);
                                                const fallback=TokieModelPreview.retainNativePlanePasses(TokieModelPreview.sharedModelPasses([imageRow])).length===0;
                                                TokieRendererLighting.updatePlanePBR(imageGlass,opts,[],false,false);
                                                const imageReset=imageGlass.transmission===0&&imageGlass.userData.tokieNeutralBase.value===1;
                                                return {ok,blocked,hole,restored,next,softBlocked,softHole,softFront,samples,pairOK,left,right,pairRestored,normal,scopedOK,scopedLeft,scopedRight,scopeRestored,soloBlue,repeat,groupSamples,pbrOK,pbrLeft,pbrRight,pbrSolo,pbrRepeat,pbrSafe:red.pbrAlphaSafe,opacitySamples,cutoutSamples,refractiveOK,refractedGreen,refractedRed,isolatedGlass,imageOK,imageGreen,imageBlue,fallback,imageReset};
                                            }finally{imageGlass.dispose();imageBase.dispose();opaqueTex.dispose();}
                                        }finally{backdropMaterial.dispose();glassMaterial.dispose();glassGeometry.dispose();}
                                    }finally{binary.dispose();binaryBase.dispose();binaryTex.dispose();}
                                }finally{physical.dispose();legacy.dispose();base.dispose();alphaTex.dispose();}
                            }finally{materials.forEach(m=>m.dispose());}
                        }finally{blueMaterial.dispose();}
                    }finally{
                        surface.dispose();geometry.dispose();backMaterial.dispose();frontMaterial.dispose();tex.dispose();
                    }
                }""")
                self.assertTrue(result["ok"], result)
                self.assertEqual(result["blocked"], [0, 0, 0, 0], result)
                self.assertEqual(result["hole"], [255, 0, 0, 255], result)
                self.assertTrue(result["restored"], result)
                self.assertEqual(result["next"], [255, 0, 0, 255], result)
                self.assertEqual(result["softBlocked"], [0, 0, 0, 0], result)
                for name in ("softHole", "softFront"):
                    self.assertGreaterEqual(result[name][0], 250, result)
                    self.assertEqual(result[name][1:3], [0, 0], result)
                    self.assertTrue(126 <= result[name][3] <= 129, result)
                for sample in result["samples"]:
                    self.assertEqual(sample["ids"], [1], result)
                    self.assertEqual(sample["blocked"], [0, 0, 0, 0], result)
                    self.assertGreaterEqual(sample["hole"][0], 250, result)
                    self.assertTrue(126 <= sample["hole"][3] <= 129, result)
                self.assertTrue(result["pairOK"], result)
                self.assertTrue(result["pairRestored"], result)
                self.assertGreater(result["left"][0], result["left"][2], result)
                self.assertGreater(result["right"][2], result["right"][0], result)
                for name in ("left", "right"):
                    self.assertTrue(189 <= result[name][3] <= 193, result)
                    self.assertEqual(result[name][1], 0, result)
                self.assertTrue(189 <= result["normal"][3] <= 193, result)
                self.assertTrue(result["scopedOK"], result)
                self.assertTrue(result["scopeRestored"], result)
                self.assertGreater(result["scopedLeft"][0], result["scopedLeft"][2], result)
                self.assertGreater(result["scopedRight"][2], result["scopedRight"][0], result)
                for name in ("scopedLeft", "scopedRight"):
                    self.assertEqual(result[name][1], 0, result)
                    self.assertTrue(189 <= result[name][3] <= 193, result)
                self.assertEqual(result["soloBlue"][:2], [0, 0], result)
                self.assertGreater(result["soloBlue"][2], 0, result)
                self.assertEqual(result["repeat"], result["scopedLeft"], result)
                for sample in result["groupSamples"]:
                    self.assertTrue(sample["groupOK"], result)
                    self.assertTrue(sample["restored"], result)
                    self.assertLessEqual(sample["draws"], 2 ** sample["count"] - 1, result)
                    left, right = sample["left"], sample["right"]
                    self.assertGreater(left[0], left[2], result)
                    self.assertGreater(left[2], left[1], result)
                    self.assertGreater(right[1], right[2], result)
                    self.assertGreater(right[2], right[0], result)
                    expected_alpha = 255 * (1 - .5 ** sample["count"])
                    self.assertLessEqual(abs(left[3] - expected_alpha), 3, result)
                    self.assertLessEqual(abs(right[3] - expected_alpha), 3, result)
                self.assertTrue(result["pbrSafe"], result)
                self.assertTrue(result["pbrOK"], result)
                self.assertGreater(result["pbrLeft"][0], result["pbrLeft"][2], result)
                self.assertGreater(result["pbrRight"][2], result["pbrRight"][0], result)
                self.assertLessEqual(abs(result["pbrLeft"][3] - 192), 3, result)
                self.assertLessEqual(abs(result["pbrRight"][3] - 192), 3, result)
                self.assertGreaterEqual(result["pbrSolo"][0], 250, result)
                self.assertEqual(result["pbrSolo"][1:3], [0, 0], result)
                self.assertLessEqual(abs(result["pbrSolo"][3] - 128), 2, result)
                self.assertEqual(result["pbrRepeat"], result["pbrLeft"], result)
                for sample in result["opacitySamples"]:
                    self.assertTrue(sample["success"], result)
                    self.assertFalse(sample["depthWrite"], result)
                    alpha = 128 * sample["opacity"] / 100
                    self.assertLessEqual(abs(sample["solo"][3] - alpha), 2, result)
                    self.assertLessEqual(abs(sample["combined"][3] - (128 + alpha * (1 - 128 / 255))), 3, result)
                for sample in result["cutoutSamples"]:
                    self.assertLessEqual(abs(sample["left"][3] - 255 * sample["opacity"] / 100), 2, result)
                    self.assertEqual(sample["right"], [0, 0, 0, 0], result)
                    self.assertEqual(sample["depthWrite"], sample["opacity"] == 100, result)
                    self.assertEqual(sample["transparent"], sample["opacity"] < 100, result)
                self.assertTrue(result["refractiveOK"], result)
                self.assertGreater(result["refractedGreen"][1], result["refractedGreen"][0] + 30, result)
                self.assertGreater(result["refractedRed"][0], result["refractedRed"][1] + 30, result)
                self.assertGreater(result["refractedGreen"][3], result["isolatedGlass"][3] + 30, result)
                self.assertGreater(result["isolatedGlass"][0], result["refractedGreen"][0] + 30, result)
                self.assertTrue(result["imageOK"], result)
                self.assertTrue(result["fallback"], result)
                self.assertTrue(result["imageReset"], result)
                self.assertGreater(result["imageGreen"][1], result["imageGreen"][2] + 30, result)
                self.assertGreater(result["imageBlue"][2], result["imageBlue"][1] + 30, result)
            finally:
                chromium.close()
