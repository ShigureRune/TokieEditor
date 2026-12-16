const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path"),vm=require("node:vm"),L=require("../engine/tokie-lights.js");
const source=fs.readFileSync(path.join(__dirname,"../engine/environment-particles.js"),"utf8");
const P=vm.runInNewContext(source+"\nEnvironmentParticles");
const sky=(layer,x,extra={})=>({layer,id:layer,item:L.createSky("time",{skyWindEnabled:true,skyWindX:x,...extra})});
test("Sky wind is off by default, bounded, and respects strict lower-layer scope",()=>{
 assert.equal(L.createSky("time").props.skyWindEnabled,false);
 assert.throws(()=>L.createSky("time",{skyWindX:2001}));
 const rows=[sky(8,300),sky(5,100),sky(2,500),{layer:4,id:4,item:L.create("ambient",{skyWindEnabled:true,skyWindX:900})}];
 assert.equal(L.windForLayer(rows,3).x,100);
 assert.equal(L.windForLayer(rows,5).x,300);
 assert.equal(L.windForLayer(rows,8),null);
 assert.equal(L.windForLayer([sky(5,100,{enabled:false})],3),null);
 assert.equal(L.windForLayer([{...sky(5,100),hidden:true}],3),null);
 assert.equal(L.windForLayer([{...sky(5,100),visible:false}],3),null);
 assert.equal(L.windForLayer([sky(5,100,{skyWindEnabled:false})],3),null);
 assert.equal(L.windForLayer([sky(5,100),{...sky(5,200),id:20}],3).x,200);
});
test("sky velocity can be animated using existing light keys",()=>{
 const s=L.createSky("time",{skyWindEnabled:true},[{time:2,field:"skyWindX",value:200,ease:"linear"}]);
 assert.equal(L.sample(s,1).props.skyWindX,100);
});
test("ash and light-particle drift preserves settings and deterministic positions",()=>{
 for(const type of ["dissolveAsh","dissolveLight","dissolveSand","dissolveSmoke","dissolveDigital"]){
  const p=P.normalize({type,depth:0,direction:4,stagger:0,lifetime:2}),q=P.withSkyWind(p,{x:100,y:-50,z:0});
  const a=P.dissolvePose(p,1,1,1920,1080),b=P.dissolvePose(q,1,1,1920,1080);
  assert.ok(b.x>a.x&&b.y<a.y,type);assert.equal(p.skyWindX,undefined);assert.equal(JSON.stringify(b),JSON.stringify(P.dissolvePose(q,1,1,1920,1080)));
  assert.equal(P.withSkyWind(p,{x:0,y:0,z:0}),p);
  const z=P.dissolvePose(P.withSkyWind(p,{x:0,y:0,z:100}),1,1,1920,1080);assert.ok(z.z>a.z);
 }
});
test("smoke and Minecraft billboards use environmental velocity",()=>{
 const p=P.normalize({type:"smoke"}),q=P.withSkyWind(p,{x:100,y:-50,z:0}),a=P.sample(p,0,1,1920,1080),b=P.sample(q,0,1,1920,1080);assert.ok(b.x>a.x&&b.y<a.y);
 const r=P.normalize({type:P.billboardType,loop:0,lifetime:2}),s=P.withSkyWind(r,{x:100,y:-50,z:30}),u=P.billboardPose(r,0,1),v=P.billboardPose(s,0,1);
 assert.ok(Math.abs(v.x-u.x-100)<1e-7&&Math.abs(v.y-u.y+50)<1e-7&&Math.abs(v.z-u.z-30)<1e-7);
});
test("editor uses Sky wind for standalone and attached particle rendering",()=>{
 const h=fs.readFileSync(path.join(__dirname,"../index.html"),"utf8");
 for(const marker of ["環境風（下位レイヤー）","skyWindAt(c.layer)","TokieLights.windForLayer(rows,targetLayer)","TokieRenderEffects.drawAttached({","wind:skyWindAt(c.layer)"])assert.ok(h.includes(marker),marker);
 assert.ok(fs.readFileSync(path.join(__dirname,"../engine/renderer/effects.js"),"utf8").includes("api.withSkyWind(base,wind)"));
});
