const test=require('node:test'),assert=require('node:assert/strict');
const cloud=require('../engine/tokie-cumulus.js'),lights=require('../engine/tokie-lights.js');

function daylightCloud(){
 return lights.createSky('cloud',{skyCloudMode:'single',skyCloudWind:0,skyCloudX:0,
  skyCloudZ:-240000,skyCloudWidth:226000,skyCloudDepth:152000,skyCloudBase:15000,
  skyCloudThickness:105000,skyCloudSeed:42,skyCloudHeight:65,skyCloudSunset:2,skyCloudDetail:65}).props;
}

test('daylight fills the opaque cloud base while preserving a brighter crown',()=>{
 const p=daylightCloud(),w=240,h=135,tilt=.53,c=Math.cos(tilt),s=Math.sin(tilt);
 const origin=[0,-p.skyCloudBase-p.skyCloudThickness*.3325-p.skyCloudZ*Math.tan(tilt),0];
 const rgba=cloud.raster(p,0,origin,[[1,0,0],[0,c,-s],[0,-s,-c]],w*.91,w,h,w,h,[.4,-.83,.39]);
 function mean(from,to){
  let count=0,r=0,g=0,b=0;
  for(let i=from*w*4;i<to*w*4;i+=4)if(rgba[i+3]>235){
   count++;r+=rgba[i];g+=rgba[i+1];b+=rgba[i+2];
  }
  assert.ok(count>400);
  return {brightness:(r+g+b)/(3*count),blue:(b-r)/count};
 }
 const base=mean(76,h),crown=mean(0,54);
 assert.ok(base.brightness>155&&base.brightness<225);
 assert.ok(base.blue>5&&base.blue<45);
 assert.ok(crown.brightness>base.brightness+20);
});

test('reversing sunlight reverses optical depth but leaves overhead skylight intact',()=>{
 const parts=[{p:daylightCloud(),t:0}];
 const east=cloud.joinedVolume(parts,[1,0,0]),west=cloud.joinedVolume(parts,[-1,0,0]);
 assert.deepEqual(east.sky,west.sky);
 for(const x of [.25,.6])assert.ok(cloud.sample(east.grid,x,.3,.5)>.1);
 const depth=(volume,x)=>cloud.sample(volume.light,x,.3,.5);
 assert.ok(depth(east,.25)>depth(east,.6));
 assert.ok(depth(west,.25)<depth(west,.6));
});

test('sun scattering is finite, bounded and stronger toward the sun',()=>{
 const back=cloud.sunPhase(-1),side=cloud.sunPhase(0),front=cloud.sunPhase(1);
 assert.ok(Number.isFinite(back)&&back>0&&back<side&&side<front);
 assert.equal(cloud.sunPhase(2),front);
 assert.equal(cloud.sunPhase(-2),back);
 assert.ok(front<2);
});

test('single cloud lighting responds to sun direction and is repeatable',()=>{
 const p={...lights.createSky('cloud').props,skyCloudMode:'single',skyCloudX:0,skyCloudBase:1000,
  skyCloudZ:-100000,skyCloudWind:0,skyCloudSpeed:0};
 const basis=[[1,0,0],[0,1,0],[0,0,-1]];
 const render=sun=>cloud.raster(p,0,[0,0,0],basis,120,240,120,240,120,sun);
 const a=render([0,-1,0]),b=render([0,0,-1]);
 assert.ok(a.some((v,i)=>i%4===3&&v>30));
 assert.deepEqual(a,render([0,-1,0]));
 assert.notDeepEqual(a,b);
});

test('close turbulence replays after a seek and density edits keep the cached light response',()=>{
 const p={...lights.createSky('cloud').props,skyCloudMode:'single',skyCloudX:0,
  skyCloudZ:-100000,skyCloudWidth:95000,skyCloudDepth:65000,skyCloudThickness:55000,
  skyCloudBase:15000,skyCloudSpeed:25,skyCloudWind:0,skyCloudDetail:85};
 const render=(t,density)=>cloud.raster({...p,skyCloudDensity:density},t,[0,-30000,0],
  [[1,0,0],[0,1,0],[0,0,-1]],300,320,180,320,180,[0,-1,0]);
 const initial=render(2,60),dense=render(2,95);
 assert.ok(initial.some((v,i)=>i%4===3&&dense[i]>v));
 assert.ok(initial.every((v,i)=>i%4!==3||dense[i]>=v));
 assert.notDeepEqual(initial,render(4,60));
 assert.deepEqual(initial,render(2,60));
});

test("cloud shadows attenuate sunlight below a cloud and leave clear air lit",()=>{
 const lights=require("../engine/tokie-lights.js");
 const props=lights.createSky("cloud",{skyCloudMode:"single",skyCloudX:0,skyCloudBase:15000,
  skyCloudZ:-100000,skyCloudWind:0,skyCloudSpeed:0}).props;
 const sample=cloud.shadowSampler([{p:props,t:0}]);
 let darkest=1;
 for(let x=-20000;x<=20000;x+=5000)for(let z=-120000;z<=-80000;z+=5000)
  darkest=Math.min(darkest,sample([x,0,z],[0,-1,0]));
 assert.ok(darkest<.9);
 assert.equal(sample([1000000,0,0],[0,-1,0]),1);
 assert.equal(cloud.shadowSampler([])([0,0,0],[0,-1,0]),1);
});

test("cloud shadow reduces directional scattering in bounded fog",()=>{
 const fog=require("../engine/tokie-volume-fog.js");
 const p={fogX:0,fogY:0,fogZ:-100000,fogWidth:20000,fogHeight:20000,fogDepth:20000,
  fogEdge:0,fogNoise:0,fogSeed:0,fogWindX:0,fogWindY:0,fogWindZ:0,
  fogQuality:1};
 const row={volume:p,item:{props:{intensity:450,color:"#ffffff"}},skyIllumination:{
  ambient:[.1,.1,.1],direct:[{direction:[0,-1,0],color:[1,1,1]}]}};
 const rig={x:0,y:0,z:0,rotationX:0,rotationY:0,rotationZ:0,projection:"perspective",
  zoom:100,fov:45,near:1,far:200000};
 const view={origin:[0,0,0],direction:[0,0,-1],near:1,far:200000};
 const lit=fog.prepare({...row,cloudShadows:[]},rig);
 const clear=[0,0,0],shade=[0,0,0];
 fog.integrate({...lit,cloudShadow:()=>1},view,12,clear);
 fog.integrate({...lit,cloudShadow:()=>0},view,12,shade);
 assert.ok(clear[0]>0);
 assert.deepEqual(shade,[0,0,0]);
});

test("cloud shadows do not cross world boundaries",()=>{
 const render=require("../engine/tokie-light-render.js");
 const lights=require("../engine/tokie-lights.js");
 const sun={id:1,layer:5,fogWorld:1,item:lights.createSky("sun",{})};
 sun.item={lightType:"directional",props:{...sun.item.props,directionalMode:"sun",targetMode:"scene",enabled:true,intensity:100}};
 const cloudRow={id:2,layer:6,fogWorld:2,item:lights.createSky("cloud",{skyCloudMode:"single"})};
 const fog={id:3,layer:3,fogWorld:1,volume:{},item:{props:{fogCloudShadows:true}}};
 const [row]=render.skyFogRows([fog],[sun,cloudRow]);
 assert.deepEqual(row.cloudShadows,[]);
 cloudRow.fogWorld=1;
 assert.ok(render.skyFogRows([fog],[sun,cloudRow])[0].cloudShadows.length>0);
});

test("projected cloud shadows move with the sun and remain clear above the cloud",()=>{
 const p=lights.createSky("cloud",{skyCloudMode:"single",skyCloudBase:1000,skyCloudZ:-3000,
  skyCloudWidth:3000,skyCloudDepth:3000,skyCloudThickness:1500,skyCloudWind:0}).props;
 const shadow={sources:[{p,t:0}],direction:[0,1,0]};
 const map=cloud.groundShadowMap(shadow);
 assert.equal(cloud.groundShadowMap(shadow),map);
 let darkest=1,point;
 for(let x=-1500;x<=1500;x+=100)for(let z=-4500;z<=-1500;z+=100){
  const t=cloud.groundTransmission(map,[x,0,z]);if(t<darkest){darkest=t;point=[x,0,z];}
 }
 assert.ok(darkest<.9);
 assert.equal(cloud.groundTransmission(map,[100000,0,0]),1);
 assert.equal(cloud.groundTransmission(map,[point[0],1000,point[2]]),1);
 assert.equal(cloud.groundTransmission({...map,direction:[.6,.8,0]},[point[0]+750,1000,point[2]]),1);
 assert.equal(cloud.groundShadowMap({...shadow,direction:[1,0,0]}),null);
});
test("ground shadows are opt-in and scoped to the sun's world",()=>{
 const render=require("../engine/tokie-light-render.js");
 const sun={id:1,layer:5,item:lights.createSky("sun",{rotationX:0})};
 const c={id:2,layer:6,item:lights.createSky("cloud",{skyCloudMode:"single",skyCloudGroundShadows:true})};
 const world=l=>l===6?2:1;
 assert.equal(render.withCloudShadows([sun,c],world)[0].cloudShadow,undefined);
 const rows=render.withCloudShadows([sun,c],()=>1);
 assert.ok(rows[0].cloudShadow.sources.length);
 c.item.props.skyCloudGroundShadows=false;
 assert.equal(render.withCloudShadows([sun,c],()=>1)[0].cloudShadow,undefined);
});
