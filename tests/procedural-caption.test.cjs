const test=require("node:test"),assert=require("node:assert/strict");
const surface=require("../engine/tokie-procedural-surface.js"),materials=require("../engine/tokie-materials.js");
test("procedural caption settings validate and survive material commands",()=>{
 const p=materials.commandMaterial({captionProcedural:true,captionProceduralScale:2,captionProceduralSpeed:1},"text");
 assert.equal(p.captionProcedural,true);assert.equal(p.captionProceduralSource,surface.defaultSource);
 assert.equal(materials.normalize(JSON.parse(JSON.stringify(p))).captionProceduralScale,2);
 assert.throws(()=>materials.commandMaterial({captionProcedural:true},"image"));
 assert.throws(()=>materials.normalize({captionProceduralSource:"vec3 material(vec3 p,float t){for(;;){} return p;}"}));
 assert.throws(()=>materials.normalize({captionProceduralSource:"vec3 bad(vec3 p,float t){return p;}"}));
 assert.throws(()=>materials.normalize({captionProceduralSeed:1.5}));
 assert.match(surface.namespaced(surface.defaultSource),/tokieProc_material/);
 assert.match(surface.namespaced(surface.defaultSource),/tokieProc_stoneFbm/);
});

test("all caption samples have a material entry point and distinct sources",()=>{
 const sources=Object.values(surface.sourcePresets);
 assert.equal(new Set(sources).size,3);
 for(const source of sources)assert.equal(surface.validateSource(source),source);
});
