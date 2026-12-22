const test=require("node:test"),assert=require("node:assert/strict");
const field=require("../engine/tokie-weather-field.js"),lights=require("../engine/tokie-lights.js");

test("saturation adjustment conserves water and latent heat",()=>{
 const dry=field.equilibrate(3,20,0,1013);
 assert.ok(Math.abs(dry.temperature-20)<.001&&dry.liquid===0);
 const wet=field.equilibrate(20,15,0,1013);
 assert.ok(wet.liquid>0&&wet.temperature>15);
 assert.ok(Math.abs(wet.vapor+wet.liquid-20)<1e-9);
 assert.ok(Math.abs(wet.temperature-2.5*wet.liquid-15)<.001);
});

test("rising moist air condenses, entrainment weakens it, and mixing dissipates it",()=>{
 const solve=(q,m,decay=0)=>field.entrainingParcel(q,20,1013,2,1000,decay,{mixing:m});
 assert.equal(solve(0,.8),null);
 assert.equal(field.entrainingParcel(10,20,1013,0,1000,0),null);
 const clear=solve(10,0),mixed=solve(10,.8);
 assert.ok(clear&&mixed&&mixed.liquid<clear.liquid&&mixed.depth<clear.depth);
 assert.equal(solve(10,.8,600),null);
 assert.deepEqual(mixed,solve(10,.8));
});

test("physical weather is opt-in, serializable and evaluated at deterministic times",()=>{
 const item=lights.createSky("weather",{skyWeatherCondensation:true,skyWeatherPhysicalClouds:true,
  skyWeatherCloudCycles:true,skyWeatherVapor:18,skyWeatherVaporVariation:0,
  skyWeatherUpdraft:3,skyWeatherUpdraftVariation:0,skyWeatherPressureVariation:0,
  skyWeatherWindSpeed:0,skyWeatherTimeScale:1});
 assert.equal(lights.createSky("weather").props.skyWeatherPhysicalClouds,false);
 assert.deepEqual(lights.create(item.lightType,JSON.parse(JSON.stringify(item.props)),item.keys),item);
 assert.throws(()=>lights.createSky("weather",{skyWeatherEntrainment:6}));
 const cloud=lights.createSky("cloud").props,row={weatherCondensation:{props:item.props,temperature:20}};
 const at=t=>field.condensedCloud(row,cloud,t);
 const samples=Array.from({length:37},(_,i)=>at(i*50));
 assert.ok(samples.some(p=>p.skyCloudDensity>0));
 assert.ok(samples.some(p=>p.skyCloudDensity===0));
 assert.deepEqual(at(500),at(500));
 assert.equal(field.condensedCloud({weatherCondensation:{props:{...item.props,skyWeatherVapor:0},temperature:20}},cloud,500).skyCloudDensity,0);
});
