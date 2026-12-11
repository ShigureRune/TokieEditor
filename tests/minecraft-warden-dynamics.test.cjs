const test=require("node:test"),assert=require("node:assert/strict"),model=require("../engine/tokie-model-preview.js"),mc=require("../engine/minecraft-ui-importer.js");
test("Warden deterministic movement, glow, validation and fixed priority",()=>{
 const input={walk:1,idle:false,yaw:30,pitch:10,tendril:1,anger:1},a=model.wardenFrame(input,0);
 assert.deepEqual(a,model.wardenFrame(input,0));const get=p=>a.motion.find(x=>x.part===p).rotation;
 assert.equal(get("left_leg")[0],-get("right_leg")[0]);assert.equal(Math.round(get("head")[1]),-30);
 assert.equal(a.lights.heart,1);assert.equal(a.lights.spot1,.25);assert.equal(a.lights.spot2,0);
 assert.ok(Object.values(model.wardenFrame({glow:false},1).lights).every(x=>x===0));assert.throws(()=>model.normalizeWarden({anger:2}));
 const fixed={part:"head",rotation:[45,0,0],translation:[0,0,0]};
 assert.deepEqual(model.combineWardenMotion(a.motion,[fixed]).filter(x=>x.part==="head"),[fixed]);
});
test("Warden GLB embeds unlit layer geometry",()=>{
 const png=Buffer.alloc(33);Buffer.from([137,80,78,71,13,10,26,10]).copy(png);png.writeUInt32BE(13,8);png.write("IHDR",12);png.writeUInt32BE(32,16);png.writeUInt32BE(32,20);
 const shape={schema:"tokie-entity-model/1",textureSize:[32,32],parts:[{name:"head",pivot:[0,0,0],cubes:[{from:[0,0,0],size:[4,4,4],uv:[0,0]}]}]};
 const doc=model.validate(mc.entityGLB(shape,png,{bio:png,spot1:png,spot2:png,heart:png,tendril:png}));
 assert.equal(doc.images.length,6);assert.equal(doc.nodes.length,1);assert.equal(doc.meshes[0].primitives.length,4);
 assert.deepEqual(doc.meshes[0].primitives[0].attributes,doc.meshes[0].primitives[1].attributes);
 assert.ok(doc.materials.slice(1).every(m=>m.extensions.KHR_materials_unlit&&m.alphaMode==="BLEND"));
});
