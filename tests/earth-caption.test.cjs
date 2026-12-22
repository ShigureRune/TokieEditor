const test=require("node:test"),assert=require("node:assert/strict"),m=require("../engine/tokie-materials.js");
test("earth caption settings round trip and reject incompatible modes",()=>{
 const p=m.commandMaterial({captionEarth:true,captionEarthSeed:42,captionEarthCloud:25},"text");
 assert.equal(m.normalize(JSON.parse(JSON.stringify(p))).captionEarth,true);
 assert.throws(()=>m.normalize({captionEarth:true,captionForest:true}));
 assert.throws(()=>m.normalize({captionEarth:true,captionEarthSeed:1.5}));
 assert.throws(()=>m.normalize({captionEarth:true,captionEarthPitch:100}));
});
