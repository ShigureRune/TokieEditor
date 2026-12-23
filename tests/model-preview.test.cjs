const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path");
const {validate}=require("../engine/tokie-model-preview.js");
function glb(json){
 const raw=Buffer.from(JSON.stringify(json)),n=Math.ceil(raw.length/4)*4,b=Buffer.alloc(20+n,32);
 b.writeUInt32LE(0x46546c67,0);b.writeUInt32LE(2,4);b.writeUInt32LE(b.length,8);b.writeUInt32LE(n,12);b.writeUInt32LE(0x4e4f534a,16);raw.copy(b,20);
 return b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength);
}
test("GLB 2.0 validates embedded resources and rejects external resources",()=>{
 assert.equal(validate(glb({asset:{version:"2.0"},buffers:[{byteLength:4}]})).asset.version,"2.0");
 assert.throws(()=>validate(glb({asset:{version:"2.0"},images:[{uri:"https://example.com/test.png"}]})),/外部/);
 assert.throws(()=>validate(glb({asset:{version:"2.0"},extensionsRequired:["KHR_draco_mesh_compression"]})),/圧縮/);
 assert.throws(()=>validate(glb({asset:{version:"1.0"}})),/2.0/);
 const bad=glb({asset:{version:"2.0"}});new DataView(bad).setUint32(8,1,true);assert.throws(()=>validate(bad),/ヘッダー/);
 assert.throws(()=>validate(new ArrayBuffer(10)),/32MiB/);
});
test("GLB preview is connected to both menus and inserts through normal media import",()=>{
 const html=fs.readFileSync(path.join(__dirname,"../index.html"),"utf8");
 for(const id of ["modelPreviewOpen","modelPreviewDialog","modelPreviewFile","modelPreviewCapture"])assert.ok(html.includes('id="'+id+'"'));
 assert.ok(html.includes('["modelPreviewOpen","GLBモデルプレビュー"]'));
 assert.ok(html.includes('TokieModelPreview.setup('));
 assert.ok(html.includes('await addFiles([file],layer,position)'));
 const map=JSON.parse(html.match(/<script type="importmap">([^<]+)<\/script>/)[1]);
 assert.equal(map.imports.three,"./engine/vendor/three-r170/build/three.module.min.js?rev=0.34.8");
 assert.ok(fs.existsSync(path.resolve(__dirname,"..",map.imports.three.split("?")[0])));
});

test("shared GLB fit centers native Y-up geometry without distorting aspect ratio",()=>{
 const {modelFit}=require("../engine/tokie-model-preview.js");
 const min=[-2,10,-3],max=[6,14,1],fit=modelFit(min,max,256);
 assert.deepEqual(fit.center,[2,12,-1]);
 assert.deepEqual(fit.dimensions,[8,4,4]);assert.equal(fit.scale,32);
 assert.deepEqual(fit.offset,[-64,-384,32]);
 const mapped=v=>v.map((n,i)=>n*fit.scale+fit.offset[i]);
 assert.deepEqual(mapped(min),[-128,-64,-64]);assert.deepEqual(mapped(max),[128,64,64]);
 assert.equal(modelFit(min,max).scale,.25);
 for(const args of [[[0,0,0],[0,0,0]],[[1,0,0],[0,1,1]],[[NaN,0,0],[1,1,1]],[[0,0,0],[1,1,1],0]])assert.throws(()=>modelFit(...args));
});
test("2D caption textures supersample within a bounded project-size budget",()=>{
 const {captionRasterScale}=require("../engine/tokie-model-preview.js");
 assert.equal(captionRasterScale(640,80),3);
 assert.ok(Math.abs(captionRasterScale(2000,400)-Math.sqrt(4_194_304/800_000))<1e-12);
 assert.equal(captionRasterScale(4096,1024),1);
 assert.equal(captionRasterScale(4096,20),2); // GPU texture side cap.
 assert.equal(captionRasterScale(0,80),1);
 const scale=captionRasterScale(4094,1023),width=Math.floor(4094*scale),height=Math.floor(1023*scale);
 assert.ok(width*height<=4_194_304);assert.ok(Math.max(width,height)<=8192);
});
test("shared loader rejects invalid GLB before importing WebGL dependencies",async()=>{
 const {loadModel}=require("../engine/tokie-model-preview.js");
 await assert.rejects(loadModel({name:"bad.glb",size:20,arrayBuffer:async()=>new ArrayBuffer(20)}),/ヘッダー/);
 await assert.rejects(loadModel({name:"bad.png",size:20,arrayBuffer:async()=>new ArrayBuffer(20)}),/glb/);
});

test("GLB media registration retains original data and supports guarded timeline insertion",async()=>{
 const {inspectAsset}=require("../engine/tokie-model-preview.js");
 await assert.rejects(inspectAsset({name:"bad.glb",size:20,arrayBuffer:async()=>new ArrayBuffer(20)}),/ヘッダー/);
 const html=fs.readFileSync(path.join(__dirname,"../index.html"),"utf8");
 assert.ok(html.includes('pickMedia("video/*,image/*,audio/*,.psd,.glb")'));
 assert.ok(html.includes('kind:"model",path:file.name,duration:5,modelMeta,file,url:URL.createObjectURL(file)'));
 assert.ok(html.includes("await TokieModelPreview.inspectAsset(file)"));
 assert.ok(html.includes('!a?.url||(a.kind==="model"&&(!initialOrthographic||!!presetEdit))'));
 assert.ok(html.includes('if(a?.kind==="model"&&(!initialOrthographic||presetEdit))'));
 assert.ok(html.includes('TokieModelPreview.verifyAsset(matches[0],a.modelMeta)'));
 assert.ok(html.includes('TokieModelPreview.assetMeta(a.modelMeta)'));
 assert.ok(html.includes('const mobileSolid=c=>c.kind==="model"||mobileCaption3D(c)'));
 assert.ok(html.includes('if(webMode()){await startFrameExport();return;}'));
 const exportUI=html.slice(html.indexOf("function setupRenderExport(){"),html.indexOf("function setupCharacterProfiles"));
 assert.doesNotMatch(exportUI,/startWeb|TokieWebExport\.(open|record)|captureStream/);
 const mobile=require("../engine/tokie-mobile-export.js");
 assert.equal(mobile.unsupportedReason({kind:"model"},{},true,true,true),null);
 assert.ok(html.includes("used+file.size>128*1024*1024"));
 assert.ok(html.includes('value="model">3Dモデル'));
});

test("model metadata validates identity and exact bounding dimensions",async()=>{
 const {assetMeta,verifyAsset}=require("../engine/tokie-model-preview.js");
 const meta={min:[-1,0,-2],max:[1,3,2],dimensions:[2,3,4],size:128,hash:"a".repeat(64)};
 assert.deepEqual(assetMeta(meta),meta);
 assert.notEqual(assetMeta(meta).min,meta.min);
 assert.throws(()=>assetMeta({...meta,dimensions:[2,3,5]}));
 assert.throws(()=>assetMeta({...meta,size:33*1024*1024}));
 assert.throws(()=>assetMeta({...meta,hash:"bad"}));
 await assert.rejects(verifyAsset({size:20},meta),/一致/);
 assert.ok(fs.readFileSync(path.join(__dirname,"../scripts/render_project.py"),"utf8").includes("GLB rendering is not implemented"));
 assert.ok(fs.readFileSync(path.join(__dirname,"../scripts/render_jobs.py"),"utf8").includes("GLB requires Chromium browser renderer"));
 assert.doesNotMatch(fs.readFileSync(path.join(__dirname,"../scripts/render_browser.py"),"utf8"),/GLB rendering is not implemented/);
});

test("timeline model poses use world axes and fixed pixel-unit orthographic camera",()=>{
 const {timelinePose}=require("../engine/tokie-model-preview.js");
 const c=require("../engine/tokie-camera.js");
 const pose=c.legacyPoseToWorld({x:30,y:-50,z:100,rx:-90,ry:45,rz:-180,scale:1.5});
 const v=timelinePose(pose,1920,1080);
 assert.deepEqual(v.position,[30,50,100]);
 assert.deepEqual(v.rotation,[Math.PI/2,Math.PI/4,Math.PI]);
 assert.equal(v.scale,1.5);
 assert.deepEqual(v.camera,{left:-960,right:960,top:540,bottom:-540,near:1,far:10000,z:2000,projection:"orthographic",position:[0,0,2000],rotation:[0,0,0],zoom:1,fov:45,aspect:1920/1080});
 assert.equal(v.extent,256);assert.equal(v.width,1280);assert.equal(v.height,720);
 assert.throws(()=>timelinePose({...pose,scale:0},1920,1080));
 const html=fs.readFileSync(path.join(__dirname,"../index.html"),"utf8").replace(/\r\n/g,"\n");
 // Execute the preview dispatch with and without a depth map. The mixed
 // particle set is frame-local and must be the same object passed to drawModels.
 const dispatch=html.match(/const mixedParticleIds=new Set\(\);\n  const planeIds=drawModels\([^\n]+;lastRenderedPlaneIds=planeIds;/)?.[0];
 assert.ok(dispatch);
 const active=[{id:1}],pending=[{id:2}],calls=[];
 const draw=new Function("active","depthOrder","pendingParticleBloom","drawModels", "let lastRenderedPlaneIds;"+dispatch+"return {lastRenderedPlaneIds,mixedParticleIds};");
 for(const depthOrder of [new Map([[1,1],[2,2]]),null]){
  const rendered=new Set([1]),out=draw(active,depthOrder,pending,(...args)=>{calls.push(args);args[7].add(2);return rendered;});
  const args=calls.at(-1);
  assert.equal(args[0],active);
  if(depthOrder)assert.equal(args[1],depthOrder);else assert.deepEqual([...args[1]],[]);
  assert.deepEqual(args.slice(2,6),[null,null,null,null]);
  assert.equal(args[6],pending);assert.equal(args[7],out.mixedParticleIds);
  assert.equal(out.lastRenderedPlaneIds,rendered);assert.deepEqual([...out.mixedParticleIds],[2]);
 }
 assert.notEqual(calls[0][7],calls[1][7]);
 assert.ok(html.includes("modelTimeline?.clear();modelTimeline=null;"));
 assert.ok(html.includes("TokieCamera.legacyPoseToWorld({x:g.x,y:g.y"));
});

test("model camera selects the same layer and time scope and inverse Euler order as planar camera",()=>{
 const {timelinePose}=require("../engine/tokie-model-preview.js"),c=require("../engine/tokie-camera.js");
 const pose={x:50,y:20,z:100,rx:0,ry:0,rz:0,scale:1};
 const rig={...c.defaultItem(),projection:"perspective",x:10,y:-30,z:400,rotationX:20,rotationY:-35,rotationZ:15,zoom:150,fov:60};
 const item={id:3,kind:"camera",layer:2,start:1,length:2,props:{visible:true},cameraItem:rig};
 const get=(layer,time,hidden=false)=>c.itemFor([item],layer,time,()=>hidden)?.cameraItem||c.defaultItem();
 const v=timelinePose(pose,1920,1080,get(1,1));
 assert.equal(v.camera.projection,"perspective");assert.equal(v.camera.zoom,1.5);assert.equal(v.camera.fov,60);
 assert.deepEqual(v.camera.position,[10,-30,400]);
 const [a,b,d]=v.camera.rotation.map(n=>-n);
 let [x,y,z]=v.position.map((n,i)=>n-v.camera.position[i]);
 [x,y]=[x*Math.cos(d)-y*Math.sin(d),x*Math.sin(d)+y*Math.cos(d)];
 [x,z]=[x*Math.cos(b)+z*Math.sin(b),-x*Math.sin(b)+z*Math.cos(b)];
 [y,z]=[y*Math.cos(a)-z*Math.sin(a),y*Math.sin(a)+z*Math.cos(a)];
 const expected=c.worldItemViewPoint(pose,rig);
 assert.ok(Math.abs(x-expected.x)<1e-8&&Math.abs(y-expected.y)<1e-8&&Math.abs(-z-expected.distance)<1e-8);
 for(const [layer,time,hidden] of [[2,1,false],[3,1,false],[1,.9,false],[1,3,false],[1,1,true]]){
  const fixed=timelinePose(pose,1920,1080,get(layer,time,hidden)).camera;
  assert.equal(fixed.projection,"orthographic");assert.deepEqual(fixed.position,[0,0,2000]);assert.equal(fixed.zoom,1);
 }
 assert.throws(()=>timelinePose(pose,1920,1080,{...rig,fov:0}));
 const html=fs.readFileSync(path.join(__dirname,"../index.html"),"utf8");
 assert.ok(html.includes("pose,rig,opacity:"));
});

test("model lights preserve the no-light baseline and share planar scope and attenuation",()=>{
 const r=require("../engine/tokie-light-render.js"),l=require("../engine/tokie-lights.js");
 const point={x:0,y:0,z:0},make=(type,props={},layer=2,time=0)=>({item:l.create(type,props),layer,time});
 const row=make("point",{x:0,y:-50,z:0,range:100,falloff:1,targetMode:"items",color:"#ff8000"});
 const hit=r.modelLights([row],7,point,1);
 assert.equal(hit.length,1);assert.deepEqual(hit[0].direction,[0,1,0]);
 assert.equal(hit[0].type,"point");assert.deepEqual(hit[0].position,[0,50,0]);
 assert.equal(hit[0].range,100);assert.equal(hit[0].decay,1);assert.equal(hit[0].sourceGain,r.strength(100));
 const rgb=r.objectLight([row],7,point,1);
 assert.ok(hit[0].color.every((n,i)=>Math.abs(n*hit[0].gain-rgb[i])<1e-12));
 assert.deepEqual(r.modelLights([],7,point,1),[]);
 assert.deepEqual(r.modelLights([row],7,point,2),[]);
 assert.deepEqual(r.modelLights([row],7,point,3),[]);
 assert.deepEqual(r.modelLights([row],7,{x:200,y:0,z:0},1),[]);
  assert.equal(r.affectsRow(row,7,1),true); // Scope persists when the model moves out of range.
 assert.deepEqual(r.modelLights([make("ambient",{enabled:false})],7,point,1),[]);
 assert.deepEqual(r.modelLights([make("ambient",{intensity:0})],7,point,1),[]);
 const selected=make("ambient",{targetMode:"selected",targetIds:"8"});
 assert.deepEqual(r.modelLights([selected],7,point,1),[]);
 assert.equal(r.modelLights([selected],8,point,1)[0].direction,null);
 const directional=r.modelLights([make("directional")],7,point,1)[0];
 assert.ok(Math.abs(directional.direction[0])<1e-12&&directional.direction[1]===1&&Math.abs(directional.direction[2])<1e-12);
 const spot=r.modelLights([make("spot",{x:0,y:-10,z:0,range:80,angle:36,softness:30})],7,point,1)[0];
 assert.equal(spot.type,"spot");assert.equal(spot.cone,Math.PI/10);assert.equal(spot.penumbra,.3);
 assert.deepEqual(spot.position,[0,10,0]);assert.deepEqual(spot.aim,[0,-1,0]);
 const html=fs.readFileSync(path.join(__dirname,"../index.html"),"utf8");
 assert.ok(html.includes("TokieLightRender.modelLights(objectLightRows,c.id"));
 const renderer=fs.readFileSync(path.join(__dirname,"../engine/tokie-model-preview.js"),"utf8");
 assert.ok(renderer.includes("TokieRendererLighting.clearLights(n.extraLights)"));
 const scene=fs.readFileSync(path.join(__dirname,"../engine/renderer/scene.js"),"utf8");
 assert.ok(scene.includes("new THREE.HemisphereLight(0xffffff, 0xaaaaaa, 2)"));
});

test("shared model passes keep camera, lighting, DOM ordering and transparency boundaries",()=>{
 const {sharedModelPasses,hasTransmission,shareableModel}=require("../engine/tokie-model-preview.js");
 const camera={projection:"orthographic",position:[0,0,2000]},base={camera,lights:[],opacity:1,opaque:true};
 const row=(id,order,other={})=>({...base,id,order,...other});
 const ids=rows=>sharedModelPasses(rows).map(p=>p.map(r=>r.id));
 assert.deepEqual(ids([row(2,2),row(1,1),row(3,3)]),[[1,2,3]]);
 assert.deepEqual(ids([row(1,1),row(2,3)]),[[1],[2]]);
 assert.deepEqual(ids([row(1,1),row(2,2,{camera:{...camera,projection:"perspective"}}),row(3,3)]),[[1],[2],[3]]);
 assert.deepEqual(ids([row(1,1),row(2,2,{lights:[{gain:.5}]}),row(3,3)]),[[1],[2],[3]]);
  assert.deepEqual(ids([row(1,1,{hasTimelineLights:true}),row(2,2)]),[[1],[2]]);
  const backdrop=row(1,1,{kind:"image"}),glass=row(2,2,{kind:"model",opaque:false,transmissive:true});
  assert.deepEqual(ids([backdrop,glass]),[[1,2]]);
  assert.deepEqual(ids([backdrop,row(2,3,{kind:"model",opaque:false,transmissive:true})]),[[1],[2]]);
  assert.equal(hasTransmission({traverse:fn=>fn({isMesh:true,material:{transmission:.95}})}),true);
  assert.equal(hasTransmission({traverse:fn=>fn({isMesh:true,material:{transmission:0}})}),false);
 assert.deepEqual(ids([row(1,1),row(2,2,{opacity:.5}),row(3,3)]),[[1],[2],[3]]);
 assert.deepEqual(ids([row(1,1),row(2,2,{opaque:false}),row(3,3),row(4,4)]),[[1],[2],[3,4]]);
 const T={NormalBlending:1},material={transparent:false,opacity:1,transmission:0,depthTest:true,depthWrite:true,blending:1};
 const model=(...objects)=>({traverse:fn=>objects.forEach(fn)});
 assert.equal(shareableModel(model({isMesh:true,material}),T),true);
 for(const change of [{transparent:true},{opacity:.5},{transmission:1},{depthTest:false},{depthWrite:false},{blending:2}])assert.equal(shareableModel(model({isMesh:true,material:{...material,...change}}),T),false);
 assert.equal(shareableModel(model({isMesh:true,material},{isLight:true}),T),false);
});

test("static image plane eligibility and contain fit preserve native aspect ratio",()=>{
 const {staticImageFormat,imagePlaneSize}=require("../engine/tokie-model-preview.js");
 const bytes=(...chunks)=>Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),...chunks]);
 const chunk=(type,body=Buffer.alloc(0))=>{const header=Buffer.alloc(8);header.writeUInt32BE(body.length);header.write(type,4);return Buffer.concat([header,body,Buffer.alloc(4)]);};
 assert.equal(staticImageFormat(bytes(chunk("IHDR",Buffer.alloc(13)),chunk("IEND"))),"png");
 assert.equal(staticImageFormat(bytes(chunk("acTL",Buffer.alloc(8)),chunk("IEND"))),null);
 assert.equal(staticImageFormat(bytes(chunk("IHDR",Buffer.alloc(13)))),null);
 assert.equal(staticImageFormat(Uint8Array.of(255,216,255)),"jpeg");
 assert.equal(staticImageFormat(Buffer.from("GIF89a")),null);
 assert.deepEqual(imagePlaneSize(1920,1080,1920,1080),[1920,1080]);
 assert.deepEqual(imagePlaneSize(100,200,1920,1080),[540,1080]);
 assert.deepEqual(imagePlaneSize(200,100,1000,1000),[1000,500]);
 assert.throws(()=>imagePlaneSize(0,100,1920,1080));
 const html=fs.readFileSync(path.join(__dirname,"../index.html"),"utf8");
 assert.ok(html.includes('planeIds.has(visual.id)?"hidden":""'));
 assert.ok(html.includes('!objectLightTargets.has(c.id)'));
 const renderer=fs.readFileSync(path.join(__dirname,"../engine/tokie-model-preview.js"),"utf8");
 assert.ok(renderer.includes('imageAlphaMode(ctx.getImageData(0,0,w,h).data)'));
 assert.ok(renderer.includes('r.node.serial,r.key'));
 assert.ok(renderer.includes('return rendered;'));
});

test("image alpha modes keep cutout holes depth-safe and soft alpha in separate passes",()=>{
 const {imageAlphaMode,imageAlphaSettings,shareableModel,sharedModelPasses}=require("../engine/tokie-model-preview.js");
 const pixels=(...alpha)=>Uint8Array.from(alpha.flatMap(a=>[180,120,40,a]));
 assert.equal(imageAlphaMode(pixels(255,255)),"opaque");
 assert.equal(imageAlphaMode(pixels(0,255,0)),"cutout");
 assert.equal(imageAlphaMode(pixels(0,0)),"cutout");
 assert.equal(imageAlphaMode(pixels(255,128,0)),"blend");
 assert.equal(imageAlphaMode(pixels(1)),"blend");
 assert.equal(imageAlphaMode(pixels(254)),"blend");
 assert.throws(()=>imageAlphaMode(new Uint8Array(3)));
 assert.throws(()=>imageAlphaSettings("invalid"));
 const opaque=imageAlphaSettings("opaque"),cutout=imageAlphaSettings("cutout"),blend=imageAlphaSettings("blend");
 assert.deepEqual(opaque,{transparent:false,alphaTest:0,depthWrite:true});
 assert.deepEqual(cutout,{transparent:false,alphaTest:.5,depthWrite:true});
 assert.deepEqual(blend,{transparent:true,alphaTest:0,depthWrite:false});
 const T={NormalBlending:1},mesh=settings=>({traverse:fn=>fn({isMesh:true,material:{opacity:1,depthTest:true,blending:1,...settings}})});
 const camera={projection:"orthographic",position:[0,0,2000]};
 const row=(id,settings)=>({id,order:id,camera,opacity:1,opaque:shareableModel(mesh(settings),T),lights:[]});
 const ids=rows=>sharedModelPasses(rows).map(p=>p.map(r=>r.id));
 assert.deepEqual(ids([row(1,opaque),row(2,cutout),row(3,opaque)]),[[1,2,3]]);
 assert.deepEqual(ids([row(1,opaque),row(2,blend),row(3,opaque)]),[[1],[2],[3]]);
 assert.deepEqual(ids([row(1,opaque),{...row(2,cutout),opacity:.5},row(3,opaque)]),[[1],[2],[3]]);
});

test("video planes retain the last decoded texture while interactive seeking",()=>{
 const {videoFrameReady,videoPlaneState}=require("../engine/tokie-model-preview.js");
 const url="blob:local-video",video={tagName:"VIDEO",currentSrc:url,readyState:2,seeking:false,duration:10,currentTime:2,videoWidth:1920,videoHeight:1080};
 assert.equal(videoFrameReady(video,url,2,.035),true);
 assert.equal(videoPlaneState(video,url,2,.035),"ready");
 assert.equal(videoFrameReady(video,url,2.1,.035),false);
 assert.equal(videoFrameReady(video,url,2.1,.22),true);
 assert.equal(videoPlaneState({...video,seeking:true},url,3,.035),"pending");
 assert.equal(videoPlaneState({...video,seeking:true},url,3,.035,true),"unavailable");
 assert.equal(videoPlaneState({...video,readyState:1},url,3,.035),"pending");
 assert.equal(videoFrameReady({...video,currentTime:10},url,11,.035),true);
 for(const changed of [{currentSrc:"blob:old"},{seeking:true},{readyState:1},{duration:NaN},{videoWidth:0},{videoWidth:4096,videoHeight:4096},{currentTime:NaN}])
  assert.equal(videoFrameReady({...video,...changed},url,2,.035),false);
 assert.equal(videoPlaneState({...video,currentSrc:"blob:old"},url,2,.035),"unavailable");
 assert.equal(videoPlaneState({...video,videoWidth:0},url,2,.035),"unavailable");
 assert.equal(videoFrameReady(video,"https://example.test/a.mp4",2,.035),false);
 assert.equal(videoFrameReady(null,url,2,.035),false);
 const html=fs.readFileSync(path.join(__dirname,"../index.html"),"utf8");
 assert.ok(html.includes('activeClip===c&&activeAsset===a?pvideo:extraMediaNodes.get(c.id)?.el'));
 assert.ok(html.includes('pvideo.style.visibility=visual?.kind==="video"&&planeIds.has(visual.id)?"hidden":""'));
 assert.ok(html.includes('if(!playing&&!pvideo.paused)pvideo.pause();finishPlanes();'));
 const renderer=fs.readFileSync(path.join(__dirname,"../engine/tokie-model-preview.js"),"utf8");
 assert.ok(renderer.includes("new T.VideoTexture(video)"));
 assert.ok(renderer.includes("n.loaded.videoTexture&&!row.videoPending)n.loaded.videoTexture.needsUpdate=true"));
 assert.ok(renderer.includes("if(!n.loaded||!n.videoPresented||n.error)continue"));
 assert.ok(renderer.includes('row.kind==="video"?frame:0'));
});

test("caption plane layout preserves center anchor and project-pixel sizing",()=>{
 const {captionPlaneLayout}=require("../engine/tokie-model-preview.js");
 const metrics={width:100,actualBoundingBoxLeft:0,actualBoundingBoxRight:100,actualBoundingBoxAscent:30,actualBoundingBoxDescent:10,fontBoundingBoxAscent:36,fontBoundingBoxDescent:12};
 const layout=captionPlaneLayout(metrics,40,1.2,4);
 assert.deepEqual(layout,{width:108,height:56,x:54,y:40});
 assert.equal(captionPlaneLayout({...metrics,width:5000},40,1,0),null);
 assert.equal(captionPlaneLayout({...metrics,fontBoundingBoxAscent:NaN},40,1,0),null);
 assert.equal(captionPlaneLayout(metrics,0,1,0),null);
 assert.equal(captionPlaneLayout(metrics,40,1,-1),null);
 const html=fs.readFileSync(path.join(__dirname,"../index.html"),"utf8");
 assert.ok(html.includes('kind:"caption",caption:spec,captionKey:JSON.stringify(spec)'));
 assert.ok(html.includes('q.wrap||q.underline||q.strike'));
 assert.ok(html.includes('for(const [id,el] of textNodes)el.style.visibility=planeIds.has(id)?"hidden":""'));
 const renderer=fs.readFileSync(path.join(__dirname,"../engine/tokie-model-preview.js"),"utf8");
 assert.ok(renderer.includes('n.loaded.projectSized?n.loaded.imageSize'));
 assert.ok(renderer.includes('n.captionKey!==row.captionKey'));
});

test("PSD and portrait planes borrow the composed canvas and track content revisions",()=>{
 const {canvasPlaneReady,imagePlaneSize}=require("../engine/tokie-model-preview.js");
 const canvas={tagName:"CANVAS",width:640,height:1280},size=[1000,2000];
 assert.equal(canvasPlaneReady(canvas,size,1),true);
 assert.deepEqual(imagePlaneSize(...size,1920,1080),[540,1080]);
 for(const source of [null,{...canvas,width:0},{...canvas,height:4097},{...canvas,width:4096,height:4096},{...canvas,tagName:"IMG"}])assert.equal(canvasPlaneReady(source,size,1),false);
 for(const rev of [0,-1,NaN,1.5])assert.equal(canvasPlaneReady(canvas,size,rev),false);
 assert.equal(canvasPlaneReady(canvas,[0,100],1),false);
 assert.equal(canvasPlaneReady(canvas,[100],1),false);
 const html=fs.readFileSync(path.join(__dirname,"../index.html"),"utf8");
 assert.ok(html.includes("node.planeRevision=(node.planeRevision||0)+1"));
 assert.ok(html.includes("n.planeRevision=(n.planeRevision||0)+1"));
 assert.ok(html.includes("sourceRevision:node.planeRevision"));
 assert.ok(html.includes('for(const nodes of [psdNodes,portraitNodes])for(const [id,node] of nodes)node.canvas.style.visibility=planeIds.has(id)?"hidden":""'));
 const renderer=fs.readFileSync(path.join(__dirname,"../engine/tokie-model-preview.js"),"utf8");
 assert.ok(renderer.includes("n.sourceRevision!==row.sourceRevision"));
 assert.ok(renderer.includes("row.sourceRevision??0"));
 assert.ok(renderer.includes("n.sourceKey!==row.sourceKey"));
 const loader=renderer.slice(renderer.indexOf("async function loadCanvasPlane"),renderer.indexOf("function timelineRenderer"));
 assert.ok(loader.includes("new T.CanvasTexture(source)"));
 assert.ok(loader.includes('imageAlphaSettings("blend")'));
 assert.ok(!loader.includes("source.width="));
});

test("PBR passes isolate scoped native lights from other materials",()=>{
 const {sharedModelPasses}=require("../engine/tokie-model-preview.js");
 const row=(id,pbr=false)=>({id,order:id,opaque:true,opacity:1,pbr,camera:{projection:"orthographic"},lights:[]});
 assert.deepEqual(sharedModelPasses([row(1),row(2,true),row(3)]).map(p=>p.map(r=>r.id)),[[1],[2],[3]]);
});

test("render-order depth scopes share depth within a track but not across layer-priority tracks",()=>{
 const {sharedModelPasses}=require("../engine/tokie-model-preview.js");
 const row=(id,order,depthScope)=>({id,order,depthScope,opaque:true,opacity:1,camera:{projection:"orthographic"},lights:[]});
 const ids=rows=>sharedModelPasses(rows).map(p=>p.map(r=>r.id));
 assert.deepEqual(ids([row(1,1,"W1:0"),row(2,2,"W1:0")]),[[1,2]]);
 assert.deepEqual(ids([row(1,1,"W1:0"),row(2,2,"W1:1")]),[[1],[2]]);
});

test("shadow receivers are isolated while other geometry remains available as casters",()=>{
 const {sharedModelPasses}=require("../engine/tokie-model-preview.js");
 const row=id=>({id,order:id,opacity:1,opaque:true,camera:{projection:"orthographic"},lights:[]});
 assert.deepEqual(sharedModelPasses([row(1),{...row(2),shadowId:9},row(3)]).map(p=>p.map(r=>r.id)),[[1],[2],[3]]);
 const scene=fs.readFileSync(path.join(__dirname,"../engine/renderer/scene.js"),"utf8");
 for(const marker of ["shadowIds.some(id=>row.shadowScope?.includes(id))","colorWrite:false,depthWrite:false","mesh.material=material","material.dispose()"])assert.ok(scene.includes(marker),marker);
});

test("V6 is the default 3D caption engine; legacy selection is explicit",()=>{
 const {caption3DVersion}=require("../engine/tokie-model-preview.js");
 for(const query of ["","?caption3dv2=1","?offlineRender=1"])assert.equal(caption3DVersion(query),"v6");
 for(const query of ["?caption3dv3=1","?caption3dv5=0"])assert.equal(caption3DVersion(query),"v3");
 assert.equal(caption3DVersion("?caption3dv3=0"),"v2");
 assert.equal(caption3DVersion("?caption3dv5=1"),"v5");
 assert.equal(caption3DVersion("?caption3dv6=0"),"v5");
 assert.equal(caption3DVersion("?caption3dv2=0"),"v1");
});

test("GLB bloom admits authored opaque emission and restores original materials even on failure",()=>{
 const {glbBloomPlan,withGlbEmissionMaterials}=require("../engine/tokie-model-preview.js"),C=require("../engine/tokie-camera.js");
 class Color {constructor(){this.r=this.g=this.b=0;}copy(c){Object.assign(this,c);return this;}multiplyScalar(x){this.r*=x;this.g*=x;this.b*=x;return this;}}
 const disposed=[],T={LessEqualDepth:3,NormalBlending:1,Color,MeshBasicMaterial:class{constructor(p){Object.assign(this,p);}dispose(){disposed.push(this);}}};
 const base={isMeshStandardMaterial:true,emissive:{r:0,g:0,b:0},emissiveIntensity:1,opacity:1,depthTest:true,depthWrite:true,depthFunc:3,colorWrite:true,blending:1};
 const map={dispose(){throw Error("borrowed texture");}},lit={...base,emissive:{r:0,g:.5,b:1},emissiveIntensity:2,emissiveMap:map},dark={...base};
 const mesh={isMesh:true,material:[lit,dark]},model={traverseVisible(fn){fn(mesh);}};
 const rig={...C.defaultItem(),bloomStrength:200,bloomRadius:40,bloomThreshold:20},row={opacity:1};
 assert.deepEqual(glbBloomPlan(model,T,rig,row),{radius:40,gain:2,threshold:.2});
 assert.equal(glbBloomPlan(model,T,C.defaultItem(),row),null);
 assert.equal(glbBloomPlan(model,T,{...rig,bloomThreshold:100},row),null);
 for(const bad of [{opacity:.5},{shadowScope:[1]},{shadowIds:[1]},{postEffects:{}},{distanceFog:{}},{shatter:{}},{glint:"blur(1px)"},{motionTrail:{}},{dofBlur:2},{exposure:[{}]},{lights:[{giStrength:1}]}])
  assert.equal(glbBloomPlan(model,T,rig,{...row,...bad}),null);
 for(const bad of [{transparent:true},{alphaTest:.5},{transmission:1},{depthWrite:false},{isMeshStandardMaterial:false}]){
  mesh.material=[lit,{...dark,...bad}];assert.equal(glbBloomPlan(model,T,rig,row),null);
 }
 mesh.material=[dark];assert.equal(glbBloomPlan(model,T,rig,row),null);
 mesh.material=[lit,dark];const saved=mesh.material;
 assert.equal(withGlbEmissionMaterials(model,T,()=>{assert.equal(mesh.material[0].map,map);assert.equal(mesh.material[0].color.b,2);assert.equal(mesh.material[1].color.b,0);return 42;}),42);
 assert.equal(mesh.material,saved);assert.equal(disposed.length,2);
 assert.throws(()=>withGlbEmissionMaterials(model,T,()=>{throw Error("draw failed");}),/draw failed/);
 assert.equal(mesh.material,saved);assert.equal(disposed.length,4);
});


test("single fixed screen raster can exceed the ordinary 1280px surface without changing camera units",()=>{
 const {timelinePose}=require("../engine/tokie-model-preview.js"),pose={x:0,y:0,z:0,rx:0,ry:90,rz:0,scale:1};
 const base=timelinePose(pose,1920,1080),large=timelinePose(pose,1920,1080,undefined,{width:3840,height:2160});
 assert.equal(base.width,1280);assert.equal(large.width,3840);assert.equal(large.height,2160);assert.deepEqual(large.camera,base.camera);
 assert.throws(()=>timelinePose(pose,1920,1080,undefined,{width:8192,height:4608}));
});


test("cropped screen raster retains the full projection and validates the subrectangle",()=>{
 const {timelinePose}=require("../engine/tokie-model-preview.js"),pose={x:0,y:0,z:0,rx:0,ry:90,rz:0,scale:1};
 const crop={x:1918,y:1078,width:1924,height:1084,fullWidth:7680,fullHeight:4320};
 const base=timelinePose(pose,1920,1080),v=timelinePose(pose,1920,1080,undefined,{width:crop.width,height:crop.height,crop});
 const {rasterCrop,...rest}=v.camera;assert.deepEqual(rest,base.camera);assert.deepEqual(rasterCrop,crop);assert.equal(v.width,1924);assert.equal(v.height,1084);
 assert.throws(()=>timelinePose(pose,1920,1080,undefined,{width:1924,height:1084,crop:{...crop,x:7680}}));
});
