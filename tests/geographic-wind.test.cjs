const test=require("node:test"),assert=require("node:assert/strict");
const field=require("../engine/tokie-weather-field.js"),lights=require("../engine/tokie-lights.js");
const climate=require("../engine/tokie-weather-climate.js"),world=require("../engine/tokie-world-terrain.js");
function settings(){
 const props=lights.createSky("weather",{skyWeatherPhysical:true,skyLatitude:35,skyDate:"2026-07-01",
  skyWeatherWidth:200000000,skyWeatherDepth:200000000,skyWeatherWindPressure:false,skyWeatherWindBelts:false,
  skyWeatherWindTerrainStrength:0}).props;
 const terrain=world.settings({worldTectonics:true,worldPlateSize:2000000,worldScale:5000000,worldRelief:250,seed:42});
 return field.settings({...props,_weatherClimate:climate.context(props,0,terrain)});
}
test("terrain redirects wind and produces signed upslope and downslope flow",()=>{
 const s=settings(),x=225000/s.width,z=100000/s.depth;
 const gx=(climate.ground(250000,100000,s.climate)[1]-climate.ground(200000,100000,s.climate)[1])/50000;
 const direction=gx>0?0:180,base={...s,windDirection:direction},up=field.wind(x,z,base);
 assert.ok(up.y>0&&up.terrainSlope>0);
 const down=field.wind(x,z,{...base,windDirection:direction+180});
 assert.ok(down.y<0);
 const blocked=field.wind(x,z,{...base,windTerrainStrength:100});
 assert.ok(blocked.speed<up.speed);
 const high=field.wind(x,z,{...base,windAltitude:10000});
 assert.ok(Math.abs(high.y)<Math.abs(up.y));
 assert.equal(field.wind(x,z,{...base,windTerrain:false}).y,0);
 assert.equal(field.wind(x,z,{...base,windVertical:false}).y,0);
});
test("pressure flow and convergence are independent of map size",()=>{
 const s={...settings(),windPressure:true,windTerrain:false,windVertical:true};
 const x=.12,z=-.23,other={...s,centerX:300000,centerZ:-200000,width:1000000,depth:1200000};
 const a=field.wind(x,z,s),b=field.wind((s.centerX+x*s.width-other.centerX)/other.width,
  (s.centerZ+z*s.depth-other.centerZ)/other.depth,other);
 assert.ok(Math.abs(a.x-b.x)<1e-5&&Math.abs(a.z-b.z)<1e-5&&Math.abs(a.y-b.y)<1e-5);
 assert.ok(Number.isFinite(a.y));
 const still=field.wind(x,z,{...s,pressureVariation:0});
 assert.equal(still.y,0);
});
test("rotation changes smoothly across the equator",()=>{
 const s={...settings(),windPressure:true,windTerrain:false,climate:{...settings().climate,latitude:0}};
 const a=field.wind(.12,-1/s.depth,s),b=field.wind(.12,1/s.depth,s);
 assert.ok(Math.hypot(a.x-b.x,a.z-b.z)<.01);
});
test("terrain vertical velocity reaches the cloud parcel calculation",()=>{
 const s=settings(),props=lights.createSky("weather",{skyWeatherPhysical:true,skyWeatherWindPressure:false,
  skyWeatherWindTerrainStrength:0,skyWeatherWindBelts:false,skyWeatherPhysicalClouds:true,skyWeatherVapor:25,skyWeatherVaporVariation:0,
  skyWeatherWindSpeed:20,skyWeatherWidth:200000000,skyWeatherDepth:200000000,skyLatitude:35}).props;
 props._weatherClimate=s.climate;
 const cloud=lights.createSky("cloud",{skyCloudX:22500000,skyCloudZ:10000000,skyCloudWidth:100000,skyCloudDepth:100000}).props;
 const sample=vertical=>field.condensedCloud({weatherCondensation:{props:{...props,skyWeatherWindVertical:vertical},temperature:20}},cloud,0);
 const on=sample(true),off=sample(false);
 assert.ok(on._cloudParticles&&off._cloudParticles);
 assert.notDeepEqual(on._cloudParticles.speeds,off._cloudParticles.speeds);
 assert.deepEqual(on,sample(true));
});
test("wind controls validate and survive a JSON round trip",()=>{
 const item=lights.createSky("weather",{skyWeatherPhysical:true,skyWeatherView:"verticalWind",
  skyWeatherWindTerrain:false,skyWeatherWindAltitude:1500});
 assert.deepEqual(lights.create(item.lightType,JSON.parse(JSON.stringify(item.props))),item);
 assert.throws(()=>lights.createSky("weather",{skyWeatherWindAltitude:-1}));
 assert.throws(()=>lights.createSky("weather",{skyWeatherWindTerrain:"yes"}));
 const grid=field.grid(field.settings(item.props),0,5,5);
 assert.ok(grid.vy.every(Number.isFinite));
});
