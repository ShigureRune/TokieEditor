const test=require("node:test"),assert=require("node:assert/strict");
const world=require("../engine/tokie-world-terrain.js"),procedural=require("../engine/tokie-procedural.js");

test("world settings round trip and enforce budgets",()=>{
 const p=procedural.normalize({mode:"world",seed:42,worldRadius:120,worldResolution:12});
 assert.equal(world.settings(p).worldRadius,120);
 for(const v of [{worldRadius:1001},{worldResolution:9.5},{worldTrees:-1},{worldScale:NaN}])
  assert.throws(()=>procedural.normalize({mode:"world",...v}));
});
test("tile selection is bounded and stable across camera positions",()=>{
 const p=world.settings({worldRadius:100});
 const a=world.tilesFor(1,1,p),b=world.tilesFor(2,2,p),far=world.tilesFor(1e8,-1e8,p);
 assert.deepEqual(a,b);assert.ok(a.tiles.length<=121);assert.ok(far.tiles.length<=121);
 assert.notDeepEqual(a.cell,far.cell);
});
test("adjacent tiles share heights and normals",()=>{
 const p=world.settings({seed:42,worldResolution:8,worldTrees:0}),a=world.makeTile(-1,0,p),b=world.makeTile(0,0,p);
 for(let z=0;z<=8;z++){
  const left=(z*9+8)*3,right=z*9*3;
  assert.ok(Math.abs(a.positions[left+1]-b.positions[right+1])<1e-7);
  assert.deepEqual(a.normals.slice(left,left+3),b.normals.slice(right,right+3));
 }
});
test("world geometry is deterministic, finite and cached",()=>{
 const p=world.settings({seed:42,worldResolution:8,worldTrees:10}),cache=new Map();
 const a=world.build(0,0,p,cache),b=world.build(1,1,p,cache);
 assert.deepEqual(a.positions,b.positions);assert.deepEqual(a.indices,b.indices);
 assert.ok(a.positions.every(Number.isFinite));assert.ok(a.normals.every(Number.isFinite));
 assert.ok(a.indices.every(i=>i<a.positions.length/3));assert.ok(cache.size>0&&cache.size<=160);
});

test("world shadows and reflections are independently configurable",()=>{
 const defaults=procedural.normalize({mode:"world"});
 assert.equal(world.settings(defaults).worldShadows,true);
 assert.equal(world.settings(defaults).worldReflections,true);
 const off=procedural.normalize({mode:"world",worldShadows:false,worldReflections:false});
 assert.equal(world.settings(off).worldShadows,false);
 assert.equal(world.settings(off).worldReflections,false);
 for(const key of ["worldShadows","worldReflections"]){
  assert.throws(()=>procedural.normalize({mode:"world",[key]:1}));
  assert.throws(()=>world.settings({[key]:"false"}));
 }
});

test("water stays on the reflection plane while land remains above it",()=>{
 const p=world.settings({seed:42,worldRelief:140});
 let water=0,land=0;
 for(let x=-20;x<=20;x++)for(let z=-20;z<=20;z++){
  const s=world.surface(x*1000,z*1000,p);
  if(s.water){water++;assert.equal(s.height,0);}
  else{land++;assert.ok(s.height>=0);}
 }
 assert.ok(water>0&&land>0);
});

test("ocean controls and depth data are bounded and deterministic",()=>{
 const p=procedural.normalize({mode:"world",worldWave:0,worldClarity:80,worldFoam:100});
 assert.equal(world.settings(p).worldClarity,80);
 for(const k of ["worldWave","worldWind","worldDepth","worldClarity","worldFoam","worldChaos","worldRipple","worldRoughness"]){
  assert.throws(()=>procedural.normalize({mode:"world",[k]:101}));
  assert.throws(()=>world.settings({[k]:-1}));
 }
 const tile=world.makeTile(0,0,{worldResolution:8,worldTrees:50});
 assert.equal(tile.terrainBed.length,tile.wet.length);
 assert.ok(tile.terrainBed.every(Number.isFinite));
 const scene=world.build(0,0,{worldResolution:8,worldTrees:0});
 assert.equal(scene.terrainBed.length,scene.positions.length/3);
});

test("tree contact decals follow terrain and respect shadow settings",()=>{
 const p={seed:42,worldResolution:8,worldTrees:100,worldTectonics:false,worldScale:12000};
 const tile=world.makeTile(-1,0,p),off=world.makeTile(-1,0,{...p,worldShadows:false});
 assert.ok(tile.contactPositions.length>0);
 assert.equal(tile.foliage.length,tile.positions.length/3);
 assert.ok(tile.foliage.some(x=>x>0));assert.ok(tile.foliage.some(x=>x===0));
 assert.equal(tile.contactColors.length,tile.contactPositions.length/3*4);
 assert.ok(tile.contactIndices.every(i=>i>=0&&i<tile.contactPositions.length/3));
 assert.ok(tile.contactPositions.every(Number.isFinite));
 assert.ok(tile.contactColors.every(x=>x>=0&&x<=1));
 assert.equal(off.contactPositions.length,0);
 assert.deepEqual(tile.contactPositions,world.makeTile(-1,0,p).contactPositions);
});
