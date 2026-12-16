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

test("fluorescent global volume is opt-in, scoped and independent of local fog",()=>{
 const row={id:7,layer:3,item:lights.create("fluorescent",{tubeLength:100,range:40,autoRange:false,intensity:200,tubeGlobalFogStrength:100,emitterVisible:false})};
 const medium={...fog({fogMode:"volume",intensity:450}),id:5,layer:1};
 const v=render.fluorescentVolume(row,[medium]);
 assert.equal(v.tubeRadius,40);assert.equal(v.tubeHalfLength,50);assert.equal(v.range,180);assert.equal(v.strength,2);assert.equal(v.shadowStrength,0);
 assert.deepEqual(render.fluorescentVolume(row,[medium,{...medium,id:6,volume:{}}]),v);
 for(const f of [{...medium,layer:3},{...medium,item:lights.create("fog")},{...medium,volume:{}},{...medium,item:lights.create("fog",{fogMode:"volume",enabled:false})}])assert.equal(render.fluorescentVolume(row,[f]),null);
 for(const p of [{tubeGlobalFogStrength:0},{enabled:false},{intensity:0},{targetMode:"selected",targetIds:"99"}])assert.equal(render.fluorescentVolume({...row,item:lights.create("fluorescent",{...row.item.props,...p})},[medium]),null);
 assert.equal(render.fluorescentVolume(row,[]),null);
 assert.equal(lights.defaults("fluorescent").tubeGlobalFogStrength,0);
 assert.throws(()=>lights.create("fluorescent",{tubeGlobalFogStrength:201}));
 const world={...medium,item:lights.create("fog",{fogMode:"volume",intensity:450,fogVolumeReference:100})};
 assert.ok(Math.abs(render.fluorescentVolume(row,[world]).density-v.density*.4)<1e-12);
 const shader=fs.readFileSync("engine/renderer/lighting.js","utf8");
 for(const marker of ["if(tubeVolume)","tubeHalfLength","mesh.position.set(0,range/2,0)","span-=exitOffset"])assert.ok(shader.includes(marker),marker);
});
