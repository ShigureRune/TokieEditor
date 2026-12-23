const test=require("node:test"),assert=require("node:assert/strict");
const {sharedModelPasses,singleDepthBlendPlane,nativePBRLightKey,orderedDepthRanges,opaqueDepthGroups,splitDepthMixedPasses,depthPrepassOccluders,depthReceiverSafe,depthOccluderSafe,alphaSplitPlane,alphaGroupDraws,planAlphaPairs,pbrAlphaPlaneSafe,nativeRefractionSafe,nativePlaneRefractionSettings,nativePlaneRefractionSafe,retainNativePlanePasses}=require("../engine/tokie-model-preview.js");
const base={opacity:1,opaque:true,camera:{projection:"orthographic"},lights:[]};
const row=(id,extra={})=>({...base,id,order:id,...extra});
const ids=rows=>sharedModelPasses(rows).map(p=>p.map(r=>r.id));
test("matching scoped PBR planes share depth; differing lights or cameras do not",()=>{
 const pbr={pbr:true,sharedLightKey:"light-A"};
 assert.deepEqual(ids([row(1,pbr),row(2,pbr)]),[[1,2]]);
 assert.deepEqual(ids([row(1,pbr),row(2,{...pbr,sharedLightKey:"light-B"})]),[[1],[2]]);
 assert.deepEqual(ids([row(1,pbr),row(2,{...pbr,camera:{projection:"perspective"}})]),[[1],[2]]);
 assert.deepEqual(ids([row(1,pbr),row(2,{...pbr,shadowId:9})]),[[1],[2]]);
 assert.deepEqual(ids([row(1,pbr),row(3,pbr)]),[[1],[3]]);
 assert.deepEqual(ids([row(1,{pbr:true}),row(2,{pbr:true})]),[[1],[2]]);
});
test("one depth-tested soft-alpha plane can join opaque background only",()=>{
 const blend={opaque:false,depthBlend:true};
 assert.deepEqual(ids([row(1),row(2,blend),row(3,blend),row(4)]),[[1,2],[3],[4]]);
 assert.deepEqual(ids([row(1),row(3,blend)]),[[1],[3]]);
 assert.deepEqual(ids([row(1),row(2,{...blend,opacity:.5})]),[[1],[2]]);
 assert.deepEqual(ids([row(1),row(2,{...blend,postEffects:{}})]),[[1],[2]]);
 assert.deepEqual(ids([row(1),row(2,{...blend,distanceFog:{density:1}})]),[[1],[2]]);
});
test("legacy opaque/transmission batching respects distinct light scopes",()=>{
 assert.deepEqual(ids([row(1),row(2,{opaque:false,transmissive:true})]),[[1,2]]);
 assert.deepEqual(ids([row(1,{sharedLightKey:"a"}),row(2,{opaque:false,transmissive:true,sharedLightKey:"b"})]),[[1],[2]]);
 assert.deepEqual(ids([row(1),row(2,{distanceFog:{density:.01}})]),[[1],[2]]);
});
test("only single ordinary soft-alpha planes are admitted",()=>{
 const T={NormalBlending:1},material={transparent:true,opacity:1,depthTest:true,depthWrite:false,blending:1};
 const mesh={isMesh:true,material};
 assert.equal(singleDepthBlendPlane(mesh,T),true);
 for(const change of [{depthWrite:true},{depthTest:false},{transmission:1},{opacity:.5},{transparent:false},{blending:2}])
  assert.equal(singleDepthBlendPlane({...mesh,material:{...material,...change}},T),false);
 assert.equal(singleDepthBlendPlane({...mesh,material:[material]},T),false);
});
test("both fixed routes keep high quality and queue draining",()=>{
 const fs=require("node:fs"),path=require("node:path"),html=fs.readFileSync(path.join(__dirname,"../index.html"),"utf8").replace(/\r\n/g,"\n");
 assert.ok(html.includes('motion:false,temporal:"fixed"'));
 assert.ok(html.includes('temporal:offlinePreview?"fixed"'));
 // The PC route must drain BOTH the root and referenced-camera renderers,
 // in the bounded settle and present phases, before accepting a frame.
 const pcLoop='for(let batch=0;(modelTimeline?.hasPending()||screenSolidsPending(screenPreviewSolids))&&batch<64;batch++){await modelTimeline?.settle();await settleScreenSolids(screenPreviewSolids);show();}';
 assert.equal(html.split(pcLoop).length-1,2);
 const pcGuard='if(modelTimeline?.hasPending()||screenSolidsPending(screenPreviewSolids))throw Error(';
 assert.equal(html.split(pcGuard).length-1,2);
 // Browser fixed screen capture must retry the same frame after loading,
 // not fall through to a flat substitute or accept an unfinished surface.
 assert.ok(html.includes('if(screenSolidsPending(solids))return false;'));
 assert.ok(html.includes('for(let batch=0;batch<64;batch++){\n      if(paintFixedScreenFrame(ctx,list,entries,at,screenExportSolids,capture))return;\n      await settleScreenSolids(screenExportSolids);if(signal.aborted)throw signal.reason;\n     }'));
 assert.ok(html.includes('throw Error("スクリーン3D描画面の準備が完了しませんでした。");'));
 assert.ok(html.includes("missingEmitters.length"));
 assert.ok(!html.includes("function emitterKey(row,pass){if(!exportTimeline)"));
});

test("Phase 4D2: V6 native-light groups share only equal studio and intensity policies",()=>{
 const plane={kind:"image",pbr:{receiveLight:true},exposure:[],hasTimelineLights:true},solid={...plane,kind:"caption3d"};
 assert.equal(nativePBRLightKey(plane,false),nativePBRLightKey(solid,true));
 const lit={...plane,exposure:[{gain:1,shape:[1,0,0],range:50}]};
 assert.ok(nativePBRLightKey(lit,false)!==nativePBRLightKey({...lit,kind:"caption3d"},true));
 assert.ok(nativePBRLightKey({...plane,hasTimelineLights:false},false)!==nativePBRLightKey({...solid,hasTimelineLights:false},true));
 const directional={...plane,exposure:[{gain:1,shape:[2,0,0],range:0}]};
 assert.equal(nativePBRLightKey(directional,false),nativePBRLightKey({...directional,kind:"caption3d"},true));
 const key=nativePBRLightKey(plane,false);
 assert.deepEqual(ids([row(1,{pbr:true,sharedLightKey:key}),row(2,{pbr:true,sharedLightKey:key,text3d:true})]),[[1,2]]);
});
test("Phase 4D2: separated alpha planes share depth only in back-to-front order",()=>{
 const soft={opaque:false,depthBlend:true};
 assert.equal(orderedDepthRanges([20,30],[10,15]),true);
 for(const [a,b] of [[[10,20],[15,25]],[[10,20],[30,40]],[[10,20],[0,10]],[[NaN,20],[0,5]],[null,[0,5]]])assert.equal(orderedDepthRanges(a,b),false);
 assert.deepEqual(ids([row(1),row(2,{...soft,depthRange:[30,40]}),row(3,{...soft,depthRange:[10,20]})]),[[1,2,3]]);
 assert.deepEqual(ids([row(1),row(2,{...soft,depthRange:[30,40]}),row(3,{...soft,depthRange:[35,45]})]),[[1,2],[3]]);
 assert.deepEqual(ids([row(1,{...soft,depthRange:[30,40]}),row(2,{...soft,depthRange:[10,20]}),row(3)]),[[1,2],[3]]);
 assert.deepEqual(ids([row(1,{...soft,depthRange:[30,40]}),row(3,{...soft,depthRange:[10,20]})]),[[1],[3]]);
});

test("Phase 4D3: independent opaque light groups share depth, not color",()=>{
 const a=row(1,{depthSafe:true,sharedLightKey:"a"}),b=row(2,{depthSafe:true,pbr:true,sharedLightKey:"b"}),c=row(3,{depthSafe:true,sharedLightKey:"c"});
 const passes=sharedModelPasses([a,b,c]),groups=opaqueDepthGroups(passes);
 assert.equal(passes.length,3);
 assert.deepEqual(groups.get(passes[0]).map(r=>r.id),[1,2,3]);
 assert.equal(groups.get(passes[0]),groups.get(passes[2]));
 for(const bad of [{order:4},{depthSafe:false},{opaque:false},{shadowId:1},{camera:{projection:"perspective"}},{postEffects:{}},{transmissive:true},{opacity:.5}]){
  const p=sharedModelPasses([a,{...b,...bad}]);assert.equal(opaqueDepthGroups(p).size,0);
 }
});
test("Phase 4D3: opaque depth prepass rejects nonstandard material coverage",()=>{
 const T={LessEqualDepth:3},m={depthTest:true,depthWrite:true,colorWrite:true,depthFunc:3,opacity:1},model=material=>({traverse:fn=>fn({isMesh:true,material})});
 assert.equal(depthOccluderSafe(model({...m,alphaTest:.5}),T),true);
 for(const change of [{colorWrite:false},{depthFunc:1},{transparent:true},{alphaToCoverage:true},{alphaHash:true},{transmission:1},{stencilWrite:true},{polygonOffset:true},{isShaderMaterial:true}])assert.equal(depthOccluderSafe(model({...m,...change}),T),false);
});

test("Phase 4D4: separate soft-alpha lighting reads preceding opaque depth without writing it",()=>{
 const a=row(1,{depthSafe:true,sharedLightKey:"a"}),b=row(2,{depthSafe:true,sharedLightKey:"b"});
 const soft={opaque:false,depthBlend:true,depthReceiverSafe:true};
 const c=row(3,{...soft,sharedLightKey:"c",depthRange:[30,40]}),d=row(4,{...soft,sharedLightKey:"d",depthRange:[10,20]});
 const passes=sharedModelPasses([a,b,c,d]),map=depthPrepassOccluders(passes);
 assert.deepEqual(map.get(passes[0]).map(r=>r.id),[2]);
 assert.deepEqual(map.get(passes[1]).map(r=>r.id),[1]);
 assert.deepEqual(map.get(passes[2]).map(r=>r.id),[1,2]);
 assert.deepEqual(map.get(passes[3]).map(r=>r.id),[1,2]);
 for(const change of [{order:5},{depthReceiverSafe:false},{postEffects:{}},{opacity:.5},{transmissive:true},{shadowId:2},{camera:{projection:"perspective"}}]){
  const p=sharedModelPasses([a,b,c,{...d,...change}]);assert.equal(depthPrepassOccluders(p).has(p.at(-1)),false);
 }
 const after=row(5,{depthSafe:true,sharedLightKey:"e"}),p=sharedModelPasses([a,b,c,d,after]);
 assert.equal(depthPrepassOccluders(p).has(p.at(-1)),false);
});
test("Phase 4D4: soft depth receiver rejects nonstandard coverage",()=>{
 const T={NormalBlending:1,LessEqualDepth:3},material={transparent:true,opacity:1,depthTest:true,depthWrite:false,blending:1,depthFunc:3,colorWrite:true};
 const mesh={isMesh:true,material};
 assert.equal(depthReceiverSafe(mesh,T),true);
 for(const change of [{depthWrite:true},{depthFunc:1},{colorWrite:false},{stencilWrite:true},{polygonOffset:true},{alphaHash:true},{alphaToCoverage:true},{transmission:.5},{isShaderMaterial:true}])assert.equal(depthReceiverSafe({...mesh,material:{...material,...change}},T),false);
});

test("Phase 4D5: mixed pass keeps its opaque prefix in independent light depth group",()=>{
 const a=row(1,{depthSafe:true,sharedLightKey:"a"});
 const b=row(2,{depthSafe:true,sharedLightKey:"b"});
 const c=row(3,{opaque:false,depthBlend:true,depthReceiverSafe:true,sharedLightKey:"b",depthRange:[20,30]});
 const original=sharedModelPasses([a,b,c]);
 assert.deepEqual(original.map(p=>p.map(r=>r.id)),[[1],[2,3]]);
 const passes=splitDepthMixedPasses(original),map=depthPrepassOccluders(passes);
 assert.deepEqual(passes.map(p=>p.map(r=>r.id)),[[1],[2],[3]]);
 assert.deepEqual(map.get(passes[0]).map(r=>r.id),[2]);
 assert.deepEqual(map.get(passes[1]).map(r=>r.id),[1]);
 assert.deepEqual(map.get(passes[2]).map(r=>r.id),[1,2]);
 assert.deepEqual(original.map(p=>p.map(r=>r.id)),[[1],[2,3]]);
});
test("Phase 4D5: no split across gaps, unsafe material, camera or single pass",()=>{
 const a=row(1,{depthSafe:true,sharedLightKey:"a"}),b=row(2,{depthSafe:true,sharedLightKey:"b"});
 const c=row(3,{opaque:false,depthBlend:true,depthReceiverSafe:true,sharedLightKey:"b"});
 const plain=[[b,c]];
 assert.equal(splitDepthMixedPasses(plain)[0],plain[0]);
 for(const p of [[[a],[b,{...c,depthReceiverSafe:false}]],[[{...a,depthSafe:false}],[b,c]],[[{...a,order:0}],[b,c]],[[{...a,camera:{projection:"perspective"}}],[b,c]],[[a],[{...b,depthSafe:false},c]]]){
  assert.equal(splitDepthMixedPasses(p).length,2);
 }
});

test("Phase 4E5: mixed pass exposes only its opaque prefix to later independently lit alpha",()=>{
 const a=row(1,{depthSafe:true,sharedLightKey:"a"});
 const soft={opaque:false,depthBlend:true,depthReceiverSafe:true};
 const b=row(2,{...soft,sharedLightKey:"a",depthRange:[40,50]});
 const c=row(3,{...soft,sharedLightKey:"c",depthRange:[25,30]});
 const d=row(4,{...soft,sharedLightKey:"d",depthRange:[10,20]});
 const passes=splitDepthMixedPasses(sharedModelPasses([a,b,c,d]));
 assert.deepEqual(passes.map(p=>p.map(r=>r.id)),[[1,2],[3],[4]]);
 const map=depthPrepassOccluders(passes);
 assert.equal(map.has(passes[0]),false);
 assert.deepEqual(map.get(passes[1]).map(r=>r.id),[1]);
 assert.deepEqual(map.get(passes[2]).map(r=>r.id),[1]);
 for(const change of [{order:4},{depthReceiverSafe:false},{camera:{projection:"perspective"}},{shadowId:7}]){
  const q=splitDepthMixedPasses(sharedModelPasses([a,b,{...c,...change}]));
  assert.equal(depthPrepassOccluders(q).has(q.at(-1)),false);
 }
 for(const change of [{depthSafe:false},{shadowId:7},{postEffects:{}},{transmissive:true}]){
  const q=splitDepthMixedPasses(sharedModelPasses([{...a,...change},b,c]));
  assert.equal(depthPrepassOccluders(q).has(q.at(-1)),false);
 }
});
test("Phase 4E5: an ambiguous earlier run is not inherited by a later mixed pass",()=>{
 const a=row(1,{depthSafe:true,sharedLightKey:"a"});
 const soft={opaque:false,depthBlend:true,depthReceiverSafe:true};
 const b=row(2,{...soft,sharedLightKey:"b",depthRange:[60,70]});
 const c=row(3,{depthSafe:true,sharedLightKey:"c"});
 const d=row(4,{...soft,sharedLightKey:"c",depthRange:[40,50]});
 const e=row(5,{...soft,sharedLightKey:"e",depthRange:[10,20]});
 const passes=splitDepthMixedPasses(sharedModelPasses([a,b,c,d,e]));
 assert.deepEqual(passes.map(p=>p.map(r=>r.id)),[[1],[2],[3,4],[5]]);
 assert.deepEqual(depthPrepassOccluders(passes).get(passes.at(-1)).map(r=>r.id),[3]);
});


test("Phase 4E6: intersecting independent alpha passes read opaque depth without sharing alpha color",()=>{
 const a=row(1,{depthSafe:true,sharedLightKey:"a"}),b=row(2,{depthSafe:true,sharedLightKey:"b"});
 const soft={opaque:false,depthBlend:true,depthReceiverSafe:true,sharedLightKey:"c"};
 const c=row(3,{...soft,depthRange:[20,40]}),d=row(4,{...soft,depthRange:[25,45]}),e=row(5,{...soft,depthRange:[50,60]});
 const passes=splitDepthMixedPasses(sharedModelPasses([a,b,c,d,e]));
 assert.deepEqual(passes.map(p=>p.map(r=>r.id)),[[1],[2],[3],[4],[5]]);
 const map=depthPrepassOccluders(passes);
 for(const pass of passes.slice(2))assert.deepEqual(map.get(pass).map(r=>r.id),[1,2]);
 for(const change of [{order:5},{depthReceiverSafe:false},{camera:{projection:"perspective"}},{postEffects:{}},{shadowId:9}]){
  const q=splitDepthMixedPasses(sharedModelPasses([a,b,c,{...d,...change}]));
  assert.equal(depthPrepassOccluders(q).has(q.at(-1)),false);
 }
});
test("Phase 4E6: overlapping alpha after a mixed pass reads only the local opaque prefix",()=>{
 const a=row(1,{depthSafe:true,sharedLightKey:"a"}),soft={opaque:false,depthBlend:true,depthReceiverSafe:true};
 const b=row(2,{...soft,sharedLightKey:"a",depthRange:[20,40]}),c=row(3,{...soft,sharedLightKey:"c",depthRange:[25,45]});
 const p=splitDepthMixedPasses(sharedModelPasses([a,b,c]));
 assert.deepEqual(p.map(q=>q.map(r=>r.id)),[[1,2],[3]]);
 assert.deepEqual(depthPrepassOccluders(p).get(p[1]).map(r=>r.id),[1]);
 const after=row(4,{depthSafe:true,sharedLightKey:"d"}),tail=row(5,{...soft,sharedLightKey:"e",depthRange:[20,30]});
 const q=splitDepthMixedPasses(sharedModelPasses([a,b,c,after,tail]));
 assert.deepEqual(depthPrepassOccluders(q).get(q.at(-1)).map(r=>r.id),[4]);
});


test("Phase 4E7: intersecting ordinary planes get a camera-facing split with identical depth scopes",()=>{
 const camera={projection:"orthographic",position:[0,0,3]};
 const soft={opaque:false,depthBlend:true,depthReceiverSafe:true,sharedLightKey:"a",camera,depthRange:[2,4]};
 const a=row(1,{depthSafe:true,camera,sharedLightKey:"opaque"});
 const b=row(2,{...soft,alphaPlane:{corners:[[-1,-1,1],[1,-1,-1],[1,1,-1],[-1,1,1]],toward:[0,0,1]}});
 const c=row(3,{...soft,alphaPlane:{corners:[[-1,-1,0],[1,-1,0],[1,1,0],[-1,1,0]],toward:[0,0,1]}});
 assert.deepEqual(alphaSplitPlane(b,c),[0,0,1,0]);
 const raw=[[a],[b],[c]],plan=planAlphaPairs(raw,depthPrepassOccluders(raw));
 assert.deepEqual(plan.passes.map(p=>p.map(r=>r.id)),[[1],[2,3]]);
 assert.deepEqual(plan.pairs.get(plan.passes[1]),[0,0,1,0]);
 assert.deepEqual(plan.occluders.get(plan.passes[1]).map(r=>r.id),[1]);
 assert.equal(raw.length,3);
 for(const other of [{...c,distanceFog:{density:.01}},{...c,order:4},{...c,pbr:true},{...c,depthReceiverSafe:false},{...c,alphaPlane:null},{...c,camera:{projection:"perspective",position:[0,0,3]}}]){
  const q=[[a],[b],[other]];assert.equal(planAlphaPairs(q,depthPrepassOccluders(q)).pairs.size,0);
 }
 const third=[[a],[b],[c],[{...b,id:4,order:4}]];
 assert.equal(planAlphaPairs(third,depthPrepassOccluders(third)).pairs.size,0);
 assert.equal(planAlphaPairs(raw,new Map([[raw[1],[a]]])).pairs.size,0);
});
test("Phase 4E7: split plane orientation follows camera and rejects coplanar or edge-on cases",()=>{
 const a={camera:{projection:"perspective",position:[0,0,-3]},alphaPlane:{corners:[[-1,-1,1],[1,-1,-1],[1,1,-1],[-1,1,1]],toward:[0,0,-1]}};
 const b={...a,alphaPlane:{...a.alphaPlane,corners:[[-1,-1,0],[1,-1,0],[1,1,0],[-1,1,0]]}};
 const p=alphaSplitPlane(a,b);assert.equal(p[2],-1);assert.equal(p[3]===0,true);
 assert.equal(alphaSplitPlane(b,b),null);
 assert.equal(alphaSplitPlane(a,{...b,camera:{projection:"perspective",position:[0,0,0]}}),null);
});


test("Phase 4E8: different light scopes preserve plane pairing without mixing fog or opaque depth",()=>{
 const camera={projection:"orthographic",position:[0,0,3]};
 const soft={opaque:false,depthBlend:true,depthReceiverSafe:true,camera,depthRange:[2,4]};
 const a=row(1,{...soft,sharedLightKey:"red",hasTimelineLights:true,lights:[{type:"ambient",color:[1,0,0]}],alphaPlane:{corners:[[-1,-1,1],[1,-1,-1],[1,1,-1],[-1,1,1]],toward:[0,0,1]}});
 const b=row(2,{...soft,sharedLightKey:"blue",hasTimelineLights:true,lights:[{type:"ambient",color:[0,0,1]}],alphaPlane:{corners:[[-1,-1,0],[1,-1,0],[1,1,0],[-1,1,0]],toward:[0,0,1]}});
 const p=sharedModelPasses([a,b]),plan=planAlphaPairs(p,depthPrepassOccluders(p));
 assert.equal(p.length,2);assert.deepEqual(plan.passes,[[a,b]]);
 assert.deepEqual(plan.pairs.get(plan.passes[0]),[0,0,1,0]);
 assert.deepEqual(a.lights,[{type:"ambient",color:[1,0,0]}]);assert.deepEqual(b.lights,[{type:"ambient",color:[0,0,1]}]);
 const studio=sharedModelPasses([a,{...b,hasTimelineLights:false,lights:[]}]);
 assert.equal(planAlphaPairs(studio,new Map()).pairs.size,1);
 for(const change of [{distanceFog:{density:.01}},{shadowId:7},{pbr:true},{opacity:.5},{postEffects:{}},{dofBlur:2}]){
  const q=sharedModelPasses([a,{...b,...change}]);assert.equal(planAlphaPairs(q,depthPrepassOccluders(q)).pairs.size,0);
 }
 const fog={density:.01,color:"#ffffff"},q=sharedModelPasses([{...a,distanceFog:fog},{...b,distanceFog:{...fog}}]);
 assert.equal(planAlphaPairs(q,new Map()).pairs.size,1);
});


test("Phase 4E9: bounded BSP draws three or four planes in per-ray depth order",()=>{
 const camera={projection:"orthographic",position:[0,0,3]},soft={opaque:false,depthBlend:true,depthReceiverSafe:true,camera,depthRange:[1,5]};
 const make=(id,slope,offset)=>row(id,{...soft,sharedLightKey:String(id),alphaPlane:{corners:[[-1,-1,offset-slope],[1,-1,offset+slope],[1,1,offset+slope],[-1,1,offset-slope]],toward:[0,0,1]}});
 const rows=[make(1,-.6,0),make(2,0,0),make(3,.6,0),make(4,0,-.8)];
 const distance=(p,v)=>p[0]*v[0]+p[1]*v[1]+p[2]*v[2]+p[3];
 for(const n of [3,4]){
  const subset=rows.slice(0,n),draws=alphaGroupDraws(subset);
  assert.ok(draws.length<=2**n-1);
  for(const x of [-.75,-.4,.2,.7]){
   const fragments=subset.map((r,index)=>({index,p:[x,0,r.alphaPlane.corners[0][2]*(1-x)/2+r.alphaPlane.corners[1][2]*(1+x)/2]}));
   const actual=draws.filter(d=>d.clips.every(p=>distance(p,fragments[d.index].p)>=0)).map(d=>d.index);
   const expected=[...fragments].sort((a,b)=>a.p[2]-b.p[2]).map(f=>f.index);
   assert.deepEqual(actual,expected);
  }
  const raw=sharedModelPasses(subset),plan=planAlphaPairs(raw,new Map());
  assert.equal(raw.length,n);assert.equal(plan.passes.length,1);
  assert.deepEqual(plan.pairs.get(plan.passes[0]).draws,draws);
 }
 const five=[...rows,make(5,.1,.4)],raw=sharedModelPasses(five);
 assert.equal(planAlphaPairs(raw,new Map()).pairs.size,0);
 assert.equal(alphaGroupDraws([rows[0],rows[1],{...rows[0],id:3}]),null);
 for(const change of [{pbr:true},{distanceFog:{density:.01}},{shadowId:4},{depthReceiverSafe:false}]){
  const q=sharedModelPasses([rows[0],rows[1],{...rows[2],...change},rows[3]]);
  assert.equal(planAlphaPairs(q,new Map()).pairs.size,0);
 }
});
test("Phase 4E9: group uses one opaque scope and rejects partial runs",()=>{
 const camera={projection:"orthographic",position:[0,0,3]},soft={opaque:false,depthBlend:true,depthReceiverSafe:true,camera,depthRange:[1,5]};
 const a=row(1,{depthSafe:true,camera,sharedLightKey:"opaque"});
 const make=(id,slope)=>row(id,{...soft,sharedLightKey:String(id),alphaPlane:{corners:[[-1,-1,-slope],[1,-1,slope],[1,1,slope],[-1,1,-slope]],toward:[0,0,1]}});
 const raw=[[a],[make(2,-1)],[make(3,0)],[make(4,1)]],depth=depthPrepassOccluders(raw);
 const plan=planAlphaPairs(raw,depth);
 assert.equal(plan.passes.length,2);assert.deepEqual(plan.occluders.get(plan.passes[1]),[a]);
 depth.delete(raw[2]);assert.equal(planAlphaPairs(raw,depth).pairs.size,0);
});


test("Phase 4E10: texture-alpha native PBR requires a verified single physical plane",()=>{
 const T={NormalBlending:1,LessEqualDepth:3},material={isMeshPhysicalMaterial:true,map:{},transparent:true,opacity:1,depthTest:true,depthWrite:false,blending:1,depthFunc:3,colorWrite:true,transmission:0};
 const mesh={isMesh:true,geometry:{type:"PlaneGeometry"},children:[],material};
 assert.equal(pbrAlphaPlaneSafe(mesh,T),true);
 for(const opacity of [0,.25,.5,.99])assert.equal(pbrAlphaPlaneSafe({...mesh,material:{...material,opacity}},T),true);
 for(const change of [{transmission:.1},{opacity:-.5},{opacity:1.1},{opacity:NaN},{map:null},{depthWrite:true},{displacementMap:{}},{clippingPlanes:[{}]},{wireframe:true},{isMeshPhysicalMaterial:false},{alphaHash:true},{stencilWrite:true}]){
  assert.equal(pbrAlphaPlaneSafe({...mesh,material:{...material,...change}},T),false);
 }
 assert.equal(pbrAlphaPlaneSafe({...mesh,children:[{}]},T),false);
 assert.equal(pbrAlphaPlaneSafe({...mesh,geometry:{type:"BoxGeometry"}},T),false);
});
test("Phase 4E10: verified PBR and ordinary texture-alpha planes can share only the bounded color plan",()=>{
 const camera={projection:"orthographic",position:[0,0,3]},soft={opaque:false,depthBlend:true,depthReceiverSafe:true,camera,depthRange:[1,5]};
 const make=(id,slope,pbr=false)=>row(id,{...soft,pbr,pbrAlphaSafe:pbr,sharedLightKey:String(id),alphaPlane:{corners:[[-1,-1,-slope],[1,-1,slope],[1,1,slope],[-1,1,-slope]],toward:[0,0,1]}});
 const rows=[make(1,-.6,true),make(2,0),make(3,.6,true)];
 for(const n of [2,3]){
  const raw=sharedModelPasses(rows.slice(0,n)),plan=planAlphaPairs(raw,new Map());
  assert.equal(plan.passes.length,1);assert.equal(plan.pairs.size,1);
 }
 for(const change of [{pbrAlphaSafe:false},{transmissive:true},{sharedLightKey:null},{shadowId:9},{depthReceiverSafe:false}]){
  const raw=sharedModelPasses([{...rows[0],...change},rows[1],rows[2]]);
  assert.equal(planAlphaPairs(raw,new Map()).pairs.size,0);
 }
});


test("Phase 4E11: native opacity transitions preserve source coverage and shader invalidation",()=>{
 const fs=require("node:fs"),path=require("node:path"),vm=require("node:vm");
 const ctx={};vm.runInNewContext(fs.readFileSync(path.join(__dirname,"../engine/renderer/lighting.js"),"utf8"),ctx);
 class Physical{
  constructor(options){Object.assign(this,options);this.userData={};this.color={set(){}};this.emissive={set(){}};this.opacity=1;this.needsUpdate=false;}
 }
 const T={MeshPhysicalMaterial:Physical},api=ctx.TokieRendererLighting;
 for(const source of [{transparent:false,alphaTest:0,depthWrite:true},{transparent:false,alphaTest:.5,depthWrite:true},{transparent:true,alphaTest:0,depthWrite:false}]){
  const m=api.planePBR(T,{...source,map:{},side:2});
  const settings={color:"#ffffff",roughness:50,metallic:0,reflectivity:0,emissionColor:"#000000",emission:0};
  for(const opacity of [50,0,25,100]){
   const previous=m.transparent,previousTest=m.alphaTest>0;m.needsUpdate=false;
   api.updatePlanePBR(m,{...settings,opacity},[],false);
   assert.equal(m.opacity,opacity/100);
   assert.equal(m.transparent,source.transparent||opacity<100);
   assert.equal(m.depthWrite,opacity===100&&source.depthWrite);
   assert.equal(m.alphaTest,source.alphaTest*opacity/100);
   assert.equal(m.needsUpdate,previous!==m.transparent||previousTest!==(m.alphaTest>0));
  }
  api.updatePlanePBR(m,settings,[],false);
  assert.equal(m.opacity,1);
 }
});


test("Phase 4E12: native refraction admits one fully transmissive physical mesh only",()=>{
 const T={NormalBlending:1,LessEqualDepth:3},material={isMeshPhysicalMaterial:true,transmission:1,transparent:false,opacity:1,depthTest:true,depthWrite:true,colorWrite:true,depthFunc:3,blending:1};
 const mesh=(m=material,extra={})=>({isMesh:true,material:m,...extra});
 const model=(...nodes)=>({traverseVisible:fn=>nodes.forEach(fn)});
 assert.equal(nativeRefractionSafe(model(mesh()),T),true);
 assert.equal(nativeRefractionSafe(model(mesh([material,{...material,transmission:.5}])),T),true);
 for(const change of [{transmission:0},{transmission:NaN},{opacity:.5},{transparent:true},{depthWrite:false},{alphaTest:.5},{transmissionMap:{}},{polygonOffset:true},{clippingPlanes:[{}]}])assert.equal(nativeRefractionSafe(model(mesh({...material,...change})),T),false);
 assert.equal(nativeRefractionSafe(model(mesh(),mesh(material,{userData:{captionDecoration:true}})),T),false);
 assert.equal(nativeRefractionSafe(model(),T),false);
});
test("Phase 4E12: same-scope opaque PBR background joins a single native refractive receiver",()=>{
 const a=row(1,{pbr:true,sharedLightKey:"a",depthSafe:true});
 const b=row(2,{...a,id:2,order:2});
 const glass=row(3,{pbr:true,sharedLightKey:"a",nativeRefractionSafe:true,opaque:false,transmissive:true});
 assert.deepEqual(ids([a,b,glass]),[[1,2,3]]);
 assert.deepEqual(ids([a,b,glass,{...glass,id:4,order:4}]),[[1,2,3],[4]]);
 for(const change of [{nativeRefractionSafe:false},{sharedLightKey:"b"},{shadowId:3},{distanceFog:{density:1}},{opacity:.5},{order:4},{postEffects:{}}])assert.deepEqual(ids([a,b,{...glass,...change}]),[[1,2],[3]]);
 assert.deepEqual(ids([{...a,sharedLightKey:"other"},b,glass]),[[1],[2],[3]]);
 assert.deepEqual(ids([{...a,depthSafe:false},b,glass]),[[1,2],[3]]);
 assert.deepEqual(ids([a,{...b,opaque:false,depthBlend:true},glass]),[[1,2],[3]]);
});


test("Phase 4E13: optional native image glass requires complete opaque background",()=>{
 const settings={transmission:65,opacity:100,ior:1.5,thickness:1};
 assert.equal(nativePlaneRefractionSettings(settings),true);
 for(const change of [{transmission:0},{transmission:101},{opacity:50},{reflectionStrength:1},{dispersion:10},{clearcoat:1},{anisotropy:1},{iridescence:1}])assert.equal(nativePlaneRefractionSettings({...settings,...change}),false);
 const candidate={kind:"image",nativePlaneRefraction:true,pbr:settings};
 assert.equal(nativePlaneRefractionSafe({loaded:{alphaMode:"opaque"}},candidate),true);
 for(const alphaMode of ["cutout","blend",undefined])assert.equal(nativePlaneRefractionSafe({loaded:{alphaMode}},candidate),false);
 const bg=row(1,{pbr:true,sharedLightKey:"a",depthSafe:true});
 const glass=row(2,{pbr:true,sharedLightKey:"a",opaque:false,transmissive:true,nativePlaneRefraction:true,nativeRefractionSafe:true});
 assert.deepEqual(retainNativePlanePasses(sharedModelPasses([bg,glass])),[[bg,glass]]);
 assert.deepEqual(retainNativePlanePasses(sharedModelPasses([glass])),[]);
 assert.deepEqual(retainNativePlanePasses(sharedModelPasses([bg,{...glass,sharedLightKey:"b"}])),[[bg]]);
 assert.deepEqual(retainNativePlanePasses(sharedModelPasses([bg,{...glass,nativeRefractionSafe:false}])),[[bg]]);
 const later={...bg,id:2,order:2},glass3={...glass,id:3,order:3};
 assert.deepEqual(retainNativePlanePasses(sharedModelPasses([later,glass3])),[[later]]);
});
