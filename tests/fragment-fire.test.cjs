const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const model=require('../engine/tokie-model-preview.js'),filters=require('../engine/visual-filters.js');
const p={...filters.defaults('meshShatter'),duration:2,hold:15,fragmentFire:1,fireStrength:1,fireSize:3};
const three=async()=>import('data:text/javascript;base64,'+Buffer.from(fs.readFileSync(path.join(__dirname,'../engine/vendor/three-r170/build/three.module.min.js'))).toString('base64'));
test('fire follows actual 3D fragments deterministically and releases resources',async()=>{
 const T=await three(),pivot=new T.Group(),geo=new T.BoxGeometry(20,20,20),mat=new T.MeshBasicMaterial(),source=new T.Mesh(geo,mat);pivot.add(source);
 const effect=model.buildMeshShatter(T,pivot,source,8,1);assert.ok(effect);
 effect.update(p,0);let sprites=effect.group.children.filter(o=>o.isSprite);assert.equal(sprites.length,effect.fragments.length);assert.ok(sprites.every(o=>!o.visible));
 effect.update(p,1);const snapshot=sprites.map(o=>[...o.position.toArray(),...o.scale.toArray(),o.material.opacity]);
 assert.ok(sprites.every(o=>o.visible));for(let i=0;i<sprites.length;i++)assert.equal(sprites[i].position.x,effect.fragments[i].fragment.position.x);
 effect.update(p,.5);effect.update(p,1);assert.deepEqual(sprites.map(o=>[...o.position.toArray(),...o.scale.toArray(),o.material.opacity]),snapshot);
 effect.update({...p,fragmentFire:0},1);assert.ok(sprites.every(o=>!o.visible));effect.dispose();assert.equal(pivot.children.length,1);geo.dispose();mat.dispose();
});
test('fire settings validate in visual chains and reject invalid values',()=>{
 filters.validateChain([{type:'meshShatter',value:p}]);
 for(const bad of [{fragmentFire:2},{fragmentFire:.5},{fireSize:0},{fireStrength:3}])assert.throws(()=>filters.validateChain([{type:'meshShatter',value:{...p,...bad}}]));
});
