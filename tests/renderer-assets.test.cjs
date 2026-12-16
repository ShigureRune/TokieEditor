const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path");
const mobile=require("../engine/tokie-mobile-export.js");
const html=fs.readFileSync(path.join(__dirname,"../index.html"),"utf8");
test("GLB, PSD and both portrait types enter fixed rendering",()=>{
 for(const c of [{kind:"model"},{kind:"psd"},{kind:"image",portrait:{mode:"atlas"}},{kind:"psd",portrait:{mode:"psd"}}])
  assert.equal(mobile.unsupportedReason(c,{},c.kind==="model",true,false),null);
 assert.equal(mobile.unsupportedReason({kind:"model"},{},false,true,true),"GLB描画面");
});
test("shared atlas paint preserves body, mouth, eyes and expression order",()=>{
 const code=html.slice(html.indexOf("function paintPortraitPixels("),html.indexOf("function drawPortraits("));
 const paint=new Function(code+";return paintPortraitPixels;")(),calls=[],ctx={clearRect(){},drawImage(...args){calls.push(args.slice(1));}},canvas={width:20,height:30,getContext:()=>ctx},img={naturalWidth:120,naturalHeight:60};
 paint(canvas,img,{mode:"atlas",width:20,height:30},1,{mouth:2,blink:true});
 assert.deepEqual(calls.map(a=>a.slice(0,4)),[[0,30,20,30],[60,30,20,30],[100,30,20,30]]);
});
test("shared PSD painter follows reversed stacking and portrait visibility",()=>{
 const code=html.slice(html.indexOf("function paintPsdPixels("),html.indexOf("function drawPsd("));
 const paint=new Function("psdLayerPose",code+";return paintPsdPixels;")((l,s,t)=>({visible:s?.visible??true,x:t,y:0,angle:0,opacity:1}));
 const calls=[],ctx={setTransform(){},clearRect(){},save(){},restore(){},translate(){},rotate(){},drawImage(c){calls.push(c.id);}},canvas={width:20,height:30,getContext:()=>ctx};
 const layers=["a","b","c"].map(id=>({id,left:0,top:0,alpha:1,canvas:{id,width:20,height:30}}));
 paint(canvas,{meta:{width:20,height:30},layers},{b:{visible:false}},1,{a:false,b:true});
 assert.deepEqual(calls,["c","b"]);
});
test("preview and export use shared asset painters and explicitly validate missing models",()=>{
 assert.equal((html.match(/paintPortraitPixels\(/g)||[]).length,3);
 assert.equal((html.match(/paintPsdPixels\(/g)||[]).length,3);
 assert.ok(html.includes("await TokieModelPreview.verifyAsset(file,a.modelMeta)"));
 assert.ok(html.includes("!lastRenderedPlaneIds.has(c.id)"));
 assert.ok(html.includes("drawModels(active,order,solidTimeline,entries,required,assetPlanes)"));
});

test("PSD and portrait draw rows share the same prepared canvas and optional bloom in preview and export",()=>{
 const start=html.indexOf("  // Both paths borrow their own already composited PSD/portrait buffers."),end=html.indexOf("  const volumeFog=",start);
 assert.ok(start>=0&&end>start);
 const R=require("../engine/tokie-light-render.js"),C=require("../engine/tokie-camera.js"),M=require("../engine/tokie-materials.js");
 const canvas={width:20,height:30},node={canvas,planeSize:[20,30],planeRevision:7};
 const pbr=M.normalize({emission:100}),rig={...C.defaultItem(),bloomStrength:200},emptyRig=C.defaultItem();
 const make=new Function("active","order","exportTimeline","exportAssetPlanes","psdNodes","portraitNodes","rigValue","pbr","TokieLightRender","TokieCamera",`
  const rows=[],clips=[],position=0,list=[],text3D=[],readLayerSettings=()=>({hidden:false}),
   spatialGroupLook=()=>({x:0,y:0,rotation:0,scale:100,opacity:100}),TokieModelPreview={canvasPlaneReady:(source,size,revision)=>!!source&&revision>0},
   planeExposure=()=>[],planePBRSettings=()=>pbr,renderSpatialZ=()=>0,evaluated=()=>0,
   cameraRenderSettings=()=>rigValue,projectDefaultCamera=()=>rigValue,suppressNeutralLight=()=>false,
   shadowParticipation=()=>({shadowCaster:false,shadowScope:[]});
  `+html.slice(start,end)+"return rows;");
 const items=[{id:1,kind:"psd",layer:0},{id:2,kind:"image",portrait:{mode:"atlas"},layer:1},{id:3,kind:"psd",portrait:{mode:"psd"},layer:2}];
 const order=new Map(items.map(c=>[c.id,c.id])),all=new Map(items.map(c=>[c.id,node])),none=new Map();
 for(const fixed of [false,true])for(const camera of [rig,emptyRig]){
  const rows=make(items,order,fixed,fixed?all:none,fixed?none:all,fixed?none:all,camera,pbr,R,C);
  assert.equal(rows.length,3);
  for(const row of rows){assert.equal(row.source,canvas);assert.equal(row.sourceRevision,7);assert.equal(!!row.postEffects,camera===rig);}
 }
 assert.equal(make(items,order,true,none,all,all,rig,pbr,R,C).length,0);
});
