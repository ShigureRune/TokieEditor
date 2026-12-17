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

test("particle bloom selects luminous families, respects glow and camera keys",()=>{
 const rig={...C.defaultItem(),bloomStrength:200,bloomRadius:48,bloomThreshold:20};
 const p={opacity:90};
 for(const type of ["explosion","flame","lightning","sparkle","stars","aura","magicCircle","lightPillar"])
  assert.deepEqual(R.particleBloomPlan({...p,type},rig),{gain:2,radius:48,threshold:.2});
 for(const type of ["fireflies","dissolveLight","dissolveDigital","dissolveRebuild"]){
  assert.deepEqual(R.particleBloomPlan({...p,type,glow:50},rig),{gain:1,radius:48,threshold:.2});
  assert.equal(R.particleBloomPlan({...p,type,glow:0},rig),null);
 }
 for(const type of ["none","fog","mist","snow","rain","dust","leaves","smoke","petals","confetti","noise","shatter3d","shatterLight","dissolveAsh","dissolveBurn","particleChain","blackHole"])
  assert.equal(R.particleBloomPlan({...p,type,glow:100},rig),null);
 for(const motion of ["flame","spark","portal"])assert.ok(R.particleBloomPlan({...p,type:"minecraftBillboard",motion},rig));
 for(const motion of ["generic","smoke","leaf","heart","fall"])assert.equal(R.particleBloomPlan({...p,type:"minecraftBillboard",motion},rig),null);
 assert.equal(R.particleBloomPlan({...p,type:"sparkle"},C.defaultItem()),null);
 assert.equal(R.particleBloomPlan({...p,type:"sparkle"},{...rig,bloomThreshold:100}),null);
 assert.equal(R.particleBloomPlan({type:"sparkle",opacity:0},rig),null);
 assert.equal(R.particleBloomPlan({...p,type:"sparkle"},null),null);
 const camera=C.cameraItem({...rig,keys:[{time:0,frame:{...rig,bloomStrength:0},ease:"linear"},{time:2,frame:rig,ease:"linear"}]});
 assert.equal(R.particleBloomPlan({...p,type:"sparkle"},C.sampleItem(camera,1)).gain,1);
});

test("particle bloom reuses RGB mask on the same canvas at bounded resolution without changing draw state",()=>{
 const mobile=require("../engine/tokie-mobile-export.js"),calls=[];
 const canvas={width:960,height:540,ownerDocument:{createElement(){const mask={width:0,height:0};mask.getContext=()=>({setTransform(){},clearRect(){},drawImage(...args){calls.push(["sample",...args]);},getImageData(x,y,w,h){const data=new Uint8ClampedArray(w*h*4);data.set([255,0,0,255],(Math.floor(h/2)*w+Math.floor(w/2))*4);return {data};},putImageData(img){calls.push(["mask",img.data]);}});return mask;}}};
 const ctx={canvas,globalCompositeOperation:"source-over",save(){this.saved=this.globalCompositeOperation;},restore(){this.globalCompositeOperation=this.saved;},drawImage(...args){calls.push(["draw",this.globalCompositeOperation,...args]);}};
 mobile.paintParticleBloom(ctx,1920,1080,null);assert.equal(calls.length,0);
 mobile.paintParticleBloom(ctx,1920,1080,{radius:96,gain:4,threshold:0});
 assert.equal(calls.length,3);assert.deepEqual(calls[0],["sample",canvas,0,0,256,144]);
 assert.ok(calls[1][1].some((v,i)=>i%4===3&&v>0));assert.equal(calls[2][1],"screen");assert.equal(ctx.globalCompositeOperation,"source-over");
 assert.deepEqual([canvas.width,canvas.height],[960,540]);
});

test("HDR emission blur keeps super-white intensity and linear color ratios until display mapping",()=>{
 const {glbBloomPixels}=require("../engine/tokie-mobile-export.js"),w=21,h=9;
 const mask=(level,alpha=1)=>{const a=new Float32Array(w*h*4);a.set([level*.25,0,level,alpha],(4*w+10)*4);return a;};
 const at=(data,x,y)=>[...data.slice((y*w+x)*4,(y*w+x)*4+4)];
 const low=glbBloomPixels(mask(1),w,h,8,1,.1,true),high=glbBloomPixels(mask(8),w,h,8,1,.1,true);
 assert.ok(at(high,13,4)[3]>at(low,13,4)[3]);
 assert.ok(at(high,10,4)[3]>at(low,10,4)[3]);
 assert.ok(at(high,13,4)[0]>0);assert.equal(at(high,13,4)[1],0);assert.equal(at(high,13,4)[2],255);
 assert.equal(at(high,13,4)[0],at(low,13,4)[0]);
 assert.ok(glbBloomPixels(mask(8,0),w,h,8,1,0,true).every(v=>v===0));
 assert.ok(glbBloomPixels(mask(.05),w,h,8,1,.1,true).every(v=>v===0));
 assert.ok(glbBloomPixels(mask(8),w,h,8,1,1,true).every(v=>v===0));
 assert.ok(glbBloomPixels(mask(1e30),w,h,8,1,0,true).every(Number.isFinite));
});

test("HDR bloom exposure defaults to legacy and is bounded and keyframed",()=>{
 const {bloomExposure,...old}=C.defaultItem();
 assert.equal(C.cameraItem(old).bloomExposure,100);
 for(const value of [99,1601,NaN,Infinity,"800"])assert.throws(()=>C.cameraItem({...old,bloomExposure:value}));
 const keyed=C.cameraItem({...old,keys:[{time:0,frame:old,ease:"linear"},{time:2,frame:{...old,bloomExposure:900},ease:"linear"}]});
 assert.equal(C.sampleItem(keyed,1).bloomExposure,500);
 assert.equal(C.compressedRenderItem(C.sampleItem(keyed,1),2).bloomExposure,500);
 assert.equal(C.cameraItem(JSON.parse(JSON.stringify(keyed))).keys[1].frame.bloomExposure,900);
});
test("HDR exposure lifts authored emission without changing material or direct light settings",()=>{
 const M=require("../engine/tokie-materials.js"),P=require("../engine/tokie-model-preview.js");
 const base={...C.defaultItem(),bloomStrength:100,bloomRadius:80,bloomThreshold:20},hdr={...base,bloomExposure:800};
 const mat=M.normalize({emission:80,emissionColor:"#55aaff"}),shadows={shadowScope:[]};
 for(const kind of ["image","video","caption","canvas"]){
  const plan=R.nativePlaneBloomPlan(kind,mat,hdr,[],shadows);
  assert.ok(plan.radiance>1);assert.equal(plan.gain,1);
  assert.equal(R.nativePlaneBloomPlan(kind,mat,{...hdr,bloomStrength:0},[],shadows),null);
  assert.equal(R.nativePlaneBloomPlan(kind,{...mat,emission:0},hdr,[],shadows),null);
  assert.equal(R.nativePlaneBloomPlan(kind,mat,hdr,[],{shadowScope:[1]}),null);
 }
 assert.deepEqual(R.captionBloomPlan({...mat,text3D:true},hdr),R.imageBloomPlan(mat,hdr));
 assert.equal(R.imageBloomPlan(mat,{...hdr,bloomThreshold:100}),null);
 assert.equal(R.particleBloomPlan({type:"sparkle",opacity:90},hdr).exposure,8);
 assert.equal(R.particleBloomPlan({type:"snow",opacity:90},hdr),null);
 const mesh={isMesh:true,material:{isMeshStandardMaterial:true,emissive:{r:1,g:0,b:0},emissiveIntensity:1,opacity:1,depthWrite:true,depthTest:true,depthFunc:3,colorWrite:true,blending:1}};
 const model={traverseVisible(fn){fn(mesh);}};
 assert.equal(P.glbBloomPlan(model,{LessEqualDepth:3,NormalBlending:1},hdr,{opacity:1}).exposure,8);
 const energy=rows=>rows.reduce((sum,row)=>sum+row.opacity,0);
 for(const type of ["point","spot","area","fluorescent"]){
  const p=L.create(type,{intensity:100,...(type==="fluorescent"?{tubeLength:20}:{})}).props,before=JSON.stringify(p);
  assert.ok(energy(R.cameraBloomSamples(type,p,hdr,1))>energy(R.cameraBloomSamples(type,p,base,1)));
  assert.ok(R.cameraBloomSamples(type,p,hdr,1).length<=32);assert.equal(JSON.stringify(p),before);
 }
 const sun=L.create("directional",{directionalMode:"sun",intensity:100}).props;
 assert.ok(energy(R.celestialBloomSamples(sun,hdr))>energy(R.celestialBloomSamples(sun,base)));
 assert.deepEqual(R.celestialBloomSamples({...sun,directionalMode:"moon",moonPhase:0},hdr),[]);
 assert.equal(mat.emission,80);
});
test("HDR exposure precedes RGB threshold in float and legacy masks",()=>{
 const {glbBloomPixels}=require("../engine/tokie-mobile-export.js"),w=17,h=9;
 const low=new Uint8ClampedArray(w*h*4),lin=new Float32Array(w*h*4),i=(4*w+8)*4;
 low.set([0,0,85,255],i);lin.set([0,0,Math.pow((85/255+.055)/1.055,2.4),1],i);
 for(const [data,isLinear] of [[low,false],[lin,true]]){
  const off=glbBloomPixels(data,w,h,8,1,.2,isLinear,1),on=glbBloomPixels(data,w,h,8,1,.2,isLinear,8);
  assert.ok(off.every(v=>v===0));assert.ok(on[i+3]>0);assert.ok(on[i+4*2+3]>0);
  assert.equal(on[i+2],255);assert.equal(on[i],0);
  assert.ok(glbBloomPixels(data,w,h,8,1,1,isLinear,8).every(v=>v===0));
 }
});

test("HDR analytical lamp bloom retains excess energy within the original radius and sprite budget",()=>{
 const rig={...C.defaultItem(),bloomStrength:400,bloomRadius:40,bloomThreshold:0};
 const tube=L.create("fluorescent",{intensity:1000,tubeLength:70}).props;
 const legacy=R.cameraBloomSamples("fluorescent",tube,rig,1);
 assert.ok(legacy.every(s=>s.profile===undefined));
 const rows=exposure=>R.cameraBloomSamples("fluorescent",tube,{...rig,bloomExposure:exposure},1);
 const low=rows(800),high=rows(1600);
 for(const samples of [low,high]){
  assert.ok(samples.length<=32);
  assert.ok(samples.some(s=>s.profile>0));
  assert.ok(samples.every(s=>[16,40].includes(s.radius)&&s.opacity>0&&s.opacity<=1&&(s.profile??0)<=28));
  assert.equal(Math.min(...samples.map(s=>s.offset)),-35);
  assert.equal(Math.max(...samples.map(s=>s.offset)),35);
 }
 const halo=samples=>samples.filter(s=>s.radius===40).reduce((v,s)=>v+s.opacity*R.cameraBloomAlpha(.8,s.profile),0);
 assert.ok(halo(high)>halo(low));
 for(let i=0;i<=100;i++){
  const u=i/100;
  assert.equal(R.cameraBloomAlpha(u),R.fluorescentBloomAlpha(u));
  assert.ok(R.cameraBloomAlpha(u,28)>=R.cameraBloomAlpha(u,4));
  assert.ok(R.cameraBloomAlpha(u,28)<=1);
 }
 assert.equal(R.cameraBloomAlpha(1,28),0);
 assert.equal(R.cameraBloomAlpha(1.1,28),0);
 assert.deepEqual(rows(1600),high);
 assert.deepEqual(R.cameraBloomSamples("fluorescent",tube,{...rig,bloomStrength:0,bloomExposure:1600},1),[]);
});

test("shared emission accumulator adds float HDR and decoded LDR before blur and display mapping",()=>{
 const {accumulateBloomSources,bloomEmissionPixels,glbBloomPixels}=require("../engine/tokie-mobile-export.js");
 const w=17,h=9,i=4*w+8,k=i*4;
 const hdr=new Float32Array(w*h*4),ldr=new Uint8ClampedArray(w*h*4);
 hdr.set([8,0,0,.5],k);ldr.set([0,0,255,255],k);
 const a={data:hdr,linearInput:true,threshold:0},b={data:ldr,threshold:0,exposure:4};
 const combined=accumulateBloomSources([a,b],w,h);
 assert.deepEqual(combined.map(c=>c[i]),[4,0,4]);
 assert.deepEqual(accumulateBloomSources([b,a],w,h),combined);
 assert.equal(combined[0][0],0);
 const frame=bloomEmissionPixels([a,b],w,h,8,1),single=bloomEmissionPixels([a],w,h,8,1);
 const at=(arr,x)=>[...arr.slice(k+x*4,k+x*4+4)];
 for(const x of [0,2,4]){
  const [r,g,blue,alpha]=at(frame,x);
  assert.equal(r,255);assert.equal(g,0);assert.equal(blue,255);assert.ok(alpha>0);
  assert.equal(alpha,at(single,x)[3]);
 }
 assert.deepEqual(single,glbBloomPixels(hdr,w,h,8,1,0,true));
 assert.deepEqual(frame,bloomEmissionPixels([b,a],w,h,8,1));
 const double=accumulateBloomSources([a,a],w,h);
 assert.equal(double[0][i],8);
 assert.ok(at(bloomEmissionPixels([a,a],w,h,8,1),2)[3]>at(single,2)[3]);
 assert.deepEqual(accumulateBloomSources([{...a,weight:.25},b],w,h).map(c=>c[i]),[1,0,4]);
 assert.ok(bloomEmissionPixels([{...a,threshold:1}],w,h,8,1).every(v=>v===0));
 assert.ok(bloomEmissionPixels([],w,h,8,1).every(v=>v===0));
 assert.throws(()=>accumulateBloomSources([a],w+1,h));
 assert.throws(()=>accumulateBloomSources([],257,1));
 assert.throws(()=>accumulateBloomSources(Array(33).fill(a),w,h));
 assert.throws(()=>accumulateBloomSources([{...a,weight:-1}],w,h));
 const invalid=hdr.slice();invalid.set([NaN,Infinity,-1,1],k);
 assert.ok(accumulateBloomSources([{data:invalid,linearInput:true}],w,h).every(c=>c.every(v=>v===0)));
 assert.equal(hdr[k],8);assert.equal(ldr[k+2],255);
});

test("uniform material bloom groups require adjacent isolated rows and identical camera scope",()=>{
 const {sharedUniformBloomGroups}=require("../engine/tokie-model-preview.js");
 const row=(order,extra={})=>({id:order,order,kind:"image",opacity:1,bloomGroupScope:9,camera:{zoom:1},v:{width:160,height:90},postEffects:{bloom:{radius:40,gain:4,radiance:8,color:"#ff0000"}},...extra});
 const a=row(1),b=row(2,{kind:"caption3d"}),c=row(3),d=row(4),e=row(5);
 const plan=(...rows)=>sharedUniformBloomGroups(rows.map(r=>[r])).map(g=>g.map(r=>r.id));
 assert.deepEqual(plan(b,a),[[1,2]]);
 assert.deepEqual(plan(a,b,c,d,e),[[1,2,3,4]]);
 assert.deepEqual(plan(a,c),[]);
 for(const extra of [{bloomGroupScope:10},{bloomGroupScope:null},{camera:{zoom:2}},{opacity:.5},{glint:"blur"},{distanceFog:{}},{motionTrail:{}},{dofBlur:1},{shadowIds:[1]},{kind:"model"},{v:{width:100,height:90}},{postEffects:{bloom:{...b.postEffects.bloom,gain:2}}},{postEffects:{bloom:b.postEffects.bloom,mask:[]}}])
  assert.deepEqual(plan(a,row(2,extra)),[]);
 assert.deepEqual(sharedUniformBloomGroups([[a,b],[c]]),[]);
 assert.deepEqual(plan(a,row(2,{kind:"model"}),c,d),[[3,4]]);
});
test("uniform HDR masks respect foreground alpha and mix colors before display mapping",()=>{
 const {uniformBloomSources,accumulateBloomSources,bloomEmissionPixels}=require("../engine/tokie-mobile-export.js");
 const red={alpha:new Float32Array([1,1,0]),plan:{color:"#ff0000",radiance:8}},
 blue={alpha:new Float32Array([0,.5,1]),plan:{color:"#0000ff",radiance:8}};
 const sources=uniformBloomSources([red,blue],3,1);
 const energy=accumulateBloomSources(sources,3,1);
 assert.deepEqual(energy.map(c=>Array.from(c)),[[8,4,0],[0,0,0],[0,4,8]]);
 assert.deepEqual(accumulateBloomSources(uniformBloomSources([blue,red],3,1),3,1).map(c=>Array.from(c)),[[8,8,0],[0,0,0],[0,0,8]]);
 const pixels=bloomEmissionPixels(sources,3,1,4,1);
 assert.equal(pixels[5],0);assert.ok(pixels[4]>0&&pixels[6]>0&&pixels[7]>0);
 assert.deepEqual(Array.from(red.alpha),[1,1,0]);
 assert.throws(()=>uniformBloomSources([red],3,1));
 assert.throws(()=>uniformBloomSources([red,{...blue,alpha:new Float32Array(2)}],3,1));
});

test("shared HDR group admits eligible GLB only with an explicit high-exposure plan",()=>{
 const {sharedUniformBloomGroups}=require("../engine/tokie-model-preview.js");
 const a={id:1,order:1,kind:"image",opacity:1,bloomGroupScope:7,camera:{zoom:1},v:{width:160,height:90},
   postEffects:{bloom:{radius:40,gain:4,radiance:8,color:"#ff0000"}}};
 const b={...a,id:2,order:2,kind:undefined,postEffects:{modelBloom:{radius:40,gain:4,threshold:.1,exposure:8}}};
 const plan=(x,y)=>sharedUniformBloomGroups([[x],[y]]).map(g=>g.map(r=>r.id));
 assert.deepEqual(plan(a,b),[[1,2]]);
 assert.deepEqual(plan(a,{...b,kind:"model"}),[[1,2]]);
 for(const extra of [{bloomGroupScope:8},{order:3},{opacity:.5},{distanceFog:{}},{glint:"blur"},{postEffects:{modelBloom:{...b.postEffects.modelBloom,exposure:1}}},{postEffects:{modelBloom:{...b.postEffects.modelBloom,radius:20}}}])
  assert.deepEqual(plan(a,{...b,...extra}),[]);
});
test("shared GLB float emission preserves self-mask and occludes lower emission with nonemissive beauty",()=>{
 const {uniformBloomSources,accumulateBloomSources}=require("../engine/tokie-mobile-export.js");
 const red={alpha:new Float32Array([1,1,1,1]),plan:{color:"#ff0000",radiance:8}};
 const data=new Float32Array([0,0,2,.5, 0,0,0,1, 0,0,.01,1, 0,0,8,0]);
 const model={alpha:new Float32Array([.5,1,1,0]),plan:{threshold:.1,exposure:8},emission:{width:4,height:1,data}};
 const masks=uniformBloomSources([red,model],4,1),channels=accumulateBloomSources(masks,4,1);
 assert.deepEqual(Array.from(channels[0]),[4,0,0,8]);
 assert.deepEqual(Array.from(channels[1]),[0,0,0,0]);
 assert.ok(Math.abs(channels[2][0]-(16-.1)/.9*.5)<1e-5);
 assert.deepEqual(Array.from(channels[2].slice(1)),[0,0,0]);
 assert.equal(masks[1].data[3],.5);
 assert.equal(data[3],.5);
 assert.equal(data[2],2);
 assert.throws(()=>uniformBloomSources([red,{...model,emission:{...model.emission,width:3}}],4,1));
});

test("projected luminous billboard grouping is conservative and keeps adjacent order",()=>{
 const {particleSharedScope,sharedParticleGroups}=require("../engine/tokie-mobile-export.js");
 const p={type:"minecraftBillboard",motion:"spark"},rig={bloomExposure:800};
 assert.equal(particleSharedScope(p,rig,3,100,false),3);
 for(const [type,camera,scope,opacity,blocked] of [[{...p,motion:"smoke"},rig,3,100,false],[{type:"sparkle"},rig,3,100,false],[p,{bloomExposure:100},3,100,false],[p,rig,null,100,false],[p,rig,3,99,false],[p,rig,3,100,true],[p,{...rig,dofBlur:1},3,100,false],[p,{...rig,motionShutter:1},3,100,false]])
  assert.equal(particleSharedScope(type,camera,scope,opacity,blocked),null);
 const a={id:1,order:1,scope:3,source:{width:160,height:90},plan:{radius:40,gain:4,threshold:.1,exposure:8}},b={...a,id:2,order:2};
 const ids=entries=>sharedParticleGroups(entries).map(g=>g.map(e=>e.id));
 assert.deepEqual(ids([b,a]),[[1,2]]);
 assert.deepEqual(ids([a,{...b,order:3}]),[]);
 assert.deepEqual(ids([a,{...b,scope:4}]),[]);
 assert.deepEqual(ids([a,{...b,plan:{...b.plan,gain:2}}]),[]);
 assert.deepEqual(ids([a,{...b,source:{width:80,height:45}}]),[]);
 assert.deepEqual(ids(Array.from({length:6},(_,i)=>({...a,id:i+1,order:i+1}))),[[1,2,3,4],[5,6]]);
});
test("shared LDR billboard masks retain per-source exposure and attenuate lower emission once",()=>{
 const {uniformBloomSources,accumulateBloomSources}=require("../engine/tokie-mobile-export.js");
 const red={alpha:new Float32Array([1,1,0]),plan:{threshold:0,exposure:8},ldr:new Uint8ClampedArray([255,0,0,255,255,0,0,255,0,0,0,0])};
 const blue={alpha:new Float32Array([0,.5,1]),plan:{threshold:0,exposure:4},ldr:new Uint8ClampedArray([0,0,0,0,0,0,255,128,0,0,255,255])};
 const masks=uniformBloomSources([red,blue],3,1);
 assert.deepEqual(accumulateBloomSources(masks,3,1).map(c=>Array.from(c)),[[8,4,0],[0,0,0],[0,2,4]]);
 assert.deepEqual(Array.from(blue.ldr),[0,0,0,0,0,0,255,128,0,0,255,255]);
 assert.throws(()=>uniformBloomSources([red,{...blue,ldr:new Uint8ClampedArray(4)}],3,1));
});

test("mixed material and particle bloom uses only contiguous foreground billboards and reserves existing groups",()=>{
 const {sharedMixedBloomGroups}=require("../engine/tokie-model-preview.js");
 const a={id:1,order:1,kind:"image",opacity:1,bloomGroupScope:7,camera:{zoom:1},v:{width:160,height:90},
   postEffects:{bloom:{radius:40,gain:4,radiance:8,color:"#ff0000"}}};
 const b={id:2,order:2,scope:7,source:{width:160,height:90},plan:{radius:40,gain:4,threshold:0,exposure:8}};
 const plan=(passes,particles,reserved)=>sharedMixedBloomGroups(passes,particles,reserved).map(g=>[g.row.id,...g.particles.map(p=>p.id)]);
 assert.deepEqual(plan([[a]],[b]),[[1,2]]);
 assert.deepEqual(plan([[{...a,kind:"caption3d"}]],[b]),[[1,2]]);
 assert.deepEqual(plan([[{...a,kind:"model",postEffects:{modelBloom:{radius:40,gain:4,threshold:.1,exposure:8}}}]],[b]),[[1,2]]);
 assert.deepEqual(plan([[a]],[b],new Set([1])),[]);
 assert.deepEqual(plan([[a]],[{...b,order:0}]),[]);
 assert.deepEqual(plan([[a]],[{...b,order:3}]),[]);
 assert.deepEqual(plan([[a]],[{...b,scope:8}]),[]);
 assert.deepEqual(plan([[a]],[{...b,source:{width:80,height:45}}]),[]);
 assert.deepEqual(plan([[a]],[{...b,plan:{...b.plan,gain:2}}]),[]);
 assert.deepEqual(plan([[a],[{...a,id:9,order:2}]],[b]),[]);
 assert.deepEqual(plan([[a]],[b,{...b,id:9}]),[]);
 assert.deepEqual(plan([[a]],Array.from({length:4},(_,n)=>({...b,id:n+2,order:n+2}))),[[1,2,3,4]]);
});

test("analytical source energy retains the unsplit HDR budget and legacy sprite representation",()=>{
 const rig={...C.defaultItem(),bloomStrength:400,bloomRadius:40,bloomThreshold:0,bloomExposure:800};
 const p=L.create("point",{intensity:1000}).props,rows=R.cameraBloomSamples("point",p,rig,1,true);
 assert.equal(rows.length,2);assert.ok(rows[0].energy>16);
 assert.equal(rows[1].radius,40);assert.ok(Math.abs(rows[1].energy/rows[0].energy-.65)<1e-12);
 const old=R.cameraBloomSamples("point",p,rig,1);assert.ok(old.length<=32&&old.every(x=>x.opacity<=1&&!Object.hasOwn(x,"energy")));
 assert.deepEqual(R.cameraBloomSamples("point",p,{...rig,bloomStrength:0},1,true),[]);
 const sun=L.create("directional",{directionalMode:"sun",intensity:1000}).props;
 const moon={...sun,directionalMode:"moon",moonPhase:50};
 assert.deepEqual(R.celestialBloomSamples(sun,rig,true),R.celestialBloomSamples(moon,rig,true));
 assert.deepEqual(R.celestialBloomSamples({...moon,moonPhase:0},rig,true),[]);
});
test("analytical bloom sums colored optical density before common display mapping",()=>{
 const {analyticBloomPixels}=require("../engine/tokie-mobile-export.js");
 const r={x:8.5,y:4.5,radius:7,energy:2,color:"#ff0000"},b={...r,color:"#0000ff"};
 const calc=s=>analyticBloomPixels(s,17,9,17,9,R.fluorescentBloomAlpha);
 const at=(v,x,y)=>Array.from(v.slice((y*17+x)*4,(y*17+x)*4+4));
 const red=calc([r]),mix=calc([r,b]);
 assert.deepEqual(at(mix,8,4),[255,0,255,at(red,8,4)[3]]);
 assert.deepEqual(mix,calc([b,r]));
 assert.ok(at(calc([{...r,energy:16}]),13,4)[3]>at(red,13,4)[3]);
 assert.deepEqual(at(mix,0,4),[0,0,0,0]);
 assert.equal(calc([{...r,energy:NaN}]),null);
 assert.equal(calc(Array(129).fill(r)),null);
 assert.equal(analyticBloomPixels([r],17,9,257,9,R.fluorescentBloomAlpha),null);
 assert.ok(calc([{...r,energy:0}]).every(x=>x===0));
});

test("bare fluorescent surface plan reuses camera controls and retains legacy exclusions",()=>{
 const p=L.create("fluorescent",{intensity:300,tubeLength:480,glassMaterial:true}).props;
 const rig={...C.defaultItem(),bloomStrength:250,bloomRadius:160,bloomThreshold:15,bloomExposure:800};
 const plan=R.tubeSurfaceBloomPlan(p,rig);
 assert.ok(plan&&plan.radiance>0&&plan.radiance<=1);
 assert.equal(plan.radius,160);assert.equal(plan.gain,2.5);assert.equal(plan.exposure,8);assert.equal(plan.threshold,.15);
 assert.deepEqual(R.tubeSurfaceBloomPlan({...p,emitterStrength:45},rig),plan);
 assert.equal(R.tubeSurfaceBloomPlan({...p,bloomContribution:200},rig).gain,5);
 for(const props of [{enabled:false},{emitterVisible:false},{intensity:0},{bloomContribution:0},{fixtureType:"trough"},{glassOpacity:50}])
  assert.equal(R.tubeSurfaceBloomPlan({...p,...props},rig),null);
 assert.equal(R.tubeSurfaceBloomPlan(p,{...rig,bloomStrength:0}),null);
 assert.equal(R.tubeSurfaceBloomPlan(p,{...rig,bloomThreshold:100}),null);
});
