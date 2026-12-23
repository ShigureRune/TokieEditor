const test=require("node:test"),assert=require("node:assert/strict");
const env=require("../engine/tokie-world-environment.js"),lights=require("../engine/tokie-lights.js");
const procedural=require("../engine/tokie-procedural.js");

test("old integrated skies keep their appearance until terrain is enabled",()=>{
 const sky=lights.createSky("environment");
 assert.equal(sky.props.envSkyEnabled,true);
 assert.equal(sky.props.envTerrainEnabled,false);
 assert.ok(lights.expandEnvironment({id:1,layer:0,time:0,item:sky}).length);
 const terrainOnly=lights.createSky("environment",{envSkyEnabled:false,envTerrainEnabled:true});
 assert.deepEqual(lights.expandEnvironment({id:1,layer:0,time:0,item:terrainOnly}),[]);
});
test("integrated terrain settings use the existing world renderer contract",()=>{
 const sky=lights.createSky("environment",{envTerrainEnabled:true,envTerrainSeed:42,envTerrainPlateSize:1200,envTerrainWave:65});
 const p=procedural.normalize({...env.terrainSettings(sky.props),speed:1});
 assert.equal(p.mode,"world");assert.equal(p.seed,42);assert.equal(p.worldPlateSize,1200);
 assert.equal(p.worldWave,65);assert.equal(p.worldTectonics,true);
 assert.equal(lights.createSky("environment",{envTerrainRadius:1500}).props.envTerrainRadius,1500);
 assert.throws(()=>lights.createSky("environment",{envTerrainRadius:1501}));
});
test("seasonal climate follows date, hemisphere and simulated time",()=>{
 const north={skyDate:"2026-01-01",skyLatitude:45,envClimateEnabled:true};
 const july=181*86400,jan=0;
 assert.ok(env.climate(north,july).temperature>env.climate(north,jan).temperature);
 assert.ok(env.climate({...north,skyLatitude:-45},july).temperature<env.climate({...north,skyLatitude:-45},jan).temperature);
 assert.equal(env.climate({...north,envClimateEnabled:false},july).enabled,false);
 assert.deepEqual(env.climate(north,july),env.climate(north,july));
});
test("integrated weather receives the shared calendar without showing analysis overlays",()=>{
 const sky=lights.createSky("environment",{envWeatherEnabled:true,skyWeatherCondensation:true});
 const rows=lights.expandEnvironment({id:4,layer:2,time:0,item:sky},1,
  {props:{skyDate:"2026-01-01",skyLatitude:45},totalSeconds:181*86400});
 const weather=rows.find(r=>lights.skyType(r.item)==="weather");
 assert.ok(weather);assert.equal(weather.item.props.skyWeatherOpacity,0);
 assert.equal(weather.item.props.skyWeatherSurfaceTemperature,env.climate({skyDate:"2026-01-01",skyLatitude:45},181*86400).temperature);
 assert.ok(lights.expandSkyCondensation(rows).length>rows.length);
});
