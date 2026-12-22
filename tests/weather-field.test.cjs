const test=require("node:test"),assert=require("node:assert/strict");
const field=require("../engine/tokie-weather-field.js"),map=require("../engine/tokie-weather-map.js"),lights=require("../engine/tokie-lights.js");
const props=()=>lights.createSky("weather").props;
test("weather settings validate, persist and do not emit light",()=>{
 const item=lights.createSky("weather",{skyWeatherSeed:15,skyWeatherView:"wind"},[{time:1,field:"skyWeatherVapor",value:12,ease:"linear"}]);
 assert.equal(lights.skyType(item),"weather");assert.equal(item.props.intensity,0);
 assert.deepEqual(lights.create(item.lightType,JSON.parse(JSON.stringify(item.props)),item.keys),item);
 assert.throws(()=>lights.createSky("weather",{skyWeatherSeed:1.5}));
 assert.throws(()=>lights.createSky("weather",{skyWeatherContour:0}));
 assert.throws(()=>lights.createSky("weather",{skyWeatherView:"bad"}));
 assert.ok(!lights.keyFields("ambient").includes("skyWeatherSeed"));
});
test("pressure, wind and vapor are deterministic and seed dependent",()=>{
 const p=field.settings(props()),a=field.sample(.12,-.23,4,p),b=field.sample(.12,-.23,4,p);
 assert.deepEqual(a,b);assert.notEqual(a.pressure,field.pressure(.12,-.23,{...p,seed:13}));
 assert.ok(a.vapor>=0&&a.vapor<=30);assert.ok(Number.isFinite(a.wind.speed));
 assert.equal(field.wind(0,0,{...p,windSpeed:0}).speed,0);
 const calm=field.wind(.12,-.23,{...p,pressureVariation:0}),small=field.wind(.12,-.23,{...p,pressureVariation:.001});
 assert.ok(Math.hypot(small.x-calm.x,small.z-calm.z)<.01);
 assert.notEqual(field.vapor(.12,-.23,0,p),a.vapor);
});
test("uniform pressure gives background wind and reversible advection",()=>{
 const raw=props(),p={...raw,skyWeatherPressureVariation:0,skyWeatherWindSpeed:10,skyWeatherWindDirection:0,skyWeatherTimeScale:1};
 const s=field.settings(p),w=field.wind(0,0,s),a=field.advectWorld(0,0,2,p);
 assert.equal(w.x,10);assert.equal(w.z,0);assert.ok(Math.abs(a.x-20)<1e-8);assert.equal(a.z,0);
 const water=field.vapor(20/s.width,0,2,s),initial=field.vapor(0,0,0,s);
 assert.ok(Math.abs(water-initial)<1e-8);
});
test("grid approximates the same field and contours cross at the requested level",()=>{
 const s=field.settings(props()),g=field.grid(s,0),k=12+g.nx*8,x=12/(g.nx-1)-.5,z=8/(g.nz-1)-.5;
 assert.ok(Math.abs(g.press[k]-field.pressure(x,z,s))<1e-9);
 assert.ok(Math.abs(g.water[k]-field.vapor(x,z,0,s))<1e-9);
 const segments=[];
 map.contours({nx:2,nz:2,press:[0,2,0,2]},1,1,(...v)=>segments.push(v));
 assert.deepEqual(segments,[[.5,0,.5,1]]);
});
test("cloud wind is opt-in and uses the nearest higher weather layer",()=>{
 const cloud=lights.createSky("cloud",{skyCloudUseWeatherWind:true,skyCloudX:0,skyCloudZ:0}).props;
 const make=(id,layer,speed,enabled=true)=>({id,layer,item:lights.createSky("weather",{
  skyWeatherPressureVariation:0,skyWeatherWindSpeed:speed,skyWeatherTimeScale:1,enabled})});
 const row={layer:2},rows=[make(1,1,40),make(2,3,5,false),make(3,4,10),make(4,5,20)];
 const moved=field.cloudPosition(rows,row,cloud,2);
 assert.ok(Math.abs(moved.skyCloudX-2000)<1e-7);assert.equal(moved.skyCloudWind,0);
 assert.equal(field.cloudPosition([],row,cloud,2),cloud);
 const off={...cloud,skyCloudUseWeatherWind:false};
 assert.equal(field.cloudPosition(rows,row,off,2),off);
 const atmosphere=lights.createSky("atmosphere",{skyCloudEnabled:true,skyCloudUseWeatherWind:true});
 assert.equal(lights.expandSkyCloud({id:10,layer:2,item:atmosphere})[1].item.props.skyCloudUseWeatherWind,true);
});
