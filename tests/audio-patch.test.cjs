const {test}=require("node:test");
const assert=require("node:assert/strict");
const {plan}=require("../engine/audio-patch.js");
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
