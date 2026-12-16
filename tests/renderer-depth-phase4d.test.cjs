const test=require("node:test"),assert=require("node:assert/strict");
const {sharedModelPasses,singleDepthBlendPlane,nativePBRLightKey,orderedDepthRanges,opaqueDepthGroups,splitDepthMixedPasses,depthPrepassOccluders,depthReceiverSafe,depthOccluderSafe,alphaSplitPlane,planAlphaPairs}=require("../engine/tokie-model-preview.js");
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
 const fs=require("node:fs"),path=require("node:path"),html=fs.readFileSync(path.join(__dirname,"../index.html"),"utf8");
 assert.ok(html.includes('motion:false,temporal:"fixed"'));
 assert.ok(html.includes('temporal:offlinePreview?"fixed"'));
 assert.ok(html.includes("modelTimeline?.hasPending()&&batch<64"));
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
