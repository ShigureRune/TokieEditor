const test=require("node:test"),assert=require("node:assert/strict");
const terrain=require("../engine/tokie-terrain.js"),procedural=require("../engine/tokie-procedural.js"),materials=require("../engine/tokie-materials.js");
test("terrain is deterministic, bounded and animated",()=>{
 const p={seed:42,terrainSea:48,terrainMount:80,terrainDetail:55};
 const a=terrain.mesh(p,0,16),b=terrain.mesh(p,1,16);
 assert.deepEqual(a,terrain.mesh(p,0,16));assert.notDeepEqual(a.positions,b.positions);
 assert.equal(a.indices.length,16*16*6);assert.ok(a.positions.every(Number.isFinite));
 assert.ok(a.colors.every(v=>v>=0&&v<=1));assert.notDeepEqual(a.colors,terrain.mesh({...p,seed:43},0,16).colors);
});
test("vegetation stays on accepted land",()=>{
 const p={seed:42,terrainSea:30,terrainPlants:80},plants=terrain.plants(p,(u)=>u<.5);
 assert.ok(plants.length>0);
 for(const t of plants){assert.ok(t.u<.5);assert.equal(terrain.sample((t.u-.5)*4,(t.v-.5)*4,0,p).water,false);}
});
test("terrain settings survive project normalization",()=>{
 assert.equal(procedural.normalize({mode:"terrain",terrainMount:80}).terrainMount,80);
 assert.throws(()=>procedural.normalize({mode:"terrain",terrainSea:101}));
 assert.equal(materials.commandMaterial({captionTerrain:true,captionForest:true},"text").captionTerrain,true);
 assert.throws(()=>materials.normalize({captionTerrain:true,text3D:true}));
});
