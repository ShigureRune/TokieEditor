const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path"),vm=require("node:vm");
const fx=require("../engine/renderer/effects.js"),filters=require("../engine/visual-filters.js"),mobile=require("../engine/tokie-mobile-export.js");
const root=path.join(__dirname,".."),particles=vm.runInNewContext(fs.readFileSync(path.join(root,"engine/environment-particles.js"),"utf8")+"\nEnvironmentParticles");
test("all registered particle kinds and the chain pass the export type gate",()=>{
 for(const type of new Set([...Object.keys(particles.names),particles.particleChainType]))assert.equal(mobile.unsupportedReason({kind:"particle",particle:{type}},{},false,true,false),null,type);
});
test("particle budget and top-six limit are shared",()=>{
 const clips=Array.from({length:8},(_,id)=>({kind:"particle",id,particle:{type:"snow"}}));
 const p=fx.particlePlan(clips,c=>({...c.particle,count:500}),()=>true,{cost:()=>2,particleChainRenderCount:p=>p.count});
 assert.deepEqual(p.map(v=>v.c.id),[7,6,5,4,3,2]);assert.deepEqual(p.map(v=>v.n),[500,500,200,0,0,0]);
});
test("lower burn mask affects lower layers only and full burn hides the row",()=>{
 const s=[{layer:3,progress:.5,p:{seed:1}}],api={burnEdge:()=>.5};
 assert.equal(fx.lowerMask(s,3,api),null);assert.equal(fx.lowerMask(s,2,api).length,35);
 assert.deepEqual(fx.lowerMask([{...s[0],progress:1}],2,api),[]);assert.equal(fx.clip({},[],100,100),false);
});
test("Canvas filters preserve shared definitions, units and chain order",()=>{
 assert.equal(filters.canvas({blur:10,visualChain:[{type:"blur",value:4}]},.5),"blur(5px) blur(2px)");
 assert.equal(mobile.unsupportedReason({kind:"image",workspaceEffects:{blur:10}},{},false,true,false),null);
 assert.equal(mobile.unsupportedReason({kind:"image",workspaceEffects:{attached:{}}},{},false,true,false),null);
});
test("both rendering paths share particle planning and burn mask",()=>{
 const h=fs.readFileSync(path.join(root,"index.html"),"utf8");assert.equal((h.match(/TokieRenderEffects\.particlePlan\(/g)||[]).length,2);assert.ok(h.includes("function sampleParticles("));assert.ok(h.includes("TokieRenderEffects.lowerMask"));
});
test("burn mask preserves inverse source and removes completed normal burn",()=>{
 const burn={duration:2,seed:5,stagger:72},normal={mode:"auto",inverse:false},inverse={mode:"auto",inverse:true};
 assert.equal(fx.burnMask(burn,normal,0,particles),null);
 assert.equal(fx.burnMask(burn,inverse,2,particles),null);
 assert.deepEqual(fx.burnMask(burn,normal,2,particles),[]);
 assert.equal(fx.burnMask(burn,normal,.5,particles).length,35);
});
test("preview and export reuse attached pass painter and preserve solid filter mapping",()=>{
 const h=fs.readFileSync(path.join(root,"index.html"),"utf8"),m=fs.readFileSync(path.join(root,"engine/tokie-mobile-export.js"),"utf8");
 assert.ok(h.includes("TokieRenderEffects.drawAttached"));
 assert.ok(m.includes("renderEffects.drawAttached"));
 assert.ok(h.includes("surface.effects=c.workspaceEffects"));
 const mask=h.match(/surface\.mask=mobileCaption3D\(c\)\?null:TokieRenderEffects\.lowerMask\(particleFrame\.scopes,c\.layer,EnvironmentParticles\);/)?.[0];
 assert.ok(mask);
 const sample=new Function("surface","c","mobileCaption3D","TokieRenderEffects","particleFrame","EnvironmentParticles",mask+"return surface.mask;");
 const expected=[{x:1}],effects={lowerMask:()=>expected};
 assert.equal(sample({}, {kind:"text"},c=>c.kind==="text",effects,{scopes:[]},{}),null);
 assert.equal(sample({}, {kind:"model"},c=>c.kind==="text",effects,{scopes:[]},{}),expected);
});
test("remaining phase 2 effects pass the supported visual type gate",()=>{
 for(const kind of ["image","video","text","particle"])assert.equal(mobile.unsupportedReason({kind,workspaceEffects:{minecraftGlint:{strength:55}}},{},false,true,false),null);
 assert.equal(mobile.unsupportedReason({kind:"text",workspaceEffects:{burn:{},attached:{},minecraftGlint:{}}},{},true,true,false),null);
 assert.equal(mobile.unsupportedReason({kind:"audio",workspaceEffects:{minecraftGlint:{}}},{},false,false,false),"エフェクト: minecraftGlint");
 assert.equal(mobile.unsupportedReason({kind:"model",workspaceEffects:{minecraftGlint:{}}},{},true,true,true),null);
});
test("alpha bounds use visible pixels and reject an empty render surface",()=>{
 const data=new Uint8ClampedArray(4*3*4);const ctx={canvas:{width:4,height:3},getImageData:()=>({data})};
 assert.equal(mobile.alphaBounds(ctx),null);data[(1*4+2)*4+3]=255;data[(2*4+3)*4+3]=1;
 assert.deepEqual(mobile.alphaBounds(ctx),{x:2,y:1,w:2,h:2});
});
test("V6 postprocessing preserves cached raw WebGL surface and uses shared callback",()=>{
 const h=fs.readFileSync(path.join(root,"index.html"),"utf8"),model=fs.readFileSync(path.join(root,"engine/tokie-model-preview.js"),"utf8");
 assert.equal((h.match(/postprocess:TokieMobileExport\.paintSolidEffects/g)||[]).length,2);
 const start=model.indexOf("    if(first.postEffects&&postprocess){"),end=model.indexOf("    for(const r of pass)rendered.add(r.id);",start);
 assert.ok(start>=0&&end>start);
 const run=new Function("first","pass","n","canvas","renderer","direct","historyActive","v","renderScale","scene","withGlbEmissionMaterials","document","host","planeStyle","width","height","postprocess","sharedBloom","groupEmissions","mixedMaterialIds","groupBeauty",
  "let directKey='cached',emissionScratch=null;"+model.slice(start,end)+"return directKey;");
 function canvasSurface(w=160,h=90){
  const copies=[];return {width:w,height:h,style:{zIndex:"2",opacity:"1",filter:""},dataset:{},hidden:false,copies,
   getContext:()=>({drawImage(source){copies.push(source);}})};
 }
 for(const mode of ["v6","ldr","hdr","fallback","hdr-unscoped","hdr-disabled"]){
  const hdr=mode.startsWith("hdr"),sharedBloom=mode!=="hdr-disabled",groupEmissions=new Map(),groupBeauty=new Map();
  const isGlb=mode!=="v6",raw=canvasSurface(),canvas=canvasSurface(),renderer={canvas:raw},n={loaded:{model:{},T:{}}};
  const linear={width:64,height:36,data:new Float32Array(64*36*4)},hdrCalls=[];
  if(hdr||mode==="fallback")renderer.captureEmission=(world,camera,w,h)=>{hdrCalls.push([world,camera,w,h]);return hdr?linear:null;};
  const original=isGlb?{modelBloom:{radius:24,gain:2,threshold:.1}}:{bloom:{radius:24,gain:2,color:"#55aaff"}};
  const first={id:23,postEffects:original,...(mode==="hdr-unscoped"?{}:{bloomGroupScope:7})},calls=[],maskRenders=[];
  const scene={render(surface,rows,casters,scale){
   maskRenders.push([rows,casters,scale]);
   if(surface.render)return surface.render("world","camera",64,36);
   surface.canvas.width=64;surface.canvas.height=36;return true;
  }};
  const key=run(first,[first],n,canvas,renderer,true,false,{width:160,height:90},1,scene,
   (model,T,draw)=>draw(),{createElement:()=>canvasSurface()}, {append(){}}, "plane",160,90,(...args)=>calls.push(args),sharedBloom,groupEmissions,new Set([first.id]),groupBeauty);
  assert.equal(groupBeauty.get(first.id),isGlb?canvas:raw);
  assert.equal(calls.length,1);assert.equal(calls[0][0],n.postCanvas);assert.equal(n.postCanvas.hidden,false);
  assert.equal(calls[0][2],160);assert.equal(calls[0][3],90);
  if(isGlb){
   assert.equal(maskRenders.length,mode==="fallback"?2:1);assert.equal(calls[0][1],canvas);assert.deepEqual(canvas.copies,[raw]);assert.equal(canvas.hidden,true);
   assert.equal(calls[0][4].modelBloom,original.modelBloom);
   if(hdr){assert.equal(calls[0][4].linearEmission,linear);assert.equal(calls[0][4].emissionSource,undefined);}
   else assert.deepEqual(calls[0][4].emissionSource.copies,[raw]);
   assert.equal(hdrCalls.length,mode==="ldr"?0:1);
   assert.equal(raw.hidden,true);assert.equal(key,null);
   assert.equal(groupEmissions.size,mode==="hdr"?1:0);
   assert.equal(groupEmissions.get(first.id),mode==="hdr"?linear:undefined);
  }else{
   assert.equal(maskRenders.length,0);assert.equal(calls[0][1],raw);assert.equal(calls[0][4],original);assert.equal(raw.hidden,true);assert.equal(key,"cached");assert.equal(groupEmissions.size,0);
  }
 }
 assert.ok(h.includes("row.glintEffect=frameGlint(c,at)"));
});
