const test=require("node:test"),assert=require("node:assert/strict");
const world=require("../engine/tokie-world-terrain.js"),cover=require("../engine/tokie-ground-cover.js"),lights=require("../engine/tokie-lights.js");

test("grass is deterministic, bounded, and absent when disabled",()=>{
 const p=world.settings({seed:42,worldScale:12000,worldRelief:40,worldBiomes:true,biomeLatitude:35,worldGrass:true});
 const a=cover.buildGrass(world,p,0,0,[0,0]),b=cover.buildGrass(world,p,0,0,[0,0]);
 assert.ok(a.positions.length>0);assert.deepEqual(a,b);
 assert.equal(a.positions.length,a.normals.length);assert.equal(a.positions.length,a.colors.length);
 assert.equal(a.positions.length/3,a.tips.length/2);
 assert.ok(a.indices.every(i=>i>=0&&i<a.positions.length/3));
 assert.equal(cover.buildGrass(world,{...p,worldGrass:false},0,0,[0,0]).positions.length,0);
 assert.equal(cover.buildGrass(world,{...p,worldGrassDensity:0},0,0,[0,0]).positions.length,0);
});

test("ground cover settings validate and round-trip through the sky schema",()=>{
 const p=lights.createSky("environment",{envSandDetail:true,envSandKind:"red",envGrassEnabled:true,envGrassHeight:60});
 assert.deepEqual(lights.create(p.lightType,JSON.parse(JSON.stringify(p.props)),p.keys),p);
 assert.throws(()=>lights.createSky("environment",{envSandKind:"unknown"}));
 assert.throws(()=>lights.createSky("environment",{envGrassHeight:101}));
 assert.throws(()=>world.settings({worldSandKind:"unknown"}));
 assert.throws(()=>world.settings({worldGrassDensity:-1}));
});

test("explicit grass count is deterministic and bounded",()=>{
 const p=world.settings({seed:42,worldScale:12000,worldRelief:40,worldBiomes:true,biomeLatitude:35,worldGrass:true,worldGrassCount:128});
 const a=cover.buildGrassInstances(world,p,0,0,[0,0]);
 assert.equal(a.count,128);assert.equal(a.roots.length,384);assert.equal(a.shapes.length,512);
 assert.ok(a.roots.every(Number.isFinite));assert.ok(a.shapes.every(Number.isFinite));
 assert.deepEqual(a,cover.buildGrassInstances(world,p,0,0,[0,0]));
 assert.throws(()=>cover.buildGrassInstances(world,{...p,worldGrassCount:600001},0,0,[0,0]));
 const sky=lights.createSky("environment",{envGrassEnabled:true,envGrassCount:600000});
 assert.equal(sky.props.envGrassCount,600000);
 assert.deepEqual(lights.create(sky.lightType,JSON.parse(JSON.stringify(sky.props)),sky.keys),sky);
 assert.throws(()=>lights.createSky("environment",{envGrassCount:600001}));
 assert.throws(()=>lights.createSky("environment",{envGrassCount:1.5}));
});

test("middle-distance clumps are deterministic and world anchored across origins",()=>{
 const p=world.settings({seed:42,worldScale:12000,worldRelief:40,worldBiomes:true,biomeLatitude:35,worldGrass:true,worldGrassCount:600000});
 const a=cover.buildGrassClumps(world,p,0,0,[0,0]),b=cover.buildGrassClumps(world,p,0,0,[1000,-1000]);
 assert.ok(a.count>0&&a.count<110000);assert.equal(a.roots.length,a.count*3);assert.equal(a.shapes.length,a.count*4);
 assert.ok(a.roots.every(Number.isFinite));assert.deepEqual(a.shapes,b.shapes);
 for(let i=0;i<a.count;i++){assert.ok(Math.abs(a.roots[i*3]-b.roots[i*3]-1000)<.01);assert.ok(Math.abs(a.roots[i*3+2]-b.roots[i*3+2]+1000)<.01);}
 assert.equal(cover.buildGrassClumps(world,{...p,worldGrass:false},0,0,[0,0]).count,0);
 assert.ok(cover.lod.midStart<cover.lod.nearEnd&&cover.lod.midEnd>cover.lod.midFade);
});

test("grass color, width and patch controls validate and affect generated blades",()=>{
 const p=world.settings({seed:42,worldScale:12000,worldRelief:40,worldBiomes:true,biomeLatitude:35,worldGrass:true});
 const base=cover.buildGrass(world,p,0,0,[0,0]);
 const changed=cover.buildGrass(world,{...p,worldGrassRootColor:"#ff0000",worldGrassTipColor:"#ff0000",worldGrassWidth:80},0,0,[0,0]);
 assert.notDeepEqual(base.colors,changed.colors);assert.notDeepEqual(base.positions,changed.positions);
 assert.equal(base.tones.length,base.tips.length);
 const sky=lights.createSky("environment",{envGrassRootColor:"#FF0000",envGrassWidth:65,envGrassPatch:0,envGrassSeasonal:true});
 assert.equal(sky.props.envGrassRootColor,"#ff0000");
 assert.deepEqual(lights.create(sky.lightType,JSON.parse(JSON.stringify(sky.props)),sky.keys),sky);
 assert.throws(()=>lights.createSky("environment",{envGrassTipColor:"red"}));
 assert.throws(()=>lights.createSky("environment",{envGrassPatchSize:0}));
 assert.throws(()=>world.settings({worldGrassDryColor:"red"}));
});

test("middle LOD compensates for reduced projected blade density",()=>{
 const midBladesPerSquareMetre=1.96*16;
 assert.ok(Math.abs(cover.coverageWidth(0)*midBladesPerSquareMetre-12/(.45*.45))<1e-8);
 assert.ok(Math.abs(cover.coverageWidth(600000)*midBladesPerSquareMetre-600000/(Math.PI*36*36))<1e-8);
});

test("extended grass detail is opt-in, bounded and deterministic",()=>{
 const p=world.settings({seed:42,worldScale:12000,worldRelief:40,worldBiomes:true,biomeLatitude:35,
  worldRadius:350,worldGrass:true,worldGrassCount:128,worldGrassDetailScale:5});
 assert.equal(world.settings({}).worldGrassDetailScale,1);
 assert.throws(()=>world.settings({worldGrassDetailScale:0}));
 assert.throws(()=>world.settings({worldGrassDetailScale:6}));
 const sky=lights.createSky("environment",{envGrassDetailScale:5});
 assert.deepEqual(lights.create(sky.lightType,JSON.parse(JSON.stringify(sky.props)),sky.keys),sky);
 assert.throws(()=>lights.createSky("environment",{envGrassDetailScale:6}));
 assert.equal(cover.lodFor(1).nearEnd,3000);
 assert.equal(cover.lodFor(5).nearStart,9000);
 assert.equal(cover.lodFor(5).nearEnd,15000);
 assert.equal(cover.lodFor(5).midEnd,24000);
 const a=cover.buildGrassInstances(world,p,0,0,[0,0]);
 assert.equal(a.count,3200);
 assert.ok(a.roots.every(Number.isFinite)&&a.shapes.every(Number.isFinite));
 assert.deepEqual(a,cover.buildGrassInstances(world,p,0,0,[0,0]));
 assert.equal(cover.buildGrassInstances(world,{...p,worldGrassCount:0,worldGrassDensity:0},0,0,[0,0]).count,0);
});

test("preview grass quality is bounded and recovers with faster frames",()=>{
 assert.equal(cover.previewQuality(1,16),1);
 assert.ok(cover.previewQuality(1,50)<1);
 assert.ok(cover.previewQuality(.5,16)>.5);
 assert.equal(cover.previewQuality(.25,100),.25);
 assert.equal(cover.previewQuality(.7,NaN),.7);
 const indices=Array.from({length:9*64},(_,i)=>i),sorted=cover.interleaveBlades(indices);
 assert.deepEqual([...sorted].sort((a,b)=>a-b),indices);
 for(let i=0;i<sorted.length;i+=9)assert.equal(sorted[i+8]-sorted[i],8);
 assert.throws(()=>cover.interleaveBlades([1]));
});
