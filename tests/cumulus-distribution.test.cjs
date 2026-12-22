const test=require("node:test"),assert=require("node:assert/strict");
const cloud=require("../engine/tokie-cumulus.js"),lights=require("../engine/tokie-lights.js");
const p=lights.createSky("cloud",{skyCloudCount:32,skyCloudSpreadX:800000,skyCloudSpreadZ:1200000,
 skyCloudAltitudeVariation:30000,skyCloudSizeVariation:60}).props;
test("new skies use natural fields while saved lights keep classic distribution",()=>{
 assert.equal(p.skyCloudDistribution,"natural");
 assert.equal(lights.create("ambient",{ambientMode:"cloud"}).props.skyCloudDistribution,"classic");
 assert.equal(lights.createSky("atmosphere").props.skyCloudDistribution,"natural");
 assert.throws(()=>lights.createSky("cloud",{skyCloudDistribution:"invalid"}));
});
test("natural fields are reproducible, bounded and seed-dependent",()=>{
 const a=cloud.instances(p);
 assert.equal(a.length,32);assert.deepEqual(a,cloud.instances(p));
 assert.notDeepEqual(a,cloud.instances({...p,skyCloudSeed:713}));
 assert.notDeepEqual(a,cloud.instances({...p,skyCloudDistribution:"classic"}));
 for(const c of a){
  assert.ok(Math.abs(c.skyCloudX-p.skyCloudX)<=p.skyCloudSpreadX/2);
  assert.ok(Math.abs(c.skyCloudZ-p.skyCloudZ)<=p.skyCloudSpreadZ/2);
  assert.ok(Math.abs(c.skyCloudBase-p.skyCloudBase)<=p.skyCloudAltitudeVariation);
  assert.ok(c.skyCloudWidth>0&&c.skyCloudDepth>0&&c.skyCloudThickness>0);
 }
 assert.ok(new Set(a.map(c=>Math.round(c.skyCloudBase/1000))).size>8);
 assert.ok(new Set(a.map(c=>Math.round(c.skyCloudWidth/1000))).size>8);
 assert.deepEqual(cloud.instances({...p,skyCloudCount:0}),[]);
});
test("shape variation gives each cloud its own reproducible updraft structure",()=>{
 const varied=cloud.instances({...p,skyCloudShapeVariation:95});
 const simple=cloud.instances({...p,skyCloudShapeVariation:0});
 assert.equal(new Set(varied.map(c=>c.skyCloudSeed)).size,32);
 assert.ok(new Set(simple.map(c=>c.skyCloudSeed)).size<=6);
 assert.ok(varied.every(c=>c._cloudShapeVariation===.95));
 assert.ok(simple.every(c=>c._cloudShapeVariation===0));
 assert.deepEqual(varied,cloud.instances({...p,skyCloudShapeVariation:95}));
});
test("varied density grids are deterministic and differ from classic geometry",()=>{
 const a=cloud.densityGrid(42,.6,.65,.95),b=cloud.densityGrid(42,.6,.65,.95);
 assert.deepEqual(a,b);
 const old=cloud.densityGrid(42,.6,.65);
 let difference=0;
 for(let i=0;i<a.length;i++){assert.ok(Number.isFinite(a[i])&&a[i]>=0);difference+=Math.abs(a[i]-old[i]);}
 assert.ok(difference>1000);
});
test("lifetime offsets preserve placements and vary by cloud",()=>{
 const base=cloud.instances(p),animated=cloud.instances({...p,skyCloudLifetime:12});
 assert.deepEqual(animated.map(({_birth,_death,skyCloudLifetime,...v})=>v),
  base.map(({skyCloudLifetime,...v})=>v));
 assert.ok(new Set(animated.map(c=>c._birth)).size>8);
 assert.ok(animated.every(c=>c._birth<c._death));
});
