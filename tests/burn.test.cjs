const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path"),vm=require("node:vm");
const ep=vm.runInNewContext(fs.readFileSync(path.join(__dirname,"../engine/environment-particles.js"),"utf8")+"\nEnvironmentParticles");
test("burn front, mask and settings",()=>{
 const p=ep.normalize({type:"dissolveBurn"});
 assert.equal(p.direction,1);assert.equal(ep.particleCategory(p.type),"dissolve");
 assert.equal(ep.burnClip(0,4,1),"none");
 assert.equal(ep.burnClip(4,4,1),"inset(0 0 100% 0)");
 assert.ok(ep.burnClip(1,4,1).startsWith("polygon("));
 assert.ok(ep.burnEdge(1,.5,.2)>ep.burnEdge(1,.5,.8));
 assert.throws(()=>ep.normalize({type:"dissolveBurn",flameColor:"bad"}));
 assert.throws(()=>ep.normalize({type:"flame",flameColor:"#ffffff"}));
 assert.throws(()=>ep.normalize({type:"dissolveBurn",flameHeight:-1}));
});
test("burn deterministic poses, finite draw and balanced canvas",()=>{
 let stack=0,calls=0;
 const gradient=()=>({addColorStop(){}});
 const ctx=new Proxy({save(){stack++},restore(){stack--},createRadialGradient:gradient,createLinearGradient:gradient},{get(o,k){return o[k]??((...args)=>{assert.ok(args.filter(a=>typeof a==="number").every(Number.isFinite));calls++});}});
 for(let direction=0;direction<=4;direction++){
  const p=ep.normalize({type:"dissolveBurn",direction});
  for(const t of [0,.2,1,2,3,3.9,4,5]){
   for(let i=0;i<p.count;i++){const q=ep.burnPose(p,i,t,960,540);assert.deepEqual(q,ep.burnPose(p,i,t,960,540));assert.ok(Object.values(q).filter(v=>typeof v==="number").every(Number.isFinite));assert.ok(q.alpha>=0&&q.alpha<=1);}
   ep.draw(ctx,p,t,960,540,200);assert.equal(stack,0);
  }
 }
 assert.ok(calls>0);
});
