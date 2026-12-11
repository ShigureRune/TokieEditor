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

function animationTokens(duration,time){
 const ref=(op,owner,name,desc="")=>({op,ref:{owner:"x/"+owner,name,desc}}),n=val=>({op:18,val}),x=op=>({op}),cl=(op,name)=>({op,val:"x/"+name});
 return [n(duration),ref(184,"AnimationDefinition$Builder","withLength"),n("head"),cl(187,"AnimationChannel"),x(89),ref(178,"AnimationChannel$Targets","SCALE"),n(1),cl(189,"Keyframe"),x(89),n(0),cl(187,"Keyframe"),x(89),n(time),n(1),n(1),n(1),ref(184,"KeyframeAnimations","scaleVec","(DDD)Lorg/joml/Vector3f;"),ref(178,"AnimationChannel$Interpolations","LINEAR"),ref(183,"Keyframe","<init>","(FLorg/joml/Vector3fc;Lnet/minecraft/client/animation/AnimationChannel$Interpolation;)V"),x(83),ref(183,"AnimationChannel","<init>"),ref(182,"AnimationDefinition$Builder","addAnimation"),ref(182,"AnimationDefinition$Builder","build"),ref(179,"Demo","DEMO","Lnet/minecraft/client/animation/AnimationDefinition;"),x(177)];
}
test("zero duration static transform and rounded endpoint tolerance",()=>{
 const a=java.animationDefinitions(animationTokens(0,0))[0];assert.equal(a.duration,.01);assert.equal(a.channels[0].keys[0].time,0);
 const b=java.animationDefinitions(animationTokens(1.04167,1.0417))[0];assert.equal(b.channels[0].keys[0].time,1.04167);
 assert.throws(()=>java.animationDefinitions(animationTokens(1,1.01)));
});
