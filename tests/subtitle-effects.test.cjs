const test=require("node:test"),assert=require("node:assert/strict"),sub=require("../engine/subtitle-effects.js");
test("36 individual and 10 emotion presets are deterministic and finite",()=>{
 assert.equal(Object.keys(sub.names).length,36);assert.equal(Object.keys(sub.tags).length,10);
 for(const preset of [...Object.keys(sub.names),...Object.keys(sub.tags)])for(const unit of ["character","line"])for(const strength of [0,100,200])for(const t of [0,.05,.3,1,4]){
  const p=sub.normalize({preset,unit,strength}),v=sub.sample(p,t,4,2,6,"𒉼","𒉼𒉼𒉼");
  assert.ok(Object.values(v).filter(x=>typeof x==="number").every(Number.isFinite));assert.ok(v.opacity>=0&&v.opacity<=1);assert.deepEqual(v,sub.sample(p,t,4,2,6,"𒉼","𒉼𒉼𒉼"));
 }
});
test("motion, reveal, confetti and validation",()=>{
 assert.notEqual(sub.sample(sub.defaults("tremble"),.08,2,0,1).x,sub.sample(sub.defaults("tremble"),.2,2,0,1).x);
 const p=sub.defaults("slowType");assert.equal(sub.sample(p,0,2,3,5).opacity,0);assert.equal(sub.sample(p,2,2,3,5).opacity,1);
 assert.equal(sub.confetti(sub.defaults("happy"),.1).length,16);assert.equal(sub.confetti(sub.defaults("happy"),2).length,0);
 assert.throws(()=>sub.normalize({preset:"bad"}));assert.throws(()=>sub.normalize({preset:"laugh",speed:0}));assert.throws(()=>sub.normalize({preset:"laugh",strength:201}));
 assert.equal(sub.split("𒉼𒉼").length,2);
});