const test=require("node:test"),assert=require("node:assert/strict");
const {sharedModelPasses,singleDepthBlendPlane,nativePBRLightKey,orderedDepthRanges}=require("../engine/tokie-model-preview.js");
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
