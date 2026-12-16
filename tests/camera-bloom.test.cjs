const test=require("node:test"),assert=require("node:assert/strict");
const C=require("../engine/tokie-camera.js"),L=require("../engine/tokie-lights.js"),R=require("../engine/tokie-light-render.js");
test("camera bloom is opt-in and keyed with old camera defaults",()=>{
 const {bloomStrength,bloomRadius,bloomThreshold,...legacy}=C.defaultItem();
 assert.equal(C.cameraItem(legacy).bloomStrength,0);
 assert.equal(C.cameraItem(legacy).bloomRadius,96);
 const camera=C.cameraItem({...legacy,keys:[{time:0,frame:legacy,ease:"linear"},{time:2,frame:{...legacy,bloomStrength:200},ease:"linear"}]});
 assert.equal(C.sampleItem(camera,1).bloomStrength,100);
 assert.throws(()=>C.cameraItem({...legacy,bloomRadius:401}));
});
test("camera bloom samples independent emission, bounded radius and lamp intensity",()=>{
 const rig={...C.defaultItem(),bloomStrength:300,bloomRadius:160,bloomThreshold:20};
 for(const type of ["point","spot","area","fluorescent"]){
  const p=L.create(type,{intensity:180,emitterStrength:45}).props;
  const rows=R.cameraBloomSamples(type,p,rig,2);
  assert.ok(rows.length>=2&&rows.length<=32);
  assert.ok(rows.some(v=>v.radius===80&&v.opacity>0));
  assert.deepEqual(rows,R.cameraBloomSamples(type,{...p,emitterStrength:100},rig,2));
  assert.deepEqual(rows,R.cameraBloomSamples(type,p,rig,2));
  for(const props of [{enabled:false},{emitterVisible:false},{intensity:0},{bloomContribution:0}])assert.deepEqual(R.cameraBloomSamples(type,{...p,...props},rig,2),[]);
  assert.deepEqual(R.cameraBloomSamples(type,p,{...rig,bloomThreshold:100},2),[]);
  assert.deepEqual(R.cameraBloomSamples(type,p,C.defaultItem(),2),[]);
  assert.throws(()=>L.create(type,{bloomContribution:201}));
 }
 assert.equal(R.cameraBloomActive("ambient",rig),false);
 assert.equal(R.cameraBloomActive("fluorescent",C.defaultItem()),false);
});
