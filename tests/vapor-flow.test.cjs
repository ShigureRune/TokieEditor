const test=require("node:test"),assert=require("node:assert/strict");
const field=require("../engine/tokie-weather-field.js"),lights=require("../engine/tokie-lights.js");

test("world-scale vapor moves with wind and is independent of the viewport",()=>{
 const props=lights.createSky("weather",{skyWeatherVaporFlow:true,skyWeatherVaporScale:500,
  skyWeatherPressureVariation:0,skyWeatherWindSpeed:10,skyWeatherWindDirection:0,skyWeatherTimeScale:1,
  skyWeatherWidth:1000000,skyWeatherDepth:1000000}).props;
 const p=field.settings(props),q=field.settings({...props,skyWeatherX:10000,skyWeatherZ:-5000,
  skyWeatherWidth:2000000,skyWeatherDepth:3000000});
 const x=.1,z=-.2,wx=p.centerX+x*p.width,wz=p.centerZ+z*p.depth;
 const a=field.vapor(x,z,2,p),b=field.vapor((wx-q.centerX)/q.width,(wz-q.centerZ)/q.depth,2,q);
 assert.ok(Math.abs(a-b)<1e-9);
 assert.ok(Math.abs(field.vapor(x+20/p.width,z,2,p)-field.vapor(x,z,0,p))<1e-9);
 const g=field.grid(p,2),i=12,j=8;
 assert.ok(Math.abs(g.water[i+g.nx*j]-field.vapor(i/(g.nx-1)-.5,j/(g.nz-1)-.5,2,p))<1e-9);
});

test("vapor display paths follow wind and stop in calm conditions",()=>{
 const props=lights.createSky("weather",{skyWeatherVaporFlow:true,skyWeatherPressureVariation:0,
  skyWeatherWindSpeed:10,skyWeatherWindDirection:0,skyWeatherTimeScale:1}).props;
 const p=field.settings(props),paths=field.vaporPaths(field.grid(p,0),p);
 assert.ok(paths.length>10);assert.deepEqual(paths,field.vaporPaths(field.grid(p,0),p));
 for(const {points} of paths){assert.ok(points[0].x>points.at(-1).x);assert.equal(points[0].z,points.at(-1).z);}
 const calm={...p,windSpeed:0};assert.equal(field.vaporPaths(field.grid(calm,0),calm).length,0);
});

test("flow settings validate, persist and integrate with the environment",()=>{
 const sky=lights.createSky("environment",{envWeatherVaporPreview:true,skyWeatherVaporFlow:true,skyWeatherVaporScale:50000});
 const row=lights.expandEnvironment({id:1,layer:1,time:0,item:sky}).find(r=>r.item.props.ambientMode==="weather");
 assert.equal(row.item.props.skyWeatherView,"vaporFlow");assert.equal(row.item.props.skyWeatherVaporScale,50000);
 assert.deepEqual(lights.create(sky.lightType,JSON.parse(JSON.stringify(sky.props)),sky.keys),sky);
 assert.throws(()=>lights.createSky("weather",{skyWeatherVaporScale:0}));
 assert.throws(()=>lights.createSky("weather",{skyWeatherVaporFlow:"yes"}));
});
