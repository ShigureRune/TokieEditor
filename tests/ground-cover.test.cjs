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
