const {test}=require("node:test");
const assert=require("node:assert/strict");
const audio=require("../engine/audio-engine.js");
test("screen distance attenuates and listener rotation changes pan",()=>{
 const listener={x:0,y:0,z:0,rotationY:0,rotationZ:0};
 const near=audio.spatialScreenSound({x:50,y:0,z:0},listener,100);
 const far=audio.spatialScreenSound({x:200,y:0,z:0},listener,100);
 assert.equal(near.pan,50);assert.ok(near.gain>far.gain);
 assert.ok(audio.spatialScreenSound({x:50,y:0,z:0},{...listener,rotationZ:180},100).pan<0);
});
test("nested routes retain screen path, ignore muted clips and respect cycle rejection",()=>{
 const a={id:1,kind:"screen"},b={id:2,kind:"screen"},v={id:3,kind:"video",props:{}},m={id:4,kind:"audio",props:{muted:true}};
 const resolve=(s,path)=>s===a?{path:[1,2],camera:{id:10},items:[b]}:
  path.length===2?{path:[1,2,3],camera:{id:11},items:[v,m,a]}:{reason:"cycle"};
 const guarded=(s,path)=>s===a&&path.length?{reason:"cycle"}:resolve(s,path);
 const routes=audio.screenRoutes({},[a],guarded,s=>({gain:.5,pan:s===a?30:-20}));
 assert.deepEqual(routes,[{key:"1:2:3",clip:v,gain:.25,pan:30}]);
});
test("invalid spatial input is silent",()=>{
 assert.deepEqual(audio.spatialScreenSound(null,{},100),{gain:0,pan:0});
});
test("a screen can reproduce a speaker in its camera world",()=>{
 const screen={id:1,kind:"screen"},speaker={id:2,kind:"speaker"},source={id:3,kind:"audio"},camera={id:4};
 const routes=audio.screenRoutes({},[screen],()=>({camera,items:[speaker]}),
  ()=>({gain:.5,pan:30}),(s,c)=>{
   assert.equal(s,speaker);assert.equal(c,camera);
   return [{key:"patch:2:5:3",clip:source,gain:.4,pan:-20}];
  });
 assert.deepEqual(routes,[{key:"1:patch:2:5:3",clip:source,gain:.2,pan:30}]);
});
