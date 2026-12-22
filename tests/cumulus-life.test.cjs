const test=require("node:test"),assert=require("node:assert/strict");
const cloud=require("../engine/tokie-cumulus.js"),lights=require("../engine/tokie-lights.js");
const props=lights.createSky("cloud",{skyCloudMode:"single",skyCloudSeed:42,skyCloudX:0,
 skyCloudBase:15000,skyCloudZ:-100000,skyCloudWidth:105000,skyCloudDepth:65000,
 skyCloudThickness:62000,skyCloudWind:-4,skyCloudSpeed:20,skyCloudLifetime:8,skyCloudDetail:76}).props;
const render=(time,p=props)=>cloud.raster(p,time,[0,-29700,0],[[1,0,0],[0,1,0],[0,0,-1]],
 216*1.28,384,216,384,216,[-.77,-.415,.484]);
function measure(frame){
 const columns=new Float64Array(384);
 let mass=0,top=216;
 for(let i=3;i<frame.length;i+=4){
  mass+=frame[i];columns[(i>>2)%384]+=frame[i];
  if(frame[i]>40)top=Math.min(top,Math.floor((i>>2)/384));
 }
 const spans=Array.from(columns,c=>c>450?"x":" ").join("").match(/x{10,}/g)||[];
 return {mass,top,spans};
}
test("cumulus rises, sheds a separate downwind wisp, then evaporates deterministically",()=>{
 const young=measure(render(1)),full=measure(render(3.4)),frame=render(5.7),split=measure(frame);
 assert.ok(young.mass>0&&young.mass<full.mass&&young.top>full.top);
 assert.equal(full.spans.length,1);
 assert.equal(split.spans.length,2);
 assert.ok(split.spans[0].length<split.spans[1].length);
 assert.ok(full.mass>split.mass&&split.mass>measure(render(6.6)).mass);
 for(const t of [0,8,10])assert.equal(measure(render(t)).mass,0);
 assert.deepEqual(render(5.7),frame);
});
test("disabled lifetime preserves legacy clouds and field placement",()=>{
 const {skyCloudLifetime,...legacy}=props;
 assert.deepEqual(render(5,legacy),render(5,{...props,skyCloudLifetime:0}));
 const field=cloud.instances({...props,skyCloudMode:"field"});
 assert.ok(new Set(field.map(p=>p._birth)).size>1);
 assert.deepEqual(field.map(({_birth,_death,skyCloudLifetime,...p})=>p),cloud.instances({...legacy,skyCloudMode:"field"}));
 assert.equal(lights.createSky("cloud").props.skyCloudLifetime,0);
 assert.throws(()=>lights.createSky("cloud",{skyCloudLifetime:-1}));
 const item=lights.createSky("atmosphere",{skyCloudEnabled:true,skyCloudLifetime:8},[
  {field:"skyCloudLifetime",value:12,time:2,ease:"linear"}]);
 const sampled=lights.sample(item,1);
 assert.equal(lights.expandSkyCloud({item:sampled,id:1})[1].item.props.skyCloudLifetime,10);
});

test("weather wind supplies a local drift direction only when lifetime is enabled",()=>{
 const weather=require("../engine/tokie-weather-field.js");
 const rows=[{layer:3,item:lights.createSky("weather",{skyWeatherWindSpeed:6,
  skyWeatherWindDirection:90,skyWeatherPressureVariation:0})}];
 const move=skyCloudLifetime=>weather.cloudPosition(rows,{layer:2},
  {...props,skyCloudUseWeatherWind:true,skyCloudLifetime},1);
 const [x,z]=move(8)._cloudFlow;
 assert.ok(Math.abs(x)<1e-6&&Math.abs(z-6)<1e-6);
 assert.equal(move(0)._cloudFlow,undefined);
});

test("regeneration overlaps lifetimes at new seeded origins and restarts local drift",()=>{
 const recurring={...props,skyCloudRegenerate:true};
 const initial=cloud.generations(recurring,3);
 assert.deepEqual(initial,[{cloud:recurring,time:3}]);
 const later=cloud.generations(recurring,6);
 assert.equal(later.length,2);
 assert.equal(later[0].time,6);
 assert.ok(Math.abs(later[1].time-1.2)<1e-9);
 assert.notEqual(later[1].cloud.skyCloudSeed,later[0].cloud.skyCloudSeed);
 assert.notDeepEqual([later[1].cloud.skyCloudX,later[1].cloud.skyCloudZ],[props.skyCloudX,props.skyCloudZ]);
 const after=cloud.generations(recurring,8.1);
 assert.equal(after.length,1);
 assert.deepEqual(after[0].cloud,later[1].cloud);
 assert.ok(render(after[0].time,after[0].cloud).some((v,i)=>i%4===3&&v>40));
 assert.equal(measure(render(8.1,props)).mass,0);
 assert.deepEqual(cloud.generations(recurring,6),later);
 for(const t of [10,3600,360000]){
  const active=cloud.generations(recurring,t);
  assert.ok(active.length>0&&active.length<=2);
  assert.ok(active.every(entry=>entry.time>0&&entry.time<props.skyCloudLifetime));
 }
 assert.equal(lights.createSky("cloud").props.skyCloudRegenerate,false);
 assert.deepEqual(cloud.generations({...recurring,skyCloudLifetime:0},100),
  [{cloud:{...recurring,skyCloudLifetime:0},time:100}]);
});
test("regenerating fields keep spawn positions inside the configured area",()=>{
 const field={...props,skyCloudMode:"field",skyCloudCount:16,skyCloudSpreadX:200000,
  skyCloudSpreadZ:240000,skyCloudRegenerate:true};
 for(const slot of cloud.instances(field)){
  const generations=cloud.generations(slot,21.7,field);
  assert.ok(generations.length<=2);
  for(const {cloud:p} of generations){
   assert.ok(Math.abs(p.skyCloudX-field.skyCloudX)<=field.skyCloudSpreadX/2);
   assert.ok(Math.abs(p.skyCloudZ-field.skyCloudZ)<=field.skyCloudSpreadZ/2);
  }
 }
});

test("overlapping cumulus volumes combine in world space and separate again",()=>{
 const a={...props,skyCloudLifetime:0,skyCloudWind:0,skyCloudSpeed:0};
 const b={...a,skyCloudSeed:85,skyCloudX:a.skyCloudX+a.skyCloudWidth*.35};
 const far={...b,skyCloudX:a.skyCloudX+a.skyCloudWidth*2};
 assert.ok(cloud.overlap(cloud.bounds(a,0),cloud.bounds(b,0)));
 assert.ok(!cloud.overlap(cloud.bounds(a,0),cloud.bounds(far,0)));
 const joined=cloud.joinedVolume([{p:a,t:0},{p:b,t:0}],[0,-1,0]);
 assert.ok(joined.grid.some(v=>v>1));
 assert.ok(joined.light.every(v=>Number.isFinite(v)&&v>=0));
 const frame=cloud.raster(a,0,[0,-29700,0],[[1,0,0],[0,1,0],[0,0,-1]],
  216*1.28,384,216,384,216,[0,-1,0],1,null,joined);
 assert.ok(frame.some((v,i)=>i%4===3&&v>40));
 const moving={...a,skyCloudSpeed:50};
 assert.notDeepEqual(cloud.interactionMotion(moving,0),cloud.interactionMotion(moving,8));
 assert.deepEqual(cloud.interactionMotion(moving,8),cloud.interactionMotion(moving,8));
 assert.equal(lights.createSky("cloud").props.skyCloudInteractions,false);
});
