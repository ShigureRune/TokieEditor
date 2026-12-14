const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path"),vm=require("node:vm");
const context={};vm.runInNewContext(fs.readFileSync(path.join(__dirname,"../engine/renderer/lighting.js"),"utf8"),context);
const L=context.TokieRendererLighting;
const light=(id,type="spot",gain=1)=>({gain,range:100,shadow:{id,type,strength:1,range:100}});
const ids=(lights,casters)=>Array.from(L.selectShadows(lights,casters),s=>s.id);
test("three compatible shadow sources are ranked and bounded",()=>{
 assert.deepEqual(ids([light(1,"spot",.2),light(2),light(3,"directional",.8),light(4,"spot",.4)],[{shadowScope:[1,2,3,4]}]),[2,3,4]);
});
test("independent caster scopes never share a native shadow pass",()=>{
 const sources=[light(1),light(2,"spot",.9),light(3,"spot",.8)];
 const casters=[{shadowScope:[1,3]},{shadowScope:[2]}];
 assert.deepEqual(ids(sources,casters),[1,3]);
 assert.deepEqual(ids(sources,[...casters,{shadowScope:[3],shadowCaster:false}]),[1,3]);
 assert.deepEqual(ids(sources,[...casters,{shadowScope:[3],emitter:true}]),[1,3]);
});
test("point shadow budget permits only one cube plus two planar maps",()=>{
 assert.deepEqual(ids([light(1,"point"),light(2,"point"),light(3),light(4),light(5)]),[1,3,4]);
 assert.deepEqual(ids([light(1),light(1),light(2)]),[1,2]);
});
test("single shadow and multi-shadow settings are backward compatible",()=>{
 const a=light(1).shadow,b=light(2).shadow;
 assert.equal(L.selectedShadowFor([a,b],2),b);
 assert.equal(L.selectedShadowFor(a,1),a);
 assert.equal(L.selectedShadowFor([a],2),null);
 assert.equal(L.selectedShadowFor(a,undefined),null);
});
