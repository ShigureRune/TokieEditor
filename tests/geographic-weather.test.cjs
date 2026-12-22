const test=require("node:test"),assert=require("node:assert/strict");
const world=require("../engine/tokie-world-terrain.js"),climate=require("../engine/tokie-weather-climate.js");
const field=require("../engine/tokie-weather-field.js"),synoptic=require("../engine/tokie-synoptic.js");
const lights=require("../engine/tokie-lights.js"),procedural=require("../engine/tokie-procedural.js");

test("new integrated worlds use geographic scales without migrating saved values",()=>{
 const fresh=lights.createSky("environment").props;
 assert.equal(fresh.envTerrainScale,5000000);assert.equal(fresh.envTerrainPlateSize,2000000);
 assert.equal(fresh.envTerrainRadius,150);assert.equal(fresh.skyWeatherPhysical,true);
 assert.equal(fresh.skyWeatherWidth,200000000);
 const old=lights.create("ambient",{ambientMode:"environment",envTerrainScale:500,envTerrainPlateSize:700}).props;
 assert.equal(old.envTerrainScale,500);assert.equal(old.envTerrainPlateSize,700);
 assert.equal(old.skyWeatherPhysical,false);
 assert.equal(procedural.normalize({...lights.worldEnvironment.terrainSettings(fresh),speed:1}).worldPlateSize,2000000);
 assert.throws(()=>world.settings({worldPlateSize:10000001}));
});

test("terrain relief is measured in metres at geographic scale",()=>{
 const p=world.settings({worldTectonics:true,worldPlateSize:2000000,worldScale:5000000,worldRelief:250,seed:42});
 let max=0;
 for(let z=-2000000;z<=2000000;z+=200000)for(let x=-2000000;x<=2000000;x+=200000)
  max=Math.max(max,world.surface(x*100,z*100,p).height/100);
 assert.ok(max>50&&max<10000, "height in metres: "+max);
});

test("seasonal land/sea and altitude forcing can be enabled independently",()=>{
 const terrain=world.settings({worldTectonics:true,worldPlateSize:2000000,worldScale:5000000,seed:42});
 const winter=climate.context({skyDate:"2026-01-01",skyLatitude:40,skyWeatherLandSea:true,
  skyWeatherLatitudePressure:false,skyWeatherMountains:false},0,terrain);
 const summer=climate.context({skyDate:"2026-07-01",skyLatitude:40,skyWeatherLandSea:true,
  skyWeatherLatitudePressure:false,skyWeatherMountains:false},0,terrain);
 const a={climate:winter},b={climate:summer};
 let land=null,sea=null;
 for(let z=-500000;z<=500000;z+=50000)for(let x=-500000;x<=500000;x+=50000){
  const c=climate.conditions(x,z,a);if(c.land>.95)land=[x,z];if(c.land<.05)sea=[x,z];
 }
 assert.ok(land&&sea);
 assert.ok(climate.anomaly(...land,a)>climate.anomaly(...land,b));
 assert.ok(Math.abs(climate.anomaly(...sea,a)-climate.anomaly(...sea,b))<.1);
 assert.equal(climate.anomaly(...land,{climate:{...winter,landSea:false}}),0);
});

test("pressure at a world position is independent of map viewport",()=>{
 const p=lights.createSky("weather",{skyWeatherPhysical:true,skyLatitude:20,
  skyDate:"2026-07-01",skyWeatherWidth:200000000,skyWeatherDepth:200000000}).props;
 const a=field.settings(p,0),b=field.settings({...p,skyWeatherX:30000000,skyWeatherZ:-20000000,
  skyWeatherWidth:100000000,skyWeatherDepth:120000000},0);
 const x=100000,z=50000,uv=s=>[(x-s.centerX)/s.width,(z-s.centerZ)/s.depth];
 assert.ok(Math.abs(field.pressure(...uv(a),a)-field.pressure(...uv(b),b))<.001);
 assert.ok(Math.abs(synoptic.temperature(...uv(a),a)-synoptic.temperature(...uv(b),b))<.01);
 assert.deepEqual(field.sample(...uv(a),0,a),field.sample(...uv(a),0,a));
});

test("latitude belts and terrain forcing are independent and integrated weather shares terrain",()=>{
 const sky=lights.createSky("environment",{envTerrainEnabled:true,envWeatherEnabled:true,envTerrainSeed:42,
  skyDate:"2026-07-01",skyLatitude:35,skyWeatherLandSea:false});
 const row=lights.expandEnvironment({id:1,layer:0,time:0,item:sky}).find(r=>lights.skyType(r.item)==="weather");
 const s=field.settings(row.item.props),g=s.climate;
 assert.equal(g.terrain.seed,42);assert.equal(g.landSea,false);
 const base={climate:{...g,latitudePressure:false,mountains:false}};
 assert.equal(climate.anomaly(225000,100000,base),0);
 assert.notEqual(climate.anomaly(225000,100000,{climate:{...g,latitudePressure:false,mountains:true}}),0);
 assert.notEqual(climate.anomaly(0,0,{climate:{...g,latitudePressure:true,mountains:false}}),0);
 assert.equal(JSON.stringify(row.item.props).includes("_weatherClimate"),false);
});

test("tropical systems require warm low-latitude ocean",()=>{
 const p=lights.createSky("weather",{skyWeatherPhysical:true,skyLatitude:15,skyDate:"2026-07-01",
  skyWeatherWidth:800000000,skyWeatherDepth:800000000,skyWeatherStorms:4}).props;
 const s=field.settings(p,0),storms=synoptic.systems(s).filter(x=>x.type==="cyclone");
 assert.ok(storms.length>0);
 for(const storm of storms){
  const c=climate.conditions(s.centerX+storm.x*s.width,s.centerZ+storm.z*s.depth,s);
  assert.ok(c.land<.3&&Math.abs(c.latitude)>5&&Math.abs(c.latitude)<30&&c.oceanTemp>=26.5);
 }
});
