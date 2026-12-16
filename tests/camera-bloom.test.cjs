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

test("celestial bloom follows opacity, moon phase and camera, not direct light",()=>{
 const rig={...C.defaultItem(),bloomStrength:200,bloomRadius:80,bloomThreshold:0};
 const sun=L.create("directional",{directionalMode:"sun",rotationX:90,intensity:1000}).props;
 const moon={...sun,directionalMode:"moon",moonPhase:50};
 const energy=rows=>rows.reduce((sum,v)=>sum+v.opacity,0);
 const base=R.celestialBloomSamples(sun,rig);
 assert.ok(base.length>0&&base.length<=32);
 assert.deepEqual(base,R.celestialBloomSamples(moon,rig));
 assert.equal(L.create("directional").props.bloomContribution,100);
 for(const props of [{enabled:false},{intensity:0},{celestialVisible:false},{celestialOpacity:0},{bloomContribution:0},{directionalMode:"normal"}])assert.deepEqual(R.celestialBloomSamples({...sun,...props},rig),[]);
 for(const phase of [0,100])assert.deepEqual(R.celestialBloomSamples({...moon,moonPhase:phase},rig),[]);
 assert.ok(energy(R.celestialBloomSamples({...moon,moonPhase:25},rig))<energy(base));
 assert.ok(energy(R.celestialBloomSamples({...sun,celestialOpacity:50},rig))<energy(base));
 assert.deepEqual(R.celestialBloomSamples(sun,C.defaultItem()),[]);
 assert.deepEqual(R.celestialBloomSamples(sun,{...rig,bloomThreshold:100}),[]);
 assert.throws(()=>L.create("directional",{bloomContribution:201}));
 const keyed=L.create("directional",{...sun,bloomContribution:0},[{time:2,field:"bloomContribution",value:200,ease:"linear"}]);
 assert.equal(L.sample(keyed,1).props.bloomContribution,100);
 assert.deepEqual(R.directionalVolume(sun,160,90),R.directionalVolume({...sun,bloomContribution:0},160,90));
});

test("V6 uniform opaque emission uses camera threshold and radius without changing material",()=>{
 const M=require("../engine/tokie-materials.js");
 const p=M.normalize({text3D:true,emission:80,emissionColor:"#55aaff"});
 const rig={...C.defaultItem(),bloomStrength:200,bloomRadius:80,bloomThreshold:20};
 assert.deepEqual(R.captionBloomPlan(p,rig),{color:"#55aaff",radius:80,gain:1.5000000000000002});
 for(const props of [{text3D:false},{emission:0},{opacity:50},{transmission:10},{sidePbrOverride:true},{outerGlowStrength:20},{shadowStrength:20},{highlightStrength:20}])assert.equal(R.captionBloomPlan({...p,...props},rig),null);
 assert.equal(R.captionBloomPlan(p,C.defaultItem()),null);
 assert.equal(R.captionBloomPlan(p,{...rig,bloomThreshold:80}),null);
 assert.equal(p.emission,80);
});
test("caption blur conserves centered impulse energy and does not wrap at image edges",()=>{
 const {bloomBlur}=require("../engine/tokie-mobile-export.js");
 const input=new Float32Array(49);input[24]=1;
 const a=bloomBlur(input,7,7,1),b=bloomBlur(a,7,7,1);
 assert.ok(Math.abs(b.reduce((s,v)=>s+v,0)-1)<1e-6);
 assert.ok(b[22]>0&&b[24]>b[22]);assert.equal(b[0],0);
 const edge=new Float32Array(49);edge[0]=1;
 const result=bloomBlur(edge,7,7,1);assert.equal(result[6],0);assert.equal(result[42],0);
 assert.equal(input[24],1);assert.equal(input[23],0);
});

test("native static image bloom shares caption gain without accepting incompatible material",()=>{
 const M=require("../engine/tokie-materials.js");
 const p=M.normalize({emission:80,emissionColor:"#55aaff"});
 const rig={...C.defaultItem(),bloomStrength:200,bloomRadius:80,bloomThreshold:20};
 const plan=R.imageBloomPlan(p,rig);
 assert.ok(plan);assert.deepEqual(plan,R.captionBloomPlan({...p,text3D:true},rig));
 assert.equal(plan.radius,80);
 for(const props of [{text3D:true},{emission:0},{opacity:50},{transmission:10},{reflectionStrength:20}])assert.equal(R.imageBloomPlan({...p,...props},rig),null);
 assert.equal(R.imageBloomPlan(p,C.defaultItem()),null);
 assert.equal(R.imageBloomPlan(p,{...rig,bloomThreshold:80}),null);
 assert.equal(R.imageBloomPlan(null,rig),null);
});

test("native video, flat caption and composed canvas share image bloom while shadow/refraction and other planes remain excluded",()=>{
 const M=require("../engine/tokie-materials.js");
 const p=M.normalize({emission:80,emissionColor:"#55aaff"});
 const rig={...C.defaultItem(),bloomStrength:200,bloomRadius:80,bloomThreshold:20},shadows={shadowScope:[]};
 for(const kind of ["image","video","caption","canvas"]){
  assert.deepEqual(R.nativePlaneBloomPlan(kind,p,rig,[],shadows),R.imageBloomPlan(p,rig));
  assert.equal(R.nativePlaneBloomPlan(kind,p,C.defaultItem(),[],shadows),null);
  assert.equal(R.nativePlaneBloomPlan(kind,p,rig,[{shadow:{id:1}}],shadows),null);
  assert.equal(R.nativePlaneBloomPlan(kind,p,rig,[],{shadowScope:[1]}),null);
  assert.equal(R.nativePlaneBloomPlan(kind,p,rig,[],shadows,true),null);
 }
 for(const kind of ["caption3d","model","emitter","unknown"])assert.equal(R.nativePlaneBloomPlan(kind,p,rig,[],shadows),null);
 assert.equal(R.nativePlaneBloomPlan("video",p,rig,null,shadows),null);
});

test("composed canvas bloom rejects legacy, transparent and incompatible materials",()=>{
 const M=require("../engine/tokie-materials.js"),p=M.normalize({emission:80,emissionColor:"#55aaff"});
 const rig={...C.defaultItem(),bloomStrength:200,bloomRadius:80,bloomThreshold:20},shadows={shadowScope:[]};
 assert.ok(R.nativePlaneBloomPlan("canvas",p,rig,[],shadows));
 for(const material of [null,{...p,emission:0},{...p,opacity:50},{...p,transmission:20},{...p,reflectionStrength:20}])
  assert.equal(R.nativePlaneBloomPlan("canvas",material,rig,[],shadows),null);
 assert.equal(R.nativePlaneBloomPlan("canvas",p,{...rig,bloomThreshold:80},[],shadows),null);
});

test("GLB RGB emission blur preserves colors, threshold and non-emitting regions",()=>{
 const {glbBloomPixels}=require("../engine/tokie-mobile-export.js"),w=41,h=11,data=new Uint8ClampedArray(w*h*4);
 const put=(x,y,rgba)=>data.set(rgba,(y*w+x)*4);
 put(5,5,[255,0,0,255]);put(35,5,[0,0,255,255]);put(20,5,[255,255,255,0]);put(20,4,[0,0,0,255]);
 const result=glbBloomPixels(data,w,h,4,4,.2),at=(x,y)=>[...result.slice((y*w+x)*4,(y*w+x)*4+4)];
 assert.ok(at(6,5)[3]>0);assert.equal(at(6,5)[0],255);assert.equal(at(6,5)[2],0);
 assert.ok(at(34,5)[3]>0);assert.equal(at(34,5)[2],255);assert.equal(at(34,5)[0],0);
 assert.equal(at(20,5)[3],0);assert.equal(at(20,4)[3],0);
 assert.ok(glbBloomPixels(data,w,h,4,4,1).every(v=>v===0));
 assert.ok(glbBloomPixels(data,w,h,4,0,0).every((v,i)=>i%4!==3||v===0));
});
