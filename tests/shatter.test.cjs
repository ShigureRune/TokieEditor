// Run: node --test tests/shatter.test.cjs
const test=require("node:test"),assert=require("node:assert/strict"),vm=require("node:vm"),fs=require("node:fs"),path=require("node:path");
const ep=vm.runInNewContext(fs.readFileSync(path.join(__dirname,"../engine/environment-particles.js"),"utf8")+"\nEnvironmentParticles");
const modes=Object.keys(ep.names).filter(ep.isShatter);
test("10 modes, deterministic non-degenerate partition and pose",()=>{
 assert.equal(modes.length,10);
 const area=poly=>Math.abs(poly.reduce((sum,v,i)=>{const n=poly[(i+1)%poly.length];return sum+v[0]*n[1]-v[1]*n[0];},0)/2);
 for(const mode of modes){
  const p=ep.normalize({type:mode,seed:42,count:97});
  const mesh=ep.shardMesh(p.seed,p.count,p.shape);
  assert.equal(mesh.length,p.count);
  assert.ok(mesh.every(c=>area(c.poly)>0));
  assert.ok(Math.abs(mesh.reduce((a,c)=>a+area(c.poly),0)-1)<1e-9);
  for(const t of [0,.1,1,2,4])for(let i=0;i<mesh.length;i++){
   const q=ep.shardPose(p,i,mesh[i],t,960,540);
   assert.ok(Object.values(q).every(Number.isFinite));
   assert.deepEqual(q,ep.shardPose(p,i,mesh[i],t,960,540));
   assert.ok(q.alpha>=0&&q.alpha<=1);
  }
 }
});
test("validation and unchanged legacy parameters",()=>{
 assert.throws(()=>ep.normalize({type:"glass",depth:40}));
 assert.throws(()=>ep.normalize({type:"shatter3d",shape:.5}));
 assert.throws(()=>ep.normalize({type:"shatter3d",gravity:Infinity}));
 assert.equal(ep.normalize({type:"glass"}).loop,0);
 assert.equal(ep.cost("shatter3d"),12);
});
test("draw branches with mock canvas, finite coordinates",()=>{
 let stack=0,draws=0;
 const ctx=new Proxy({save(){stack++},restore(){stack--},createRadialGradient(){return {addColorStop(){}}}},{get(o,k){return o[k]??((...args)=>{assert.ok(args.filter(a=>typeof a==="number").every(Number.isFinite));draws++});}});
 for(const mode of modes){
  const p=ep.normalize({type:mode});
  for(const t of [0,p.lifetime*.2,p.lifetime*.5,p.lifetime*.9,p.lifetime,p.lifetime+1]){
   ep.draw(ctx,p,t,960,540,Math.min(p.count,200));
   assert.equal(stack,0);
  }
 }
 assert.ok(draws>0);
});
