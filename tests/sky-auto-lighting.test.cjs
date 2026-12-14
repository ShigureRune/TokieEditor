const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs");
const L=require("../engine/tokie-lights.js"),R=require("../engine/tokie-light-render.js"),A=require("../engine/tokie-celestial3d.js");
const clip={id:12,layer:3};
const props=L.createSky("time").props;
const run=(sun,moon,rows=[],extra={})=>R.clockSceneLights(rows,{clip,props:{...props,...extra}},L.clockAtSun(L.skyClock(props,0),sun),{sun,moon,moonLight:1},A.rotationForDirection,L.createNew);
test("automatic sky illumination creates scoped directional and ambient rows without disks",()=>{
 const noon=run([0,-1,0],[0,1,0]);
 assert.deepEqual(noon.map(r=>r.item.lightType),["directional","ambient"]);
 assert.ok(noon.every(r=>R.affectsRow(r,7,2)&&!R.affectsRow(r,7,3)&&!R.hasSkyVisual(r)));
 assert.ok(noon[0].item.props.shadows);assert.equal(L.create("ambient",{ambientMode:"time"}).props.skyAutoLighting,false);
 const low=run([0,-.02,Math.sqrt(1-.0004)],[0,1,0]);
 assert.ok(low[0].item.props.intensity<noon[0].item.props.intensity);
 const night=run([0,1,0],[0,-1,0]);assert.equal(night[0].id,-50);assert.ok(night[1].item.props.intensity<noon[1].item.props.intensity);
});
test("explicit sky items override auto lights; disabled and normal lights stay independent",()=>{
 const rows=["sun","moon","atmosphere"].map(type=>({item:L.createSky(type,{enabled:false})}));
 assert.equal(run([0,-1,0],[0,-1,0],rows).length,0);
 assert.equal(run([0,-1,0],[0,-1,0],[],{skyAutoLighting:false}).length,0);
 assert.equal(run([0,-1,0],[0,-1,0],[{item:L.create("directional")}]).length,3);
 assert.equal(run([0,-1,0],[0,-1,0],[],{skyDirectStrength:0,skyMoonStrength:0,skyAmbientStrength:0}).length,0);
 assert.ok(fs.readFileSync("index.html","utf8").includes("TokieLightRender.clockSceneLights"));
});
