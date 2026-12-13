const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path"),vm=require("node:vm");
const root=path.join(__dirname,".."),source=fs.readFileSync(path.join(root,"engine/environment-particles.js"),"utf8"),particles=vm.runInNewContext(source+"\nEnvironmentParticles");

test("particle chain defaults and normalizes a bounded shatter-to-ash sequence",()=>{
 const p=particles.defaultParticleChain();
 assert.equal(p.type,"particleChain");
 assert.equal(particles.particleCategory(p.type),"environment");
 assert.deepEqual(Array.from(p.stages,stage=>stage.type),["shatter3d","flame","dissolveAsh","disappear"]);
 assert.equal(particles.particleChainDuration(p),4.25);
 assert.equal(particles.normalize(p).stages.length,4);
 assert.equal(particles.particleChainRenderCount(p),300);
 assert.equal(particles.cost(p.type),12);
});

test("chain stages preserve validated effect settings and move through time deterministically",()=>{
 const p=particles.normalize({type:"particleChain",stages:[
  {type:"shatter3d",duration:1,settings:{seed:42,count:80}},
  {type:"flame",duration:.8,settings:{color:"#ff4400",count:90}},
  {type:"dissolveAsh",duration:1.2},
  {type:"disappear",duration:.5}
 ]});
 assert.equal(p.stages[0].settings.seed,42);
 for(const [time,expected] of [[0,{index:0,time:0}],[1,{index:1,time:0}],[1.8,{index:2,time:0}],[3,{index:3,time:0}]])assert.deepEqual(JSON.parse(JSON.stringify(particles.particleChainStageAt(p.stages,time))),expected);
 assert.equal(particles.particleChainStageAt(p.stages,3.5),null);
});

test("chain rejects missing source, invalid order, bad settings, and excessive stages",()=>{
 const defaults=particles.defaultParticleChain().stages;
 const tooMany=[{type:"shatter3d",duration:1},...Array.from({length:8},()=>({type:"flame",duration:1}))];
 for(const stages of [[],defaults.slice(1),[{type:"shatter3d",duration:1},{type:"disappear",duration:.5},{type:"flame",duration:1}],tooMany,[{type:"shatter3d",duration:1},{type:"shatter3d",duration:1}]])assert.throws(()=>particles.normalize({type:"particleChain",stages}));
 assert.throws(()=>particles.normalize({type:"particleChain",stages:[{type:"shatter3d",duration:1,settings:{count:801}},{type:"flame",duration:1}]}));
 assert.throws(()=>particles.normalize({type:"particleChain",stages:[{type:"shatter3d",duration:30},{type:"flame",duration:30},{type:"dissolveAsh",duration:30},{type:"flame",duration:30},{type:"flame",duration:1}]}));
 assert.throws(()=>particles.normalize({type:"particleChain",stages:[{type:"flame",duration:1},{type:"shatter3d",duration:1}]}));
});

test("particle inspector routes the chain through normal project settings and canvas rendering",()=>{
 const html=fs.readFileSync(path.join(root,"index.html"),"utf8");
 for(const text of ["particleChainType","normalizeParticleChain","chainAlphaPoints","drawChainFlame","drawChainAsh","drawParticleChainOperator","particleChainStageAt","particleChainPanel","particleChainApply","particleChainRenderCount(p)"])assert.ok(source.includes(text)||html.includes(text),text);
 assert.ok(html.includes("particleSettings(c)")&&html.includes("finishNormalHistory(before,\"粒子設定変更\")"));
});
