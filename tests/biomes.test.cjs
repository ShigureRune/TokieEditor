const test=require("node:test"),assert=require("node:assert/strict");
const biome=require("../engine/tokie-biomes.js"),world=require("../engine/tokie-world-terrain.js"),
 weather=require("../engine/tokie-weather-field.js"),lights=require("../engine/tokie-lights.js");

test("biomes cover hot, wet, cold and alpine conditions with continuous weights",()=>{
 for(const [temperature,moisture,elevation,name] of [[32,.1,0,"desert"],[28,.9,0,"tropical"],
  [17,.9,0,"temperate"],[7,.8,0,"boreal"],[-12,.6,0,"tundra"],[1,.7,4000,"alpine"]]){
  const b=biome.classify({temperature,moisture,elevation});assert.equal(b.name,name);
  assert.ok(Math.abs(Object.values(b.weights).reduce((a,v)=>a+v,0)-1)<1e-9);
  assert.ok(b.trees>=0&&b.trees<=1);
 }
 const a=biome.classify({temperature:17,moisture:.55}),b=biome.classify({temperature:17,moisture:.55001});
 assert.ok(Math.abs(a.trees-b.trees)<.001);
});

test("latitude, altitude and vapor influence terrain climate deterministically",()=>{
 const warm=biome.climate(0,0,.5,10,0),cold=biome.climate(0,0,.5,10,75),high=biome.climate(0,2000,.5,10,0);
 assert.ok(warm.temperature>cold.temperature&&warm.temperature>high.temperature);
 assert.ok(biome.climate(0,0,.5,25,0).moisture>biome.climate(0,0,.5,2,0).moisture);
 const p=world.settings({seed:42,worldBiomes:true,biomeWeather:true,biomeLatitude:35,biomeVapor:12,biomeScale:50000});
 let land;
 for(let x=-20;x<=20&&!land;x++)for(let z=-20;z<=20&&!land;z++){
  const s=world.surface(x*1000,z*1000,p);if(!s.water)land={x:x*1000,z:z*1000,s};
 }
 assert.ok(land?.s.biomeClimate);
 const v=weather.vaporWorld(land.x/100,land.z/100,p.biomeSeed,p.biomeVapor,p.biomeVariation,p.biomeScale);
 assert.deepEqual(land.s.biomeClimate,biome.climate(land.z/100,land.s.height/100,land.s.moisture,v,35,65));
});

test("biome terrain tiles are deterministic, optional and validated",()=>{
 const p=world.settings({seed:42,worldResolution:8,worldTrees:0,worldBiomes:true,biomeLatitude:70});
 const a=world.makeTile(0,0,p),b=world.makeTile(0,0,p),old=world.makeTile(0,0,{...p,worldBiomes:false});
 assert.deepEqual(a.colors,b.colors);assert.notDeepEqual(a.colors,old.colors);
 assert.deepEqual(a.positions,old.positions);
 assert.throws(()=>world.settings({worldBiomes:"yes"}));
 assert.throws(()=>lights.createSky("environment",{envBiomeWeatherWeight:101}));
 const sky=lights.createSky("environment",{envBiomesEnabled:true,envBiomeWeatherWeight:80});
 assert.deepEqual(lights.create(sky.lightType,JSON.parse(JSON.stringify(sky.props)),sky.keys),sky);
});
