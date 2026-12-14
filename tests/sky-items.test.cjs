const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs");
const L=require("../engine/tokie-lights.js");
test("Sky maps to compatible light payloads, without a schema change",()=>{
 for(const [type,lightType,mode] of [["sun","directional","directionalMode"],["moon","directional","directionalMode"],["stars","ambient","ambientMode"],["fog","fog",null]]){
  const item=L.createSky(type);
  assert.equal(item.lightType,lightType);assert.equal(L.skyType(item),type);
  assert.deepEqual(L.create(item.lightType,item.props,item.keys||[]),item);
  if(mode)assert.equal(item.props[mode],type);
  assert.equal(L.editorLabel(item),L.skyTypes[type]);
 }
 assert.equal(L.createSky("fog").props.fogMode,"volume");
 assert.throws(()=>L.createSky("invalid"));assert.throws(()=>L.createSky("sun",{directionalMode:"moon"}));
});
test("normal lights and Sky use separate inspector choices; legacy animation survives",()=>{
 const normal=L.create("directional",{},[{time:2,field:"directionalMode",value:"moon",ease:"hold"}]);
 assert.equal(L.skyType(normal),null);assert.equal(L.skyType(L.sample(normal,2)),"moon");
 assert.ok(!Object.hasOwn(L.editorTypes(normal),"fog"));
 const sun=L.createSky("sun",{intensity:42},[{time:1,field:"intensity",value:50,ease:"linear"}]);
 const stars=L.switchEditorType(sun,"ambient"),fog=L.switchEditorType(stars,"fog"),again=L.switchEditorType(fog,"directional");
 assert.equal(L.skyType(stars),"stars");assert.equal(L.skyType(fog),"fog");assert.equal(L.skyType(again),"sun");
 assert.equal(again.props.intensity,42);assert.deepEqual(again.keys,sun.keys);
 assert.throws(()=>L.switchEditorType(normal,"fog"));assert.throws(()=>L.switchEditorType(sun,"point"));
});
test("desktop, mobile, inspector and JSON paths share the compatible model",()=>{
 const h=fs.readFileSync("index.html","utf8");
 for(const marker of ['id="tlSky"','["tlSky","Skyアイテム"]','by("tlSky").disabled=by("tlLight").disabled','id="skyChoice"','TokieLights.switchEditorType(lightSettings(c)','"Sky設定"','cmd.addSkies','TokieLights.createSky(item.sky.skyType','EnvironmentParticles.createSkyParticle(item.sky.skyType'])assert.ok(h.includes(marker),marker);
});

const vm=require("node:vm");
const P=vm.runInNewContext(fs.readFileSync("engine/environment-particles.js","utf8")+"\nEnvironmentParticles");
test("weather and environment migrate without changing particle data",()=>{
 const expected={localFog:"fog",mist:"mist",rain:"rain",snow:"snow",lightning:"lightning",leaves:"leaves",petals:"petals",fireflies:"fireflies",dust:"dust",blackHole:"blackHole"};
 for(const [type,id] of Object.entries(expected)){
  assert.equal(P.skyParticleId(type),id);
  assert.deepEqual(P.createSkyParticle(type),P.normalize({type:id}));
  assert.ok(P.isSkyParticle(id));assert.equal(P.isSkyExclusiveParticle(id),id!=="lightning");
 }
 for(const type of ["smoke","flame","stars","sparkle","lightPillar","minecraftBillboard","shatter3d"])assert.equal(P.isSkyParticle(type),false);
 assert.throws(()=>P.createSkyParticle("unknown"));assert.throws(()=>P.createSkyParticle("rain",{type:"snow"}));
 assert.equal(P.createSkyParticle("localFog").fogVolume,1);
});
test("Sky environment and effect library filtering keeps lightning shared",()=>{
 const h=fs.readFileSync("index.html","utf8");
 const source=h.slice(h.indexOf("function inspectorLibraryModes("),h.indexOf("function libraryEntry("));
 const modes=new Function("EnvironmentParticles","libraryModes","ymDocument","effectsPreferredMode",source+"\nreturn inspectorLibraryModes;")(P,()=>["replace","source"],false,"replace");
 const entry=id=>({kind:"particle",id}),ordinary={kind:"particle",particle:{type:"flame"}},sky={kind:"particle",particle:{type:"rain"}};
 assert.deepEqual(modes(entry("rain"),ordinary),[]);assert.deepEqual(modes(entry("rain"),sky),["replace"]);
 assert.deepEqual(modes(entry("flame"),sky),[]);assert.deepEqual(modes(entry("lightning"),ordinary),["replace"]);
 for(const marker of ['id="skyDialogTitle"','Sky環境設定','EnvironmentParticles.isSkyExclusiveParticle(option.value)','Sky粒子のキー','skyAfterAdd=()=>'])assert.ok(h.includes(marker),marker);
});
