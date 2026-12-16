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

test("camera bloom preserves short-tube energy and uses spare budget for high gains",()=>{
 const rig={...C.defaultItem(),bloomStrength:100,bloomRadius:400,bloomThreshold:0};
 const energy=(rows,radius)=>rows.filter(v=>v.radius===radius).reduce((sum,v)=>sum+v.opacity,0);
 const point=L.create("point",{intensity:1000}).props;
 const tube=L.create("fluorescent",{intensity:1000,tubeLength:20}).props;
 const base=R.cameraBloomSamples("point",point,rig,1);
 const wide=R.cameraBloomSamples("fluorescent",tube,rig,1);
 assert.deepEqual(wide,base);
 for(const [type,p] of [["point",point],["fluorescent",tube]]){
  const sums=[100,200,300,400].map(bloomStrength=>{
   const rows=R.cameraBloomSamples(type,p,{...rig,bloomStrength},1);
   assert.ok(rows.length<=32&&rows.every(v=>Number.isFinite(v.offset)&&v.opacity>0&&v.opacity<=1));
   return energy(rows,400);
  });
  assert.ok(sums.every((v,i)=>i===0||v>sums[i-1]));
  const high=R.cameraBloomSamples(type,{...p,bloomContribution:200},{...rig,bloomStrength:400},1);
  assert.ok(high.length<=32&&energy(high,400)>sums[3]);
 }
 const long=L.create("fluorescent",{intensity:1000,tubeLength:10000,bloomContribution:200}).props;
 const longRows=R.cameraBloomSamples("fluorescent",long,{...rig,bloomStrength:400,bloomRadius:4},1);
 assert.equal(longRows.length,32);
 assert.equal(Math.min(...longRows.map(v=>v.offset)),-5000);
 assert.equal(Math.max(...longRows.map(v=>v.offset)),5000);
 assert.deepEqual(R.cameraBloomSamples("point",point,rig,0),[]);
});
