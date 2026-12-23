const test=require("node:test"),assert=require("node:assert/strict");
const lights=require("../engine/tokie-lights.js"),field=require("../engine/tokie-weather-field.js"),syn=require("../engine/tokie-synoptic.js");
test("chart systems, pressure, wind and fronts share a deterministic clock",()=>{
 const props=lights.createSky("weather",{skyWeatherView:"chart",skyWeatherSeed:42,skyWeatherStorms:2}).props;
 const a=field.settings(props,0),b=field.settings(props,3600);
 assert.equal(a.synoptic,true);
 assert.deepEqual(syn.systems(a),syn.systems(field.settings(props,0)));
 assert.notDeepEqual(syn.systems(a),syn.systems(b));
 assert.equal(syn.systems(a).filter(s=>s.type==="cyclone").length,2);
 assert.equal(syn.fronts(a).length,4);
 assert.equal(syn.fronts({...a,fronts:false}).length,0);
 for(const e of syn.extrema(a)){
  assert.equal(e.pressure,field.pressure(e.x,e.z,a));
  assert.ok(Number.isFinite(field.wind(e.x,e.z,a).speed));
 }
 assert.ok(syn.fronts(a).some(f=>f.points.some(([x,z])=>Math.abs(syn.temperature(x+.01,z,a)-syn.temperature(x+.01,z,b))>1e-4)));
 assert.notEqual(field.pressure(0,0,a),field.pressure(0,0,field.settings({...props,skyWeatherSeed:13})));
});
test("chart settings round trip and invalid storm counts are rejected",()=>{
 const item=lights.createSky("weather",{skyWeatherView:"chart",skyWeatherStorms:3,skyWeatherFronts:false});
 assert.deepEqual(lights.create(item.lightType,JSON.parse(JSON.stringify(item.props))),item);
 assert.throws(()=>lights.createSky("weather",{skyWeatherStorms:1.5}));
 assert.throws(()=>lights.createSky("weather",{skyWeatherStorms:5}));
 const env=lights.createSky("environment",{envWeatherChart:true,envTerrainEnabled:true});
 const row=lights.expandEnvironment({id:3,layer:1,time:0,item:env}).find(r=>lights.skyType(r.item)==="weather");
 assert.equal(row.item.props.skyWeatherView,"chart");
 assert.ok(row.item.props.skyWeatherOpacity>0&&row.chartTerrain.mode==="world");
});
