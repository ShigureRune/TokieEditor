const test=require("node:test"),assert=require("node:assert/strict");
const field=require("../engine/tokie-weather-field.js"),lights=require("../engine/tokie-lights.js");
test("saturation and lifted parcels depend on temperature, moisture and lift",()=>{
 assert.ok(field.saturation(25,1013)>field.saturation(10,1013));
 assert.ok(field.saturation(20,900)>field.saturation(20,1013));
 assert.equal(field.parcel(5,20,1013,500),null);
 assert.equal(field.parcel(20,20,1013,0),null);
 const c=field.parcel(10,20,1013,2500);
 assert.ok(c&&c.base>500&&c.base<2000&&c.depth>0&&c.liquid>0);
 assert.equal(field.parcel(20,20,1013,500).base,0);
 assert.equal(field.parcel(10,35,1013,1000),null);
});
test("weather creates optional clouds with temperature from the nearest higher layer",()=>{
 const weather=lights.createSky("weather",{skyWeatherCondensation:true,skyWeatherCloudCount:2});
 const rows=[{id:1,layer:2,item:weather},
  {id:2,layer:3,item:lights.createSky("temperature",{skyTemperature:12,enabled:false})},
  {id:3,layer:4,item:lights.createSky("temperature",{skyTemperature:17})}];
 const expanded=lights.expandSkyCondensation(rows);
 assert.equal(expanded.length,4);
 const cloud=expanded.find(r=>r.weatherCondensation);
 assert.equal(cloud.weatherCondensation.temperature,17);
 assert.equal(cloud.item.props.skyCloudCount,2);
 assert.equal(lights.expandSkyCondensation([{...rows[0],item:lights.createSky("weather")}]).length,1);
 assert.throws(()=>lights.createSky("weather",{skyWeatherCloudCount:1.5}));
});
test("condensation changes cloud geometry, suppresses dry clouds and follows wind",()=>{
 const props=lights.createSky("weather",{skyWeatherCondensation:true,skyWeatherVapor:20,
  skyWeatherVaporVariation:0,skyWeatherUpdraft:1,skyWeatherUpdraftVariation:0,skyWeatherCloudAge:500,
  skyWeatherPressureVariation:0,skyWeatherWindSpeed:2,skyWeatherTimeScale:1}).props;
 const row={weatherCondensation:{props,temperature:20}};
 const cloud=lights.createSky("cloud",{skyCloudX:0,skyCloudZ:0}).props;
 const wet=field.condensedCloud(row,cloud,2);
 assert.ok(wet.skyCloudDensity>0&&wet.skyCloudThickness>0&&wet._condensation);
 assert.ok(wet.skyCloudX>0);assert.equal(wet.skyCloudWind,0);
 const dry=field.condensedCloud({weatherCondensation:{props:{...props,skyWeatherVapor:0},temperature:20}},cloud,2);
 assert.equal(dry.skyCloudDensity,0);
});

test("weather cloud cycles repeat with deterministic phases and respond to humidity",()=>{
 const props=lights.createSky("weather",{skyWeatherCondensation:true,skyWeatherCloudCycles:true,
  skyWeatherVapor:20,skyWeatherVaporVariation:0,skyWeatherUpdraft:2,
  skyWeatherUpdraftVariation:0,skyWeatherPressureVariation:0,skyWeatherWindSpeed:0,
  skyWeatherTimeScale:1,skyWeatherCloudAge:0,skyWeatherLiftDuration:1800}).props;
 const cloud=lights.createSky("cloud",{skyCloudX:0,skyCloudZ:0}).props;
 const render=(time,settings=props)=>field.condensedCloud({weatherCondensation:{props:settings,temperature:20}},cloud,time);
 const samples=Array.from({length:18},(_,i)=>render(i*100));
 assert.ok(samples.some(p=>p.skyCloudDensity>0));
 assert.ok(samples.some(p=>p.skyCloudDensity===0));
 for(const t of [0,250,900,1500]){
  const a=render(t),b=render(t+1800);
  assert.ok(Math.abs(a.skyCloudDensity-b.skyCloudDensity)<1e-7);
  assert.deepEqual(a,render(t));
 }
 assert.equal(render(900,{...props,skyWeatherVapor:0}).skyCloudDensity,0);
 assert.equal(render(3600,{...props,skyWeatherLiftDuration:0}).skyCloudDensity,0);
 assert.equal(lights.createSky("weather").props.skyWeatherCloudCycles,false);
});
