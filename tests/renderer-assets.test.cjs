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
