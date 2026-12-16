const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path");
const read=p=>fs.readFileSync(path.join(__dirname,"..",p),"utf8");
const render=require("../engine/tokie-light-render.js"),lights=require("../engine/tokie-lights.js");
test("spot volume shadow strength respects opt-in",()=>{
 const row=p=>({id:1,item:lights.create("spot",p)});
 assert.equal(render.shadowSpec(row({})),null);
 assert.equal(render.shadowSpec(row({shadows:true,shadowStrength:0})),null);
 assert.equal(render.shadowSpec(row({shadows:true,shadowStrength:65})).strength,.65);
 assert.ok(read("index.html").includes("shadowStrength:TokieLightRender.shadowSpec(row)?.strength??0"));
});
test("perspective depth decodes blocker distance",()=>{
 const n=.001,encode=z=>(1-n/z)/(1-n),decode=d=>n/Math.max(.000001,1-d*(1-n));
 for(const z of [n,.01,.2,.5,1])assert.ok(Math.abs(decode(encode(z))-z)<1e-10);
 const v=(q,d,s)=>1-s+s*Number(decode(d)>=q-.0015);
 assert.equal(v(.3,encode(.5),1),1);assert.equal(v(.8,encode(.5),1),0);
 assert.equal(v(.8,encode(.5),.5),.5);assert.equal(v(.8,encode(.5),0),1);
 assert.ok(read("engine/renderer/lighting.js").includes("lightFalloff*beamVisibility(q)"));
});
test("separate light maps preserve scene depth and clean bindings",()=>{
 const c=read("engine/renderer/core.js"),s=read("engine/renderer/scene.js"),l=read("engine/renderer/lighting.js");
 for(const m of ["volumeShadowTargets=[null,null]","512/Math.max(w,h)","shadowSlot===null?volumeDepthTarget:volumeShadowTargets[shadowSlot]","volumeShadowTargets[i]?.dispose()"])assert.ok(c.includes(m),m);
 for(const m of ["shadowSlot>=2","r.shadowCaster&&r.shadowScope?.includes(row.lightId??row.id)","surface.renderVolumeDepth(scene,lightCamera,512,512,slot)","beam.bind(null,null)"])assert.ok(s.includes(m),m);
 for(const m of ["lightCamera.lookAt(target)","lightCamera.updateMatrixWorld(true)","remaining*=attenuation","uniforms.beamShadowStrength.value=texture&&camera?shadowStrength:0"])assert.ok(l.includes(m),m);
});
