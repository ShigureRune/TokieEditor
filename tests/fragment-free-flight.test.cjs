const test=require('node:test'),assert=require('node:assert/strict');
const {fragmentPhysicsCache,fragmentPhysicsSample,meshShatterPose}=require('../engine/tokie-model-preview.js');
test('立体字幕の破片は床・障害物なしで元の範囲を越えて飛散する',()=>{
 const p={duration:2,hold:0,seed:1,spread:1000,gravity:0,spin:0,fragmentBounce:0,fragmentFriction:0,fragmentRadiusScale:1,floorBounce:-1,obstacleEnabled:0};
 const fragments=[-10,10].map(x=>({center:{toArray:()=>[x,0,0]},radius:1,direction:[Math.sign(x),0,0]}));
 const cache=fragmentPhysicsCache(p,fragments);
 for(let i=0;i<2;i++){
  const d=fragmentPhysicsSample(cache,p,1,i),expected=meshShatterPose(p,1,fragments[i].direction,i).translation;
  assert.ok(d.every((v,k)=>Math.abs(v-expected[k])<1e-7));assert.ok(Math.abs(fragments[i].center.toArray()[0]+d[0])>100);
 }
});
