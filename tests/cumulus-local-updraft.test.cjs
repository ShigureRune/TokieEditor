const test=require('node:test'),assert=require('node:assert/strict');
const weather=require('../engine/tokie-weather-field.js');
const clouds=require('../engine/tokie-cumulus.js');
const lights=require('../engine/tokie-lights.js');

function scene(variation=100,age=500){
 const props=lights.createSky('weather',{skyWeatherCondensation:true,skyWeatherPhysicalClouds:true,
  skyWeatherVapor:12,skyWeatherVaporVariation:0,skyWeatherUpdraft:4,
  skyWeatherUpdraftVariation:variation,skyWeatherPressureVariation:0,skyWeatherWindSpeed:0,
  skyWeatherCloudAge:age,skyWeatherLiftDuration:1800,skyWeatherTimeScale:0}).props;
 const p=lights.createSky('cloud',{skyCloudMode:'single',skyCloudX:0,skyCloudZ:-100000,
  skyCloudWidth:100000,skyCloudDepth:80000,skyCloudWind:0}).props;
 return ()=>weather.condensedCloud({weatherCondensation:{props,temperature:20}},p,0);
}

test('one cloud has distinct deterministic local rising parcels',()=>{
 const at=scene(),p=at(),{n,levels,weights}=p._cloudColumns;
 assert.equal(n,3);assert.equal(weights.length,n*n*levels);
 assert.ok(weights.every(v=>Number.isFinite(v)&&v>=0&&v<=1.000001));
 const profiles=Array.from({length:n*n},(_,i)=>weights.slice(i*levels,(i+1)*levels).map(v=>v.toFixed(2)).join(','));
 assert.ok(new Set(profiles).size>2);
 assert.deepEqual(at(),p);
 assert.notDeepEqual(scene(100,350)()._cloudColumns,p._cloudColumns);
 const uniform=scene(0)();
 assert.equal(uniform._cloudColumns,undefined);
 assert.ok(uniform._cloudWater);
});

test('local profiles affect fixed frames, shadows and joined volumes consistently',()=>{
 const p=scene()(),uniform=scene(0)();
 const render=q=>clouds.raster(q,0,[0,-29700,0],[[1,0,0],[0,1,0],[0,0,-1]],
  120,160,90,160,90,[0,-1,0]);
 const frame=render(p);
 assert.ok(frame.some((v,i)=>i%4===3&&v>0));
 assert.deepEqual(render(p),frame);
 assert.notDeepEqual(render(uniform),frame);
 const joined=clouds.joinedVolume([{p,t:0}],[0,-1,0]);
 assert.ok(joined.grid.some(v=>v>0));
 const shadow=clouds.shadowSampler([{p,t:0}]);
 const values=[];
 for(let x=-30000;x<=30000;x+=10000)values.push(shadow([x,0,-100000],[0,-1,0]));
 assert.ok(values.every(v=>Number.isFinite(v)&&v>=0&&v<=1));
 assert.ok(values.some(v=>v<.999));
});

test('physical clouds move seeded parcels between fixed times',()=>{
 const p=scene()(),cfg=p._cloudParticles;
 assert.ok(cfg&&cfg.speeds.length===9&&cfg.period>0);
 const moved={...p,_cloudParticles:{...cfg,age:cfg.age+25}};
 const render=q=>clouds.raster(q,0,[0,-29700,0],[[1,0,0],[0,1,0],[0,0,-1]],
  120,160,90,160,90,[0,-1,0]);
 const first=render(p),next=render(moved);
 assert.ok(first.some((v,i)=>i%4===3&&v>0));
 assert.notDeepEqual(first,next);
 assert.deepEqual(render(p),first);
 assert.equal(scene(0)()._cloudParticles.speeds.length,1);
});
