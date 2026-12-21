const test=require("node:test"),assert=require("node:assert/strict");
const L=require("../engine/tokie-lights.js"),R=require("../engine/tokie-light-render.js");

test("integrated sky expands into independent existing render components",()=>{
 const item=L.createSky("environment",{envMoonEnabled:true,envFogEnabled:true,envStarsEnabled:true,envFogIntensity:120});
 assert.equal(L.skyType(item),"environment");
 const rows=L.expandEnvironment({id:7,layer:3,time:2,item},.5);
 assert.deepEqual(rows.map(r=>L.skyType(r.item)),["atmosphere","sun","moon","fog","stars"]);
 assert.equal(new Set(rows.map(r=>r.id)).size,5);
 assert.equal(rows[3].item.props.intensity,60);
 assert.equal(rows[3].item.props.fogMode,"volume");
 assert.equal(R.legacyFogAppearance(rows).alpha,0);
 assert.ok(R.volumetricFog([rows[3]]));
 assert.deepEqual(L.expandEnvironment({id:7,layer:3,item:L.createSky("environment",{enabled:false,envFogEnabled:true})}),[]);
});
test("component keyframes, validation and legacy skies remain supported",()=>{
 const item=L.createSky("environment",{envFogEnabled:true},[{time:2,field:"envFogIntensity",value:200,ease:"linear"}]);
 const sampled=L.sample(item,1);
 const fog=L.expandEnvironment({id:4,layer:0,time:1,item:sampled}).find(r=>L.skyType(r.item)==="fog");
 assert.equal(fog.item.props.intensity,115);
 assert.throws(()=>L.createSky("environment",{envFogIntensity:-1}));
 assert.equal(L.skyType(L.createSky("fog")),"fog");
 assert.equal(L.skyType(L.createSky("sun")),"sun");
});
