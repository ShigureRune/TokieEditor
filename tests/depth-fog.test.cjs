const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path");
const lights=require("../engine/tokie-lights.js"),render=require("../engine/tokie-light-render.js");
const fog=props=>({item:lights.create("fog",props)});
test("distance haze is opt-in and uses a reference distance",()=>{
 assert.equal(render.depthFog([fog({intensity:450})]),null);
 const a=render.depthFog([fog({fogMode:"volume",intensity:450,fogDistance:2000,color:"#ff0000"})]);
 assert.equal(a.density,1/2000);assert.equal(a.color,"#ff0000");
 const b=render.depthFog([fog({fogMode:"volume",intensity:450,fogDistance:4000})]);
 assert.equal(b.density,a.density/2);
 assert.throws(()=>fog({fogDistance:0}));
});
test("multiple distance media combine extinction without legacy haze",()=>{
 const a=render.depthFog([fog({fogMode:"volume",intensity:450,fogDistance:1000,color:"#ff0000"}),fog({fogMode:"volume",intensity:450,fogDistance:1000,color:"#0000ff"}),fog({intensity:999999})]);
 assert.ok(Math.abs(a.density-Math.sqrt(2)/1000)<1e-12);assert.equal(a.color,"#800080");
});
test("volume ray clipping equation preserves the near segment",()=>{
 const clip=(span,exit,stop,slope)=>Math.max(0,span-Math.max(0,Math.min(span,(exit-stop)/slope)));
 assert.equal(clip(10,20,30,1),10);assert.equal(clip(10,20,15,1),5);assert.equal(clip(10,20,5,1),0);
 const source=fs.readFileSync(path.join(__dirname,"../engine/renderer/lighting.js"),"utf8");
 for(const marker of ["exitOffset=clamp","span-=exitOffset","exitOffset+span-","n*f/max","material.depthTest=!data"])assert.ok(source.includes(marker),marker);
});
test("scene depth is bounded, camera scoped, and included in render cache",()=>{
 const read=p=>fs.readFileSync(path.join(__dirname,"..",p),"utf8");
 const core=read("engine/renderer/core.js"),scene=read("engine/renderer/scene.js"),model=read("engine/tokie-model-preview.js"),html=read("index.html");
 for(const marker of ["shadowSlot===null?1:512/Math.max(w,h)","m.transparent!==true","!(m.transmission>0)","volumeDepthTarget?.dispose()"])assert.ok(core.includes(marker),marker);
 for(const marker of ["JSON.stringify(row.camera)===signature","surface.renderVolumeDepth(scene,camera,w,h)","new THREE.FogExp2","scene.fog=null","bind(null,1,1)"])assert.ok(scene.includes(marker),marker);
 assert.ok(model.includes("const volume=pass.some(r=>r.volumeBeam)"));
 assert.ok(model.includes("const depthRows=volume?ready.filter"));
 assert.ok(html.includes("objectLightRows,fogRows]=saved"));
});

test("surface haze has independent optical strength and does not alter volume scatter",()=>{
 const props={fogMode:"volume",intensity:450,fogDistance:1000,color:"#637a9b"};
 const old=fog(props),half=fog({...props,fogSurfaceStrength:25}),off=fog({...props,fogSurfaceStrength:0});
 assert.equal(lights.defaults("fog").fogSurfaceStrength,100);
 assert.equal(render.depthFog([off]),null);
 assert.equal(render.depthFog([old]).density,1/1000);
 assert.equal(render.depthFog([half]).density,1/2000);
 assert.deepEqual(render.volumetricFog([off]),render.volumetricFog([old]));
 assert.deepEqual(render.depthFog([old,off]),render.depthFog([old]));
 assert.throws(()=>fog({...props,fogSurfaceStrength:-1}));
 assert.throws(()=>fog({...props,fogSurfaceStrength:101}));
 const item=lights.create("fog",{...props,fogSurfaceStrength:0},[{time:2,field:"fogSurfaceStrength",value:100,ease:"linear"}]);
 assert.equal(lights.sample(item,1).props.fogSurfaceStrength,50);
 assert.equal(render.legacyFogAppearance([off]).alpha,0);
});
