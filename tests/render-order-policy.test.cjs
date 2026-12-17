const test=require("node:test"),assert=require("node:assert/strict");
const {renderOrderMode,resolveRenderOrder,policyRows,depthRows}=require("../engine/tokie-spatial.js");
const items=[{id:1,layer:0,z:-10},{id:2,layer:1,z:10},{id:3,layer:2,z:10}];
const ids=(mode)=>policyRows(items,mode,c=>c.z).map(c=>c.id);
test("auto switches on camera placement and explicit settings override it",()=>{
 assert.equal(renderOrderMode(),"legacy");
 assert.equal(resolveRenderOrder("auto",false),"layer");
 assert.equal(resolveRenderOrder("auto",true),"depth");
 assert.equal(resolveRenderOrder("layer",true),"layer");
 assert.equal(resolveRenderOrder("depth",false),"depth");
 assert.throws(()=>renderOrderMode(null));assert.throws(()=>renderOrderMode("bad"));
});
test("layer priority ignores depth; depth priority uses upper track for ties",()=>{
 assert.deepEqual(ids("layer"),[3,2,1]);
 assert.deepEqual(ids("depth"),[1,3,2]);
 assert.deepEqual(depthRows(items,false,c=>c.z).map(c=>c.id),[1,2,3]);
 assert.throws(()=>policyRows(items,"depth",()=>NaN));
 assert.deepEqual(items.map(c=>c.id),[1,2,3]);
});
