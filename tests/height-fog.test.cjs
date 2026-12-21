const test=require("node:test"),assert=require("node:assert/strict");
const H=require("../engine/tokie-height-fog.js"),L=require("../engine/tokie-lights.js"),R=require("../engine/tokie-light-render.js");
const row=(props={},time=0)=>({time,item:L.create("fog",{fogMode:"volume",intensity:450,fogDistance:1000,...props})});

test("height fog is opt-in for saved projects, with validated and animated controls",()=>{
 assert.equal(L.create("fog").props.fogProfile,"uniform");
 assert.equal(L.createNew("fog").props.fogProfile,"height");
 assert.equal(R.depthFog([row()]).layers,undefined);
 const fog=L.create("fog",{fogMode:"volume",fogProfile:"height"},[{time:2,field:"fogHeightScale",value:2800,ease:"linear"}]);
 assert.equal(L.sample(fog,1).props.fogHeightScale,2100);
 for(const p of [{fogHeightScale:0},{fogVariation:101},{fogProfile:"bad"},{fogDriftX:10001}])
  assert.throws(()=>L.create("fog",p));
 const sky=L.createSky("environment",{envFogEnabled:true,envFogProfile:"height"});
 assert.equal(L.expandEnvironment({id:1,layer:0,time:0,item:sky}).find(r=>r.item.lightType==="fog").item.props.fogProfile,"height");
});
test("height integration follows the camera ray, height, distance and deterministic drift",()=>{
 const p=R.depthFog([row({fogProfile:"height",fogHeightScale:100,fogVariation:0})]).layers[0];
 assert.equal(H.field(p,0,0,0),1);
 assert.ok(H.field(p,0,200,0)<H.field(p,0,50,0));
 assert.ok(H.optical(p,[0,0,0],[0,0,-1000])>H.optical(p,[0,0,0],[0,0,-100]));
 assert.ok(H.optical(p,[0,500,0],[0,500,-1000])<H.optical(p,[0,0,0],[0,0,-1000]));
 const a=R.depthFog([row({fogProfile:"height",fogVariation:100,fogDriftX:50},0)]).layers[0];
 const b=R.depthFog([row({fogProfile:"height",fogVariation:100,fogDriftX:50},2)]).layers[0];
 assert.equal(H.field(a,10,20,30),H.field(b,110,20,30));
 assert.notEqual(H.field(a,10,20,30),H.field(b,10,20,30));
 assert.equal(H.optical(a,[0,0,0],[100,50,-500]),H.optical(a,[0,0,0],[100,50,-500]));
});
test("mixed fog retains homogeneous layers and bounds the shader budget",()=>{
 const result=R.depthFog([row({fogProfile:"height"}),...Array.from({length:12},()=>row())]);
 assert.equal(result.layers.length,H.MAX);
 assert.equal(result.layers[0].scale,1400);
 assert.equal(result.layers.at(-1).scale,0);
 const weight=result.layers.reduce((s,l)=>s+l.density**2,0);
 assert.ok(Math.abs(weight-result.density**2)<1e-12);
});

test("background follows camera height and clears when disabled",()=>{
 let pixels,uploads=0,clears=0;
 const ctx={createImageData:(w,h)=>({data:new Uint8ClampedArray(w*h*4)}),
  putImageData:p=>{pixels=p.data;uploads++;},clearRect:()=>clears++};
 const canvas={width:1,height:1,getContext:()=>ctx};
 const rig={x:0,y:0,z:2000,rotationX:0,rotationY:0,rotationZ:0,projection:"perspective",zoom:100,fov:45,far:4000};
 const config=R.depthFog([row({fogProfile:"height",fogHeightScale:100,fogVariation:0})]);
 H.paintBackground(canvas,config,rig,32,18);
 const low=pixels.slice();
 H.paintBackground(canvas,config,rig,32,18);assert.equal(uploads,1);
 H.paintBackground(canvas,config,{...rig,y:-1000},32,18);
 assert.ok(pixels[3]<low[3]);
 assert.equal(H.paintBackground(canvas,null,null,32,18),false);assert.equal(clears,1);
});

test("height fog retains scoped sky illumination for surface and background scattering",()=>{
 const fog=row({fogProfile:"height"});
 const sun={id:2,layer:2,time:0,item:L.createSky("sun",{intensity:100})};
 const lit=R.skyFogRows([{...fog,id:1,layer:0}],[sun])[0];
 assert.ok(lit.skyIllumination.direct.length);
 assert.ok(R.depthFog([lit]).layers[0].sun);
});

test("point scattering is opt-in, scoped, bounded and follows the light",()=>{
 const fog={...row({fogProfile:"height",fogVariation:0}),id:1,layer:0};
 const light=(id,x,volumeStrength=100,extra={})=>({id,layer:2,item:L.create("point",
  {x,y:0,z:0,range:500,autoRange:false,intensity:100,volumeStrength,...extra})});
 assert.equal(R.depthFog([fog],[light(2,0,0)]).points,undefined);
 const config=R.depthFog([fog],[light(2,0)]),p=config.layers[0];
 assert.ok(H.pointScatter(p,[0,0,100],[0,0,-1],200,config.points)[0]>0);
 const moved=R.depthFog([fog],[light(2,10000)]);
 assert.deepEqual(H.pointScatter(moved.layers[0],[0,0,100],[0,0,-1],200,moved.points),[0,0,0]);
 const scoped=R.depthFog([fog],[light(2,0,100,{targetMode:"selected",targetIds:"99"})]);
 assert.deepEqual(H.pointScatter(scoped.layers[0],[0,0,100],[0,0,-1],200,scoped.points),[0,0,0]);
 assert.equal(R.depthFog([fog],Array.from({length:9},(_,i)=>light(i+2,0))).points.length,4);
});

test("scene scattering follows spot direction and respects opaque blockers and worlds",()=>{
 const fog={...row({fogProfile:"height",fogSceneLights:true,fogSceneShadows:true,fogVariation:0}),id:1,layer:0,fogWorld:1};
 const spot={id:2,layer:1,fogWorld:1,item:L.create("spot",{x:0,y:0,z:0,range:500,autoRange:false,angle:90,softness:20})};
 const cfg=R.depthFog([fog],[spot]),p=cfg.layers[0];
 assert.ok(H.pointScatter(p,[0,-50,20],[0,-1,0],100,cfg.points)[0]>0);
 assert.deepEqual(H.pointScatter(p,[0,50,20],[0,1,0],100,cfg.points),[0,0,0]);
 const wall={world:1,vertices:[-500,-25,-500,500,-25,-500,0,-25,500]};
 assert.equal(H.visible(null,[0,0,0],[0,-50,0],[wall],1),0);
 assert.equal(H.visible(null,[0,0,0],[0,-50,0],[wall],2),1);
 const scoped=R.depthFog([fog],[{...spot,fogWorld:2}]);
 assert.deepEqual(H.pointScatter(scoped.layers[0],[0,-50,20],[0,-1,0],100,scoped.points),[0,0,0]);
 const blocked=R.depthFog([fog],[spot],[wall]);
 assert.ok(H.pointScatter({...blocked.layers[0],occluders:blocked.occluders},[0,-50,0],[0,-1,0],10,blocked.points)[0] <
  H.pointScatter(p,[0,-50,0],[0,-1,0],10,cfg.points)[0]);
});
test("light inspector and opt-in JSON use Y-up without changing legacy data",()=>{
 const C=require("../engine/tokie-camera.js");
 for(const k of ["y","rotationX","rotationZ"])assert.equal(L.inspectorValue(k,L.inspectorValue(k,17)),17);
 assert.equal(L.inspectorValue("rotationY",17),17);
 const cmd={coordinateSystem:"y-up",addLights:[{light:{lightType:"point",props:{y:20},keys:[{field:"y",value:30}]}}]};
 const out=L.worldCommand(cmd,C.worldEditCommand);
 assert.equal(out.addLights[0].light.props.y,-20);
 assert.equal(out.addLights[0].light.keys[0].value,-30);
 assert.equal(cmd.addLights[0].light.props.y,20);
 const edit=L.worldCommand({coordinateSystem:"y-up",match:{id:1},set:{light:{props:{y:25,rotationZ:45}}}},C.worldEditCommand);
 assert.deepEqual(edit.set.light.props,{y:-25,rotationZ:-45});
});

test("scene light types and shadow mesh budget are bounded",()=>{
 const fog={...row({fogProfile:"height",fogSceneLights:true,fogVariation:0}),id:1,layer:0};
 for(const type of ["point","spot","directional","area","fluorescent","ambient","mirrorBall"]){
  const light={id:2,layer:1,time:0,item:L.create(type)};
  const cfg=R.depthFog([fog],[light]);
  assert.ok(cfg.points?.length>0,type);
  assert.ok(cfg.points.length<=8,type);
  assert.ok(H.pointScatter(cfg.layers[0],[0,-20,100],[0,0,-1],200,cfg.points).every(Number.isFinite),type);
 }
 const M=require("../engine/tokie-model-preview.js"),face=[0,0,0,1,0,0,0,1,0];
 const simplified=M.simplifyFogTriangles(Array.from({length:300},()=>face));
 assert.equal(simplified.length,1);
});

test("optical depth and transmittance agree for constant media and compose",()=>{
 const p=R.depthFog([row({fogProfile:"height",fogVariation:0,fogBaseHeight:1000})]).layers[0];
 const a=[0,0,0],b=[0,0,300],c=[0,0,800];
 assert.ok(Math.abs(H.optical(p,a,c)-800*p.density)<1e-12);
 const ab=H.transmittance(H.optical(p,a,b)),bc=H.transmittance(H.optical(p,b,c));
 assert.ok(Math.abs(ab*bc-H.transmittance(H.optical(p,a,c)))<1e-12);
 assert.equal(H.transmittance(0),1);
 assert.equal(H.transmittance(-1),1);
 assert.ok(H.transmittance(10)<H.transmittance(1));
});


test("local light loses energy along its path through height fog",()=>{
 const p=R.depthFog([row({fogProfile:"height",fogVariation:0,fogHeightScale:100})]).layers[0];
 const a=[0,0,0],near=[0,0,100],far=[0,0,500];
 assert.ok(Math.abs(H.lightTransmission(p,a,far)-Math.exp(-500*p.density))<1e-12);
 assert.ok(H.lightTransmission(p,a,far)<H.lightTransmission(p,a,near));
 assert.equal(H.lightTransmission(p,a,a),1);
 assert.ok(H.lightTransmission(p,[0,500,0],[0,500,500])>H.lightTransmission(p,a,far));
});


test("shadow boundaries vary smoothly as an occluder moves",()=>{
 const p=R.depthFog([row({fogProfile:"height",fogVariation:0,fogSceneLights:true,fogSceneShadows:true})]).layers[0];
 const light={kind:0,pos:[0,0,0],range:500,reach:500,color:[1,1,1],gain:1,falloff:1};
 const sample=edge=>H.pointScatter({...p,points:[1],universal:true,shadows:true,
  occluders:[{vertices:[edge,-100,50,200,-100,50,edge,100,50]}]},[0,0,100],[1,0,0],100,[light])[0];
 const a=sample(20),b=sample(20.5),c=sample(40);
 assert.ok(a<b&&b<c);
 assert.ok(b-a<(c-a)*.1);
});


test("noise-free height integral handles base crossings and reversed rays",()=>{
 const base=30,scale=100;
 for(const [a,b] of [[-200,-10],[-100,400],[30,30],[90,90],[30,500],[300,300.00001]]){
  const exact=H.meanHeight(a,b,base,scale);
  let sum=0;const count=20000;
  for(let i=0;i<count;i++)sum+=Math.exp(-Math.max(0,a+(b-a)*(i+.5)/count-base)/scale)/count;
  assert.ok(Math.abs(exact-sum)<1e-8);
  assert.equal(exact,H.meanHeight(b,a,base,scale));
 }
 const p=R.depthFog([row({fogProfile:"height",fogVariation:0,fogHeightScale:100})]).layers[0];
 assert.ok(Math.abs(H.optical(p,[0,-100,0],[0,400,0])-500*p.density*H.meanHeight(-100,400,p.base,p.scale))<1e-12);
});


test("varying height density integrates consistently across long and reversed rays",()=>{
 const p=R.depthFog([row({fogProfile:"height",fogVariation:85,fogHeightScale:160,
  fogVariationScale:120,fogBaseHeight:30,fogDriftX:17},2)]).layers[0];
 for(const [a,b] of [
  [[-800,-100,20],[1600,500,-900]],
  [[0,80,0],[2000,80,900]],
  [[12,30,5],[12.00001,30.00001,5]],
  [[-10,500,50],[20,900,-80]]
 ]){
  const count=100000;let sum=0;
  for(let i=0;i<count;i++)sum+=H.field(p,...a.map((v,k)=>v+(b[k]-v)*(i+.5)/count))/count;
  const length=Math.hypot(...b.map((v,k)=>v-a[k]));
  const actual=H.optical(p,a,b);
  assert.ok(Math.abs(actual-length*p.density*sum)<1e-7,JSON.stringify({a,b,actual,sum}));
  assert.ok(Math.abs(actual-H.optical(p,b,a))<1e-10);
  const mid=a.map((v,k)=>(v+b[k])/2);
  assert.ok(Math.abs(actual-H.optical(p,a,mid)-H.optical(p,mid,b))<1e-10);
 }
});


test("spot cone clipping and fog light gain",()=>{
 const aim=[0,-1,0],c=Math.cos(Math.PI/4);
 const bounds=H.coneRange([-10,-5,0],[1,0,0],[0,0,0],aim,c,0,20);
 assert.ok(Math.abs(bounds[0]-5)<1e-8&&Math.abs(bounds[1]-15)<1e-8);
 const miss=H.coneRange([-10,5,0],[1,0,0],[0,0,0],aim,c,0,20);
 assert.ok(miss[1]<=miss[0]);
 const fog={...row({fogProfile:"height",fogSceneLights:true,fogLightGain:400,fogVariation:0}),id:1,layer:0};
 const spot={id:2,layer:1,item:L.create("spot",{x:0,y:0,z:0,range:500,autoRange:false,angle:90})};
 const cfg=R.depthFog([fog],[spot]),p=cfg.layers[0];
 const a=H.pointScatter(p,[0,-50,0],[0,-1,0],100,cfg.points);
 const b=H.pointScatter({...p,lightGain:1},[0,-50,0],[0,-1,0],100,cfg.points);
 assert.ok(a[0]>0&&Math.abs(a[0]-4*b[0])<1e-12);
 assert.equal(R.depthFog([row({fogProfile:"height",fogLightGain:0})]).layers[0].lightGain,0);
 assert.throws(()=>L.create("fog",{fogLightGain:801}));
});
