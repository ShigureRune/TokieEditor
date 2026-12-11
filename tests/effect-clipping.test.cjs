const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path"),vm=require("node:vm");
const ep=vm.runInNewContext(fs.readFileSync(path.join(__dirname,"../engine/environment-particles.js"),"utf8")+"\nEnvironmentParticles");
test("all presets have clip policy and four mode overrides",()=>{
 for(const type of Object.keys(ep.names)){
  const defaults=ep.clipParts(type);
  for(const mode of ["auto","all","none","custom"]){
   const parts=Object.fromEntries(Object.keys(defaults).map(k=>[k,!defaults[k]])),c={...ep.normalizeClip(type,{mode,parts}),defaults};
   for(const k of Object.keys(defaults))assert.equal(ep.clipEnabled(c,k),mode==="all"||mode==="auto"&&defaults[k]||mode==="custom"&&!defaults[k]);
  }
 }
 assert.equal(ep.clipParts("flame").effect,true);assert.equal(ep.clipParts("snow").effect,false);
 assert.equal(ep.clipParts("dissolveBurn").embers,false);assert.equal(ep.clipParts("shatter3d").cracks,true);
 assert.throws(()=>ep.normalizeClip("snow",{parts:{invalid:true}}));
 assert.throws(()=>ep.normalizeClip("snow",{feather:201}));
});
test("all component passes execute in a mock canvas",()=>{
 let stack=0;const gradient=()=>({addColorStop(){}});
 const ctx=new Proxy({save(){stack++},restore(){stack--},createRadialGradient:gradient,createLinearGradient:gradient},{get(o,k){return o[k]??((...args)=>{assert.ok(args.filter(a=>typeof a==="number").every(Number.isFinite));});}});
 for(const type of Object.keys(ep.names)){
  const p=ep.normalize({type});
  for(const part of Object.keys(ep.clipParts(type)))for(const t of [0,.1,.5,1,3]){
   ep.drawAttachedPass(ctx,p,t,960,540,Math.min(p.count,50),part,()=>true);assert.equal(stack,0);
  }
 }
});
test("billboard is independent and not drawn through attached effect pass",()=>{const p=ep.normalize({type:ep.billboardType});ep.drawAttachedPass(new Proxy({},{get(){throw Error("attached renderer must not touch canvas");}}),p,.5,960,540,10,"effect",()=>true);});
