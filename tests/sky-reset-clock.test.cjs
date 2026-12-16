const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs");
const L=require("../engine/tokie-lights.js"),R=require("../engine/tokie-light-render.js");
test("reset preserves every Sky subtype, creation defaults and removes keys",()=>{
 for(const type of Object.keys(L.skyTypes)){
  const item=L.createSky(type,{intensity:7},[{field:"intensity",time:1,value:10,ease:"linear"}]);
  assert.deepEqual(L.reset(item),L.createSky(type));assert.equal(L.skyType(L.reset(item)),type);
 }
 for(const type of Object.keys(L.types).filter(t=>t!=="fog")){
  assert.deepEqual(L.reset(L.create(type,{intensity:7})),L.create(type));
 }
});
test("clock-only preview supplies a non-lighting atmosphere but explicit sky wins",()=>{
 const controller={id:1,layer:2},empty=[],rows=L.withClockAtmosphere(empty,controller);
 assert.equal(empty.length,0);assert.equal(rows.length,1);
 assert.ok(rows[0].skyPreviewOnly);assert.equal(rows[0].item.props.intensity,0);
 assert.ok(R.hasAtmosphere(rows[0]));assert.equal(R.affectsRow(rows[0],9,0),false);
 assert.equal(L.withClockAtmosphere(empty,null),empty);
 for(const item of [L.createSky("atmosphere",{enabled:false}),L.createSky("system")]){
  const explicit=[{id:3,layer:1,item}];assert.equal(L.withClockAtmosphere(explicit,controller),explicit);
 }
});
test("actual timeline sampler responds to clock changes, preview draft, seek and clip bounds",()=>{
 const html=fs.readFileSync("index.html","utf8");
 const code=html.slice(html.indexOf("function sampleLightRows(active)"),html.indexOf("function sampleFogRows("));
 const evaluate=new Function("TokieLights","TokieLightRender","TokieCompression","TokieCelestial3D","position","offlinePreview","webExportCapturing","lightPreview","readLayerSettings","lightSettings","sampleSpecialAnimation","renderCompressionFactor",code+";return sampleLightRows;"); 
 const sample=(at,c,draft=null,capturing=false)=>evaluate(L,R,{light:p=>({...p})},require("../engine/tokie-celestial3d.js"),at,false,capturing,draft,()=>({hidden:false}),c=>c.light,(c,k,p)=>p,()=>1)(at>=c.start&&at<c.start+c.length?[c]:[]);
 const c={id:1,kind:"light",layer:1,start:0,length:30,props:{visible:true},light:L.createSky("time",{skyTimeStart:720,skyTimeRate:3600,skyAutoLighting:false})};
 const noon=sample(0,c),evening=sample(6,c),night=sample(12,c),draft=sample(0,c,{clip:c,value:L.createSky("time",{skyTimeStart:1080,skyTimeRate:0})});
 assert.equal(noon.length,2);assert.ok(R.hasSkyVisual(noon[0]));assert.equal(L.skyType(noon[1].item),"system");assert.ok(noon[1].clockSurface);assert.equal(night.length,3);assert.deepEqual(night.map(v=>L.skyType(v.item)),["atmosphere","stars","system"]);assert.ok(night.every(v=>!R.affectsRow(v,7,0)));
 assert.notEqual(noon[0].item.props.skyZenith,night[0].item.props.skyZenith);
 assert.deepEqual(evening[0].skySunDirection,draft[0].skySunDirection);
 assert.deepEqual(sample(0,c,{clip:c,value:L.createSky("time",{skyTimeStart:1080,skyTimeRate:0})},true)[0].skySunDirection,noon[0].skySunDirection);
 assert.equal(sample(30,c).length,0);
 assert.ok(html.includes("c.light=TokieLights.reset(c.light)"));
 assert.ok(html.includes("celestialExportCanvas&&!ymDocument&&TokieLightRender.paintCelestials"));
});
