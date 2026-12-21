const test=require("node:test"),assert=require("node:assert/strict");
const M=require("../engine/tokie-materials.js"),F=require("../engine/tokie-caption-forest.js");
test("forest settings round trip and reject incompatible captions",()=>{
 const p=M.commandMaterial({captionForest:true,captionForestDensity:75,captionForestSeed:17},"text");
 assert.equal(M.normalize(JSON.parse(JSON.stringify(p))).captionForestDensity,75);
 assert.throws(()=>M.commandMaterial({captionForest:true},"image"));
 assert.throws(()=>M.normalize({captionForest:true,text3D:true}));
 assert.throws(()=>M.normalize({captionForest:true,captionProcedural:true}));
 assert.throws(()=>M.normalize({captionForestSeed:1.5}));
 assert.throws(()=>M.normalize({captionForestDensity:101}));
});
test("forest placement is repeatable",()=>{
 const a=F.random(17),b=F.random(17),c=F.random(18);
 const values=Array.from({length:8},a);
 assert.deepEqual(values,Array.from({length:8},b));
 assert.notDeepEqual(values,Array.from({length:8},c));
});
