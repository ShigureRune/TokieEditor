const test=require("node:test"),assert=require("node:assert/strict");
const tree=require("../engine/tokie-tree-v68.js"),world=require("../engine/tokie-world-terrain.js");
const procedural=require("../engine/tokie-procedural.js"),environment=require("../engine/tokie-world-environment.js");

test("V6.8 generates deterministic finite branch and leaf geometry",()=>{
 const a=tree.generate({seed:71,density:.005}),b=tree.generate({seed:71,density:.005});
 assert.equal(a.leaves,240);assert.ok(a.branches>0);
 assert.equal(a.vertices.length%13,0);assert.ok(a.vertices.every(Number.isFinite));
 assert.deepEqual(a.vertices,b.vertices);
 const kinds=new Set();for(let i=8;i<a.vertices.length;i+=13)kinds.add(a.vertices[i]);
 assert.ok(kinds.has(0)&&kinds.has(2));
 assert.notDeepEqual(a.vertices,tree.generate({seed:72,density:.005}).vertices);
 assert.throws(()=>tree.generate({density:2}));assert.throws(()=>tree.generate({seed:-1}));
});
test("V6.8 is opt-in and survives environment settings",()=>{
 assert.equal(procedural.normalize({mode:"world"}).worldTreeDetail,false);
 const p=environment.terrainSettings({envTerrainTreeDetail:true});
 assert.equal(world.settings(p).worldTreeDetail,true);
 assert.equal(procedural.normalize(p).worldTreeDetail,true);
 assert.throws(()=>world.settings({worldTreeDetail:1}));
 assert.throws(()=>procedural.normalize({worldTreeDetail:"true"}));
});
test("tree ranges are valid in tiles and combined geometry",()=>{
 const p={seed:42,worldResolution:8,worldTrees:100,worldScale:12000};
 const tile=world.makeTile(-1,0,p);
 assert.ok(tile.trees.length>0);
 for(const t of tile.trees){assert.ok(t.first>=0&&t.last>t.first&&t.last<=tile.indices.length);
  assert.equal((t.last-t.first)%3,0);assert.ok(Number.isFinite(t.x+t.y+t.z+t.height+t.seed));}
 const a=world.build(0,0,p),b=world.build(1,1,p);
 assert.deepEqual(a.trees,b.trees);
 for(const t of a.trees)assert.ok(t.first>=0&&t.last>t.first&&t.last<=a.indices.length);
});
