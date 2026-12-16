const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path"),vm=require("node:vm");
const root=path.join(__dirname,".."),html=fs.readFileSync(path.join(root,"index.html"),"utf8");
const ep=vm.runInNewContext(fs.readFileSync(path.join(root,"engine/environment-particles.js"),"utf8")+"\nEnvironmentParticles");
const code=html.slice(html.indexOf("function lowerBurnScopes("),html.indexOf("function setScopePlane("));
const api=new Function("EnvironmentParticles","TokieRenderEffects",code+"\nreturn {lowerBurnScopes,lowerLayerClip,scopedBurnSettings};")(ep,require("../engine/renderer/effects.js"));
test("lower layers only, full frame, overlay opt out",()=>{
 const c={id:2,kind:"particle",layer:1,start:0,offset:0,props:{opacity:100},particle:{type:"dissolveBurn"}};
 const scopes=t=>api.lowerBurnScopes([c],t,x=>ep.normalize(x.particle));
 assert.equal(api.lowerLayerClip(scopes(0),0),"none");
 assert.ok(api.lowerLayerClip(scopes(1),0).startsWith("polygon("));
 assert.equal(api.lowerLayerClip(scopes(1),1),"none");
 assert.equal(api.lowerLayerClip(scopes(1),2),"none");
 assert.equal(api.lowerLayerClip(scopes(4),0),"inset(0 0 100% 0)");
 const p=api.scopedBurnSettings(ep.normalize(c.particle),1920,1080);
 assert.equal(p.sourceWidth,1920);assert.equal(p.sourceHeight,1080);
 assert.equal(api.lowerBurnScopes([c],1,()=>ep.normalize({type:"dissolveBurn",applyBelow:0})).length,0);
 assert.throws(()=>ep.normalize({type:"dissolveBurn",applyBelow:.5}));
});