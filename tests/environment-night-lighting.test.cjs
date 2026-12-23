const test=require("node:test"),assert=require("node:assert/strict");
const L=require("../engine/tokie-lights.js"),R=require("../engine/tokie-light-render.js"),C=require("../engine/tokie-cumulus.js");
const row=(type,props={},id=1)=>({id,layer:id,time:0,item:L.createSky(type,props)});
const day=row("atmosphere",{skyHorizon:"#c3e6ff",skyZenith:"#1766c9"});
const night=row("atmosphere",{skyHorizon:"#253550",skyZenith:"#060e25"});

test("water and haze receive the evaluated sky palette",()=>{
 assert.equal(R.worldSky([]),null);
 const a=R.worldSky([day]),b=R.worldSky([night]);
 assert.ok(a.horizon[2]>b.horizon[2]+70);
 assert.ok(a.zenith[2]>b.zenith[2]+70);
 assert.deepEqual(R.worldSky([{...night,item:{...night.item,props:{...night.item.props,enabled:false}}}]),null);
});

test("water receives the visible solar direction and loses it below the horizon",()=>{
 const sun=row("sun",{intensity:75,color:"#ffad62"},2);
 const sky={...day,skySunDirection:[0,-0.5,-Math.sqrt(0.75)]};
 const sample=R.worldSky([sky,sun]);
 assert.deepEqual(sample.sun.direction,[0,0.5,-Math.sqrt(0.75)]);
 assert.deepEqual(sample.sun.color,[255,173,98]);
 assert.equal(sample.sun.strength,0.75);
 assert.equal(R.worldSky([{...sky,skySunDirection:[0,0.5,-Math.sqrt(0.75)]},sun]).sun,null);
 assert.equal(R.worldSky([sky]).sun,null);
});

test("cloud light follows solar altitude and lunar illumination",()=>{
 assert.equal(R.cloudIllumination([]),null);
 const sun=row("sun",{rotationX:55,intensity:100,color:"#ffffff"},2);
 const setSun=row("sun",{rotationX:120,intensity:100},2);
 const moon=row("moon",{rotationX:65,intensity:100,moonPhase:50,color:"#b9d2ff"},3);
 const sunlight=R.cloudIllumination([day,sun]),dark=R.cloudIllumination([night,setSun]),lunar=R.cloudIllumination([night,setSun,moon]);
 assert.equal(sunlight.direct,1);assert.equal(dark.direct,0);
 assert.ok(dark.ambient<sunlight.ambient);assert.ok(lunar.direct>0&&lunar.direct<sunlight.direct);
 assert.ok(lunar.color[2]>lunar.color[0]);
 const newMoon=row("moon",{rotationX:65,intensity:100,moonPhase:0},3);
 assert.equal(R.cloudIllumination([night,setSun,newMoon]).direct,0);
});

test("cloud raster is dark at night and remains deterministic",()=>{
 const p=L.createSky("cloud",{skyCloudMode:"single",skyCloudX:0,skyCloudZ:-240000,skyCloudBase:15000,
  skyCloudWidth:226000,skyCloudDepth:152000,skyCloudThickness:105000,skyCloudSeed:42,skyCloudSunset:0}).props;
 const args=[p,0,[0,-65000,0],[[1,0,0],[0,1,0],[0,0,-1]],150,200,120,200,120,[0,-1,0]];
 const bright=C.raster(...args,1,null,null,{direct:1,ambient:1,color:[1,1,1]});
 const light={direct:0,ambient:.03,color:[1,1,1]},dark=C.raster(...args,1,null,null,light);
 assert.deepEqual(dark,C.raster(...args,1,null,null,light));
 let a=0,b=0;for(let i=0;i<bright.length;i+=4){a+=bright[i]*bright[i+3];b+=dark[i]*dark[i+3];}
 assert.ok(a>0&&b<a*.5);
});
