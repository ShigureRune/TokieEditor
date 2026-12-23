const test=require("node:test"),assert=require("node:assert/strict");
const field=require("../engine/tokie-weather-field.js"),lights=require("../engine/tokie-lights.js");
test("trade, westerly and polar easterly winds follow latitude in both hemispheres",()=>{
 for(const sign of [-1,1]){
  const trade=field.windBelts(sign*15,172,10),west=field.windBelts(sign*45,172,10),polar=field.windBelts(sign*75,172,10);
  assert.ok(trade.x<0&&west.x>0&&polar.x<0);
  assert.equal(trade.tropical,1);assert.equal(west.mid,1);assert.equal(polar.polar,1);
  assert.ok(west.z*sign<0&&polar.z*sign>0);
 }
});
test("season moves the tropical convergence and transitions remain continuous",()=>{
 const summer=field.windBelts(0,172,10),winter=field.windBelts(0,355,10);
 assert.ok(summer.itcz>0&&winter.itcz<0&&summer.z<0&&winter.z>0);
 for(const lat of [-65,-55,-35,-25,25,35,55,65]){
  const a=field.windBelts(lat-.001,100,10),b=field.windBelts(lat+.001,100,10);
  assert.ok(Math.hypot(a.x-b.x,a.z-b.z)<.01);
 }
});
test("world latitude drives wind independently of map extent and can be disabled",()=>{
 const raw=lights.createSky("weather",{skyWeatherPhysical:true,skyWeatherWindPressure:false,skyWeatherWindTerrain:false,
  skyWeatherWindVertical:false,skyWeatherWindBelts:true,skyWeatherWindSpeed:10,skyWeatherWidth:200000000,skyWeatherDepth:200000000,
  skyLatitude:35,skyDate:"2026-07-01"}).props;
 const p=field.settings(raw),a=field.wind(0,0,p);
 assert.ok(a.x>0);
 const b=field.wind(0,.5,p);assert.ok(b.x<0); // 1,000 km south moves toward the tropics.
 const q=field.settings({...raw,skyWeatherX:10000000,skyWeatherZ:10000000,skyWeatherWidth:100000000});
 const same=field.wind((p.centerX-q.centerX)/q.width,(p.centerZ-q.centerZ)/q.depth,q);
 assert.ok(Math.hypot(a.x-same.x,a.z-same.z)<1e-9);
 const off=field.wind(0,0,field.settings({...raw,skyWeatherWindBelts:false}));
 assert.equal(off.x,10);assert.equal(off.z,0);
 const old=lights.create("ambient",{ambientMode:"environment"}).props;
 assert.equal(old.skyWeatherWindBelts,false);
 assert.equal(lights.createSky("environment").props.skyWeatherWindBelts,true);
 assert.throws(()=>lights.createSky("weather",{skyWeatherWindBeltStrength:101}));
});
