const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path"),vm=require("node:vm");
const ep=vm.runInNewContext(fs.readFileSync(path.join(__dirname,"../engine/environment-particles.js"),"utf8")+"\nEnvironmentParticles");
test("separate categories and legacy keys",()=>{
 assert.equal(Object.keys(ep.names).filter(ep.isDissolve).length,7);
 assert.equal(ep.particleCategory("shatterLight"),"legacy");
 assert.equal(ep.particleCategory("shatterAsh"),"legacy");
 assert.equal(ep.particleCategory("glass"),"shatter");
 assert.equal(ep.particleCategory("shatter3d"),"shatter");
 assert.equal(ep.particleCategory("dissolveLight"),"dissolve");
 assert.throws(()=>ep.normalize({type:"dissolveLight",crackTime:10}));
 assert.throws(()=>ep.normalize({type:"dissolveLight",direction:1.5}));
 assert.throws(()=>ep.normalize({type:"shatter3d",sourceWidth:200}));
});
test("deterministic particle samples and draw",()=>{
 let stack=0,draws=0;
 const ctx=new Proxy({save(){stack++},restore(){stack--},createRadialGradient(){return {addColorStop(){}}}},{get(o,k){return o[k]??((...args)=>{assert.ok(args.filter(a=>typeof a==="number").every(Number.isFinite));draws++});}});
 for(const type of Object.keys(ep.names).filter(k=>ep.isDissolve(k)&&k!=="dissolveBurn")){
  const p=ep.normalize({type});
  for(const t of [0,.3,1,2,3,4]){
   for(let i=0;i<p.count;i++){
    const q=ep.dissolvePose(p,i,t,960,540);
    assert.deepEqual(q,ep.dissolvePose(p,i,t,960,540));
    assert.ok(Object.values(q).every(Number.isFinite));
    assert.ok(q.alpha>=0&&q.alpha<=1);
   }
   ep.draw(ctx,p,t,960,540,Math.min(p.count,100));
   assert.equal(stack,0);
  }
 }
 assert.ok(draws>0);
});
