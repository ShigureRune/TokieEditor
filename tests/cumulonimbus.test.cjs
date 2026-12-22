const test=require("node:test"),assert=require("node:assert/strict");
const clouds=require("../engine/tokie-cumulus.js"),lights=require("../engine/tokie-lights.js");
const base=lights.createSky("cloud",{skyCloudMode:"single",skyCloudBase:12000,skyCloudZ:-25000,
 skyCloudWidth:9000,skyCloudDepth:7000,skyCloudThickness:11000,skyCloudWind:0,
 skyCloudStorm:true,skyCloudStormRain:80,skyCloudStormLightning:true,skyCloudStormInterval:8}).props;
test("storm is opt-in and validated through sky JSON settings and keyframes",()=>{
 assert.equal(lights.createSky("cloud").props.skyCloudStorm,false);
 const item=lights.createSky("cloud",base,[{time:1,field:"skyCloudStormRain",value:20,ease:"linear"}]);
 assert.equal(lights.sample(item,1).props.skyCloudStormRain,20);
 assert.equal(lights.commandValue("ambient","skyCloudStorm","true"),true);
 assert.throws(()=>lights.createSky("cloud",{skyCloudStormRain:101}));
 assert.throws(()=>lights.createSky("cloud",{skyCloudStormInterval:0}));
 assert.throws(()=>lights.createSky("cloud",{skyCloudStorm:"yes"}));
});
test("anvil density is deterministic, bounded and changes the upper cloud",()=>{
 const core=clouds.densityGrid(42,.6,1),a=clouds.stormGrid(core,42),b=clouds.stormGrid(core,42);
 assert.deepEqual(a,b);assert.ok(a.every(v=>Number.isFinite(v)&&v>=0&&v<=1.675));
 assert.notDeepEqual(a,core);
 const upper=Array.from(a).filter((v,i)=>v>.1&&Math.floor(i/96)%68>51).length;
 assert.ok(upper>1000);
});
test("rain is world-space, bounded, deterministic and optional",()=>{
 const drops=clouds.stormRain(base,3);
 assert.equal(drops.length,144);assert.deepEqual(drops,clouds.stormRain(base,3));
 assert.notDeepEqual(drops,clouds.stormRain(base,4));
 for(const [a,b] of drops){assert.ok(a[1]>=-base.skyCloudBase&&a[1]<=-base.skyCloudStormGround);assert.ok(b[1]>a[1]);}
 assert.deepEqual(clouds.stormRain({...base,skyCloudStorm:false},3),[]);
 assert.deepEqual(clouds.stormRain({...base,skyCloudStormGround:13000},3),[]);
});
test("lightning is seeded, intermittent and ends at the ground",()=>{
 const active=Array.from({length:800},(_,i)=>i/100).find(t=>clouds.stormStrike(base,t));
 assert.notEqual(active,undefined);
 const strike=clouds.stormStrike(base,active);
 assert.deepEqual(strike,clouds.stormStrike(base,active));assert.ok(strike.pulse>0&&strike.pulse<=1);
 assert.equal(strike.main.at(-1)[1],-base.skyCloudStormGround);
 assert.equal(strike.branches.length,3);
 assert.equal(clouds.stormStrike(base,0),null);
 assert.equal(clouds.stormStrike({...base,skyCloudStormLightning:false},active),null);
});
test("storm precipitation follows cloud development and dissipation",()=>{
 const p={...base,skyCloudLifetime:10};
 assert.equal(clouds.stormActivity(p,1),0);
 assert.equal(clouds.stormActivity(p,6),1);
 assert.equal(clouds.stormActivity(p,10),0);
 assert.equal(clouds.stormRain(p,1).length,0);
 assert.ok(clouds.stormRain(p,6).length>0);
});
test("storm projection uses camera coordinates and rejects points behind it",()=>{
 const basis=[[1,0,0],[0,1,0],[0,0,-1]];
 assert.deepEqual(clouds.stormProject([0,0,-10],[0,0,0],basis,100,200,100,200,100),[100,50,10]);
 assert.equal(clouds.stormProject([0,0,10],[0,0,0],basis,100,200,100,200,100),null);
});
