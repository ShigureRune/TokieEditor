const {test}=require("node:test");
const assert=require("node:assert/strict");
const {compositeFragments}=require("../engine/renderer/transparent-fragments.js");
test("intersecting surfaces change order per pixel",()=>{
 const red={depth:2,color:[1,0,0,.5]},green={depth:1,color:[0,1,0,.5]};
 assert.deepEqual(compositeFragments([red,green]),[1/3,2/3,0,.75]);
 assert.deepEqual(compositeFragments([{...red,depth:1},{...green,depth:2}]),[2/3,1/3,0,.75]);
});
test("depth layer overflow is reported",()=>{
 assert.equal(compositeFragments(Array(9).fill({depth:1,color:[1,1,1,.5]})),null);
});
test("invalid fragments are rejected",()=>{
 assert.throws(()=>compositeFragments([{depth:NaN,color:[1,1,1,1]}]));
});
