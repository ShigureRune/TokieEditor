const test=require("node:test"),assert=require("node:assert/strict");
const field=require("../engine/tokie-weather-field.js"),lights=require("../engine/tokie-lights.js");
const cumulus=require("../engine/tokie-cumulus.js");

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

test("lifting has a stable base, then the same column evaporates from below",()=>{
 const at=t=>field.entrainingParcel(12,20,1013,4,Math.min(500,t),Math.max(0,t-500),{mixing:.48});
 assert.equal(at(100),null);
 const first=at(200),peak=at(500),decay=at(550);
 assert.ok(first.depth<peak.depth&&first.liquid<peak.liquid);
 assert.equal(first.base,peak.base);
 assert.equal(decay.base,peak.base);
 assert.equal(decay.depth,peak.depth);
 assert.ok(decay.weights[2]===0&&peak.weights[2]>0&&decay.weights[8]>0);
 assert.equal(at(700),null);
 assert.deepEqual(peak,at(500));
});

test("even a short, humid cycle clears across the wrap and replays identically",()=>{
 const props=lights.createSky("weather",{skyWeatherPhysicalClouds:true,skyWeatherCondensation:true,
  skyWeatherCloudCycles:true,skyWeatherCloudAge:0,skyWeatherVapor:20,skyWeatherVaporVariation:0,
  skyWeatherLiftDuration:100,skyWeatherUpdraft:3,skyWeatherUpdraftVariation:0,
  skyWeatherPressureVariation:0,skyWeatherTimeScale:1,skyWeatherWindSpeed:0}).props;
 const p=lights.createSky("cloud",{skyCloudX:0,skyCloudZ:0}).props;
 const boundary=100*(1-field.noise(0,0,props.skyWeatherSeed+3181));
 const at=t=>field.condensedCloud({weatherCondensation:{props,temperature:20}},p,t+boundary+100);
 assert.equal(at(-.001).skyCloudDensity,0);
 assert.equal(at(.001).skyCloudDensity,0);
 assert.ok(at(60).skyCloudDensity>20);
 assert.ok(Math.abs(at(60).skyCloudDensity-at(160).skyCloudDensity)<1e-6);
});

test("camera and shadow rays both use cloud water, including after a seek",()=>{
 const p={...lights.createSky("cloud",{skyCloudMode:"single",skyCloudX:0,skyCloudWind:0,
  skyCloudBase:1000,skyCloudZ:-100000}).props,_condensation:true};
 const wet={...p,_cloudWater:Array(17).fill(1)},dry={...p,_cloudWater:Array(17).fill(0)};
 const render=v=>cumulus.raster(v,0,[0,0,0],[[1,0,0],[0,1,0],[0,0,-1]],80,120,80,120,80,[0,-1,0]);
 const first=render(wet);
 assert.ok(first.some((v,i)=>i%4===3&&v>30));
 assert.ok(!render(dry).some(Boolean));
 assert.deepEqual(render(wet),first);
 const shadow=v=>cumulus.shadowSampler([{p:v,t:0}]);
 const a=shadow(wet),b=shadow(dry);
 let darkest=1;
 for(let x=-20000;x<=20000;x+=5000){
  const point=[x,0,-100000],direction=[0,-1,0];
  darkest=Math.min(darkest,a(point,direction));
  assert.equal(b(point,direction),1);
 }
 assert.ok(darkest<.95);
});

test("weather keys use the sampled profile and support explicit opt-out",()=>{
 const item=lights.createSky("weather",{skyWeatherCondensation:true,skyWeatherPhysicalClouds:true},[
  {field:"skyWeatherEntrainment",time:2,value:1.8,ease:"linear"},
  {field:"skyWeatherLapseRate",time:2,value:8.5,ease:"linear"},
  {field:"skyWeatherPhysicalClouds",time:2,value:false,ease:"hold"}]);
 const p=lights.sample(item,1).props;
 assert.equal(p.skyWeatherLapseRate,7.5);
 assert.equal(p.skyWeatherEntrainment,1.3);
 assert.equal(p.skyWeatherPhysicalClouds,true);
 assert.equal(lights.sample(item,2).props.skyWeatherPhysicalClouds,false);
});
