const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path");
const lights=require("../engine/tokie-lights.js"),render=require("../engine/tokie-light-render.js");
const fog=props=>({item:lights.create("fog",props)});
test("old fog projects keep legacy mode and existing veil",()=>{
 const row=fog({intensity:100});
 assert.equal(row.item.props.fogMode,"legacy");
 assert.equal(render.volumetricFog([row]),null);
 assert.ok(render.fogAppearance([row]).alpha>0);
});
test("active volume media combine density and anisotropy by optical depth",()=>{
 const rows=[fog({fogMode:"volume",intensity:100,fogAnisotropy:.2}),fog({fogMode:"volume",intensity:300,fogAnisotropy:.6}),fog({intensity:10000}),fog({fogMode:"volume",enabled:false,intensity:10000})];
 const v=render.volumetricFog(rows);
 assert.ok(Math.abs(v.density-(1-Math.exp(-400/450)))<1e-12);
 assert.ok(Math.abs(v.anisotropy-.5)<1e-12);
 assert.equal(render.volumetricFog([fog({fogMode:"volume",intensity:0})]),null);
});
test("fog settings are validated and animatable",()=>{
 assert.throws(()=>fog({fogMode:"unknown"}));
 assert.throws(()=>fog({fogAnisotropy:.9}));
 const item=lights.create("fog",{fogMode:"volume",fogAnisotropy:0},[{time:2,field:"fogAnisotropy",value:.8,ease:"linear"}]);
 assert.equal(lights.sample(item,1).props.fogAnisotropy,.4);
});
test("volume shader uses a bounded ray integral and preserves the legacy path",()=>{
 const read=p=>fs.readFileSync(path.join(__dirname,"..",p),"utf8");
 const shader=read("engine/renderer/lighting.js"),html=read("index.html"),model=read("engine/tokie-model-preview.js");
 for(const marker of ["new THREE.BoxGeometry(2,1,2)","for(int i=0;i<24;i++)","remaining*=attenuation","THREE.BackSide","camera.getWorldDirection(direction)","legacy.update(range,angle,color,enabled?0:strength)"])assert.ok(shader.includes(marker),marker);
 assert.ok(html.includes('["3D霧",["fogMode","fogAnisotropy","fogDistance","fogMultipleScattering"]]'));
 assert.ok(html.includes("let volumeBudget=2"));
 assert.ok(model.includes("e.color,beam.opacity||0,beam.volume"));
});
