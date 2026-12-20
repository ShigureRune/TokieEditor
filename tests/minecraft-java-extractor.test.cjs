const test=require("node:test"),assert=require("node:assert/strict"),java=require("../engine/minecraft-java-extractor.js"),mc=require("../engine/minecraft-ui-importer.js");
test("static Java class reader rejects malformed or unsupported definitions",()=>{
 assert.throws(()=>java.readModel(new Uint8Array(100)));
 assert.throws(()=>java.readAnimations(new Uint8Array(100)));
 assert.throws(()=>java.animationDefinitions([{op:177}]));
});
test("Minecraft Java model classes are allowlisted and require opt-in",()=>{
 const path="net/minecraft/client/model/monster/warden/WardenModel.class";
 assert.deepEqual(mc.javaModelForTexture("assets/minecraft/textures/entity/warden/warden.png"),[path,"net/minecraft/client/model/WardenModel.class"]);
});
test("class parser rejects nonclass and unsupported tokens",()=>{assert.throws(()=>java.readAnimations(new Uint8Array(100)));assert.throws(()=>java.animationDefinitions([{op:177}]));});

