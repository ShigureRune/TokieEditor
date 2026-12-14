const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path");
const lights=require("../engine/tokie-lights.js"),render=require("../engine/tokie-light-render.js");
const read=p=>fs.readFileSync(path.join(__dirname,"..",p),"utf8");
const shader=read("engine/renderer/lighting.js");
const fog=props=>({item:lights.create("fog",{fogMode:"volume",...props})});
const phase=(mu,g)=>Math.min(4,(1-g*g)/Math.pow(Math.max(.001,1+g*g-2*g*mu),1.5));
const probability=(density,extent)=>.6*(1-Math.exp(-4*density*extent));
function higher(mu,g,density,depth,radial,aspect,parallel,strength){
 if(strength<=0)return 0;
 const extent=Math.max(0,Math.min(depth,1-depth,(1-radial)*aspect*(parallel?1:depth)));
 const prob=probability(density,extent);
 return strength*prob*(phase(mu,g*g)+prob*phase(mu,g*g*g));
}
test("legacy and existing volume projects preserve prior output by default",()=>{
 assert.equal(lights.defaults("fog").fogMultipleScattering,0);
 assert.equal(render.volumetricFog([fog({})]).multipleScattering,0);
 assert.equal(render.volumetricFog([{item:lights.create("fog",{fogMultipleScattering:100})}]),null);
 assert.equal(higher(.5,.8,1,.5,0,1,true,0),0);
});
test("strength is validated, animatable, and optical-depth weighted",()=>{
 assert.throws(()=>fog({fogMultipleScattering:-1}));
 assert.throws(()=>fog({fogMultipleScattering:101}));
 assert.throws(()=>fog({fogMultipleScattering:NaN}));
 const item=lights.create("fog",{fogMode:"volume",fogMultipleScattering:0},[{time:2,field:"fogMultipleScattering",value:100,ease:"linear"}]);
 assert.equal(lights.sample(item,1).props.fogMultipleScattering,50);
 const rows=[fog({intensity:100,fogMultipleScattering:100}),fog({intensity:300,fogMultipleScattering:0}),fog({enabled:false,intensity:5000,fogMultipleScattering:100}),{item:lights.create("fog",{intensity:5000,fogMultipleScattering:100})}];
 assert.ok(Math.abs(render.volumetricFog(rows).multipleScattering-.25)<1e-12);
});
test("higher orders vanish at zero density and volume edges",()=>{
 for(const parallel of [false,true])for(const g of [-.8,0,.8]){
  assert.equal(higher(.1,g,0,.5,0,1,parallel,1),0);
  for(const [d,rad] of [[0,0],[1,0],[.5,1]])assert.equal(higher(.1,g,1,d,rad,1,parallel,1),0);
  assert.ok(higher(.1,g,1,.5,0,1,parallel,1)>0);
 }
});
test("higher-order HG lobes are broader and finite in both directions",()=>{
 for(const g of [-.8,-.4,0,.4,.8]){
  assert.ok(Math.abs(g*g)<=Math.abs(g));assert.ok(Math.abs(g*g*g)<=Math.abs(g*g));
  for(const mu of [-1,-.5,0,.5,1])for(const density of [0,.01,.5,1]){
   const a=higher(mu,g,density,.5,0,1,true,1);
   assert.ok(Number.isFinite(a)&&a>=0&&a<=4*(.6+.36));
  }
 }
 assert.ok(higher(-1,.8,1,.5,0,1,true,1)>0);
});
test("gain increases with local optical thickness and user strength",()=>{
 for(const parallel of [false,true]){
  const f=(density,strength)=>higher(.2,.5,density,.5,0,1,parallel,strength);
  assert.ok(f(.2,1)<f(.8,1));assert.ok(Math.abs(f(.8,.5)*2-f(.8,1))<1e-12);
 }
});
test("single march, RGB visibility and original extinction remain connected",()=>{
 for(const marker of ["for(int i=0;i<24;i++)","float phase=volumePhaseHG(mu,g)+higherOrderPhase(mu,g,depth,radial)","if(multipleScattering<=0.0)return 0.0","float probability=0.6*(1.0-exp(-4.0*mediumDensity*extent))","lightFalloff*beamVisibility(q)","remaining*=attenuation","uniforms.multipleScattering.value="])assert.ok(shader.includes(marker),marker);
 assert.ok(read("index.html").includes('["3D霧",["fogMode","fogAnisotropy","fogDistance","fogMultipleScattering"]]'));
 assert.ok(read("engine/tokie-light-render.js").includes("multipleScattering:multipleScattering/weight"));
});
