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
