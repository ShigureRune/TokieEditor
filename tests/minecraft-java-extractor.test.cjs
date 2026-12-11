const test=require("node:test"),assert=require("node:assert/strict"),java=require("../engine/minecraft-java-extractor.js"),mc=require("../engine/minecraft-ui-importer.js"),model=require("../engine/tokie-model-preview.js");
test("independent Java channels bake to editable keys, preserving source times and rotation order",()=>{
 const def={name:"EXAMPLE",duration:2,loop:false,channels:[{part:"head",target:"ROTATION",keys:[{time:0,value:[0,0,0],ease:"LINEAR"},{time:2,value:[200,0,0],ease:"CATMULLROM"}]},{part:"head",target:"POSITION",keys:[{time:1,value:[2,0,0],ease:"LINEAR"},{time:2,value:[4,0,0],ease:"LINEAR"}]}]};
 const motion=model.normalizeEntityMotion(java.toMotion(def));assert.equal(motion.order,"ZYX");assert.equal(motion.tracks[0].keys.find(k=>k.time===1).rotation[0],100);assert.equal(model.sampleEntityMotion(motion,2)[0].rotation[0],200);assert.equal(model.sampleEntityMotion(motion,2)[0].translation[0],4);
});
test("zero-depth cuboid retains two nondegenerate atlas faces",()=>{
 const shape={schema:"tokie-entity-model/1",textureSize:[32,32],parts:[{name:"fin",pivot:[0,0,0],cubes:[{from:[0,0,0],size:[8,8,0],uv:[0,0],mirror:true}]}]};
 const c=mc.entityModel(shape).parts[0].cubes[0],g=mc.entityCube(c,[32,32]);assert.equal(g.position.length,36);assert.ok(g.uv.every(v=>v>=0&&v<=1));assert.throws(()=>mc.entityModel({...shape,parts:[{...shape.parts[0],cubes:[{...c,size:[0,8,0]}]}]}));
});
test("class parser rejects nonclass and unsupported tokens",()=>{assert.throws(()=>java.readAnimations(new Uint8Array(100)));assert.throws(()=>java.animationDefinitions([{op:177}]));});
