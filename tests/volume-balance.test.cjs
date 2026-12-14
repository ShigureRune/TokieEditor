const test=require("node:test"),assert=require("node:assert/strict");
const L=require("../engine/tokie-lights.js"),R=require("../engine/tokie-light-render.js");
const fog=props=>({item:L.create("fog",{fogMode:"volume",...props})});
test("old projects preserve gain, new presets are independent of direct light",()=>{
 for(const [type,gain] of [["spot",200],["directional",35]]){
  assert.equal(L.create(type).props.volumeStrength,100);
  assert.equal(L.createNew(type).props.volumeStrength,gain);
  assert.equal(L.createNew(type,{volumeStrength:0}).props.volumeStrength,0);
  assert.equal(L.createNew(type).props.intensity,100);
  assert.throws(()=>L.create(type,{volumeStrength:801}));
  const l=L.create(type,{volumeStrength:100},[{time:2,field:"volumeStrength",value:300,ease:"linear"}]);
  assert.equal(L.sample(l,1).props.volumeStrength,200);
 }
 assert.equal(L.switchType(L.createNew("spot"),"directional").props.volumeStrength,35);
 assert.equal(L.switchType(L.create("spot",{volumeStrength:123}),"directional").props.volumeStrength,123);
 assert.equal(R.volumeLightStrength(220),2.2);
 assert.equal(R.volumeLightStrength(220,200),4.4);
 assert.ok(Math.abs(R.volumeLightStrength(220,35)-.77)<1e-12);
 assert.equal(R.volumeLightStrength(220,0),0);
 assert.equal(R.volumeLightStrength(1e12,800),16);
 assert.equal(R.volumeLightStrength(220,NaN),0);
});
test("world optical depth agrees for equal project-space path lengths",()=>{
 const old=R.volumetricFog([fog({intensity:180})]);
 assert.equal(R.volumeMediumForRange(old,850),old);
 const m=R.volumetricFog([fog({intensity:180,fogVolumeReference:850})]);
 const spot=R.volumeMediumForRange(m,850),dir=R.volumeMediumForRange(m,4406);
 for(const path of [20,400,800]){
  const ts=Math.exp(-2*spot.density*path/850),td=Math.exp(-2*dir.density*path/4406);
  assert.ok(Math.abs(ts-td)<1e-12);
 }
 assert.ok(Math.abs(spot.density-old.density)<1e-12);
 const mixed=R.volumetricFog([fog({intensity:180}),fog({intensity:180,fogVolumeReference:850})]);
 assert.ok(Math.abs(mixed.worldFraction-.5)<1e-12);
 assert.ok(Math.abs(R.volumeMediumForRange(mixed,1700).density/mixed.density-1.5)<1e-12);
 assert.ok(R.volumeMediumForRange(m,1e12).density<=32);
 assert.throws(()=>fog({fogVolumeReference:-1}));
 assert.equal(L.create("fog").props.fogVolumeReference,0);
});
