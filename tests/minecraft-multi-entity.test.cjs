const test=require("node:test"),assert=require("node:assert/strict"),java=require("../engine/minecraft-java-extractor.js"),mc=require("../engine/minecraft-ui-importer.js"),model=require("../engine/tokie-model-preview.js");
test("SCALE keys preserve multipliers, old key compatibility and interpolation",()=>{
 const def={name:"TEST",duration:1,loop:false,channels:[{part:"tongue",target:"SCALE",keys:[{time:0,value:[1,1,0],ease:"LINEAR"},{time:1,value:[1,1,2],ease:"LINEAR"}]}]};
 const motion=model.normalizeEntityMotion(java.toMotion(def));assert.deepEqual(model.sampleEntityMotion(motion,.5)[0].scale,[1,1,1]);assert.deepEqual(model.sampleEntityMotion(motion,1)[0].scale,[1,1,2]);
 const k={time:0,rotation:[0,0,0],translation:[0,0,0],easing:"linear"};assert.equal(model.editEntityMotion(model.newEntityMotion(),"head",k).tracks[0].keys[0].scale,undefined);
 assert.throws(()=>model.editEntityMotion(model.newEntityMotion(),"head",{...k,scale:[1,1,17]}));
});
test("explicit texture to class registry does not guess for overlays or babies",()=>{
 assert.deepEqual(mc.javaModelForTexture("assets/minecraft/textures/entity/bat/bat.png"),["net/minecraft/client/model/ambient/BatModel.class"]);
 assert.deepEqual(mc.javaModelForTexture("assets/minecraft/textures/entity/frog/frog_cold.png"),mc.javaModelForTexture("assets/minecraft/textures/entity/frog/frog_warm.png"));
 for(const path of ["assets/minecraft/textures/entity/sniffer/snifflet.png","assets/minecraft/textures/entity/warden/warden_heart.png","assets/other/textures/entity/bat/bat.png"])assert.deepEqual(mc.javaModelForTexture(path),[]);
});
test("optional actual named JAR regression",{skip:!process.env.TOKIE_TEST_MINECRAFT_JAR},()=>{
 const {execFileSync}=require("node:child_process"),jar=require("node:path").resolve(process.env.TOKIE_TEST_MINECRAFT_JAR),read=p=>execFileSync("unzip",["-p",jar,p],{maxBuffer:2*1024*1024});
 for(const [texture,count,animation,expected] of [["bat/bat",9,"Bat",2],["allay/allay",7,null,0],["frog/frog_temperate",16,"Frog",6],["sniffer/sniffer",13,"Sniffer",9]]){
  const png="assets/minecraft/textures/entity/"+texture+".png",shape=mc.entityModel(java.readModel(read(mc.javaModelForTexture(png)[0])));
  assert.equal(shape.parts.length,count);assert.equal(model.entityParts(mc.entityGLB(shape,read(png))).length,count);
  if(animation){const motions=java.readAnimations(read("net/minecraft/client/animation/definitions/"+animation+"Animation.class"));assert.equal(motions.length,expected);for(const motion of motions)model.entityMotionForParts(motion,shape.parts.map(p=>p.name));}
 }
});
