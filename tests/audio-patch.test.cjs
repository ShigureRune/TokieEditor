const {test}=require("node:test");
const assert=require("node:assert/strict");
const {plan,settings,frameRoutes}=require("../engine/audio-patch.js");
const spatial=()=>({gain:.5,pan:25});
test("speaker receives a microphone from another world",()=>{
 const result=plan({microphones:[{id:2,world:2}],speakers:[{id:3,world:1,microphoneId:2}],
  sources:[{id:4,world:2},{id:5,world:1}]},spatial);
 assert.deepEqual(result.routes,[{source:4,path:[3,2,4],gain:.25,pan:25}]);
 assert.deepEqual(result.errors,[]);
});
test("cross-world feedback is cut and reported",()=>{
 const result=plan({microphones:[{id:1,world:1},{id:2,world:2}],
  speakers:[{id:3,world:1,microphoneId:2},{id:4,world:2,microphoneId:1}],sources:[]},spatial);
 assert.equal(result.routes.length,0);
 assert.ok(result.errors.some(e=>e.type==="feedback"&&e.path.join(":")==="3:2:4:1:3"));
});
test("missing links and muted outputs are safe",()=>{
 const result=plan({speakers:[{id:1,world:1,microphoneId:99},{id:2,world:1,muted:true}],microphones:[],sources:[]},spatial);
 assert.equal(result.errors.length,1);assert.equal(result.routes.length,0);
});
test("device settings are strict and defaults are independent",()=>{
 assert.deepEqual(settings("microphone"),{range:2000});
 assert.deepEqual(settings("speaker"),{microphoneId:null});
 assert.throws(()=>settings("speaker",null));
 for(const v of [{range:0},{range:Infinity},{range:2000,extra:true}])
  assert.throws(()=>settings("microphone",v));
 for(const v of [{microphoneId:-1},{microphoneId:"2"},{other:2}])
  assert.throws(()=>settings("speaker",v));
});
test("frame routing selects the requested output world and preserves clip identity",()=>{
 const clips=[{id:1,kind:"microphone",audioPatch:{range:100}},
  {id:2,kind:"speaker",audioPatch:{microphoneId:1}},
  {id:3,kind:"audio"},{id:4,kind:"speaker",audioPatch:{microphoneId:1}}];
 const index={active:new Map([[1,[clips[1]]],[2,[clips[0],clips[2],clips[3]]]]),
  worldById:new Map([[1,2],[2,1],[3,2],[4,2]])};
 const r=frameRoutes(index,c=>c.audioPatch,()=>({gain:1,pan:0}),()=>1);
 assert.equal(r.routes.length,1);assert.equal(r.routes[0].clip,clips[2]);
 assert.equal(r.routes[0].key,"patch:2:1:3");
 const other=frameRoutes(index,c=>c.audioPatch,()=>({gain:1,pan:0}),()=>1,2,4);
 assert.equal(other.routes[0].key,"patch:4:1:3");
});
