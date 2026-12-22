const test=require('node:test'),assert=require('node:assert/strict');
const tect=require('../engine/tokie-tectonics.js'),world=require('../engine/tokie-world-terrain.js');
const procedural=require('../engine/tokie-procedural.js');

test('tectonic settings are opt-in, bounded and serializable',()=>{
 assert.equal(procedural.normalize({mode:'world'}).worldTectonics,false);
 const p=procedural.normalize({mode:'world',worldTectonics:true,worldPlateSize:900});
 assert.equal(world.settings(p).worldPlateSize,900);
 for(const v of [{worldTectonics:1},{worldPlateSize:0},{worldContinents:100},{worldPlateUplift:201}])
  assert.throws(()=>procedural.normalize({mode:'world',...v}));
});
test('plate convergence raises mountains while divergence and shear are present',()=>{
 const p=world.settings({seed:42,worldTectonics:true}),flat={...p,worldPlateUplift:0};
 let collisions=0,rifts=0,raised=0,shear=0;
 for(let x=-8;x<8;x+=.12)for(let z=-8;z<8;z+=.12){
  const a=tect.sample(x,z,p),b=tect.sample(x,z,flat);
  if(a.convergence>.3){collisions++;if(a.bed>b.bed+.05)raised++;}
  if(a.divergence>.3)rifts++;if(a.shear>.3)shear++;
  assert.ok([a.bed,a.land,a.convergence,a.divergence,a.shear].every(Number.isFinite));
 }
 assert.ok(collisions>0&&rifts>0&&raised>0&&shear>0);
});
test('tectonic tiles share boundaries and regenerate independently of order',()=>{
 const p=world.settings({seed:42,worldTectonics:true,worldResolution:8,worldTrees:0});
 const a=world.makeTile(-1,2,p),b=world.makeTile(0,2,p),again=world.makeTile(-1,2,p);
 assert.deepEqual(a.positions,again.positions);
 for(let j=0;j<=8;j++){
  const i=j*9+8,k=j*9;
  assert.equal(a.positions[i*3+1],b.positions[k*3+1]);
  assert.equal(a.terrainBed[i],b.terrainBed[k]);
  assert.deepEqual(a.normals.slice(i*3,i*3+3),b.normals.slice(k*3,k*3+3));
 }
 const field=tect.createField(42);
 for(let i=0;i<5000;i++)field.nearest(i*2.1,-i*1.9);
 assert.ok(field.cache.size<=4096);
});
