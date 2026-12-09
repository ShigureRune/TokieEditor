const test=require("node:test"),assert=require("node:assert/strict"),c=require("../engine/tokie-camera.js");
test("fixed orthographic camera matches project dimensions and agreed coordinates",()=>{
 assert.deepEqual(c.fixedCamera(1920,1080),{projection:"orthographic",x:0,y:0,z:2000,rotationX:0,rotationY:0,rotationZ:0,left:-960,right:960,top:540,bottom:-540,near:1,far:10000});
 for(const z of [-4000,0,1000]){
  const p=c.fixedProjectPoint({x:150,y:200,z},1920,1080);
  assert.deepEqual(p,{x:1110,y:340,distance:2000-z,visible:true});
 }
 assert.equal(c.fixedProjectPoint({x:0,y:0,z:2000},1920,1080).visible,false);
 assert.equal(c.fixedProjectPoint({x:0,y:0,z:-8001},1920,1080).visible,false);
 assert.equal(c.fixedProjectPoint({x:961,y:0,z:0},1920,1080).visible,false);
 assert.equal(c.fixedProjectPoint({x:0,y:100,z:0},1920,1080).y,440);
 assert.equal(c.fixedProjectPoint({x:0,y:-100,z:0},1920,1080).y,640);
 assert.throws(()=>c.fixedCamera(0,1080));assert.throws(()=>c.fixedProjectPoint({x:NaN,y:0,z:0},1920,1080));
});
test("legacy Y-down boundary preserves X/Z; axial rotations reflect X/Z",()=>{
 assert.deepEqual(c.legacyToWorld({x:10,y:20,z:30}),{x:10,y:-20,z:30});
 assert.deepEqual(c.legacyRotationToWorld({x:10,y:20,z:30}),{x:-10,y:20,z:-30});
 assert.deepEqual(c.worldToLegacy(c.legacyToWorld({x:10,y:20,z:30})),{x:10,y:20,z:30});
});
test("camera candidates use existing effect layer order and half-open time intervals",()=>{
 const item=(id,layer,extra={})=>({id,kind:"camera",layer,start:2,length:3,...extra});
 const items=[item(1,0),item(2,1),item(3,2),item(4,3),item(5,4,{props:{visible:false}}),item(6,5,{kind:"light"})];
 assert.deepEqual(c.scopedCameraCandidates(items,1,2).map(x=>x.id),[3,4]);
 assert.deepEqual(c.scopedCameraCandidates(items,1,4.99,l=>l===3).map(x=>x.id),[3]);
 assert.deepEqual(c.scopedCameraCandidates(items,1,5),[]);
 assert.deepEqual(c.scopedCameraCandidates(items,1,1.99),[]);
 assert.deepEqual(c.scopedCameraCandidates(items,5,3),[]);
});
