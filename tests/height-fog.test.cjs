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
