const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs");
const L=require("../engine/tokie-lights.js"),R=require("../engine/tokie-light-render.js"),C=require("../engine/tokie-camera.js");
test("atmosphere is opt-in and compatible with old ambient light and stars",()=>{
 const a=L.createSky("atmosphere"),normal=L.create("ambient"),stars=L.createSky("stars");
 assert.equal(L.skyType(a),"atmosphere");assert.equal(a.props.intensity,30);
 assert.equal(R.hasSkyVisual({item:a}),true);assert.equal(R.hasSkyVisual({item:normal}),false);
 assert.equal(R.hasSkyVisual({item:stars}),true);assert.equal(R.hasAtmosphere({item:stars}),false);
 assert.deepEqual(L.create(a.lightType,a.props),a);
 assert.throws(()=>L.createSky("atmosphere",{skyHaze:101}));assert.throws(()=>L.createSky("atmosphere",{skyZenith:"blue"}));
 assert.equal(R.hasSkyVisual({item:L.createSky("atmosphere",{skyVisible:false})}),false);
 assert.equal(R.hasSkyVisual({item:L.createSky("atmosphere",{intensity:0})}),true);
 const animated=L.createSky("atmosphere",{skyHaze:0},[{field:"skyHaze",time:2,value:100,ease:"linear"}]);
 assert.equal(L.sample(animated,1).props.skyHaze,50);
});
test("sky rays are infinite, respond to rotation and produce a blue zenith",()=>{
 const p=R.atmospherePalette(L.createSky("atmosphere").props),rig=C.defaultItem(),basis=R.skyBasis(rig,C.itemViewPoint);
 const ray=(rig,x,y)=>R.atmosphereRay(R.skyBasis(rig,C.itemViewPoint),x,y,100);
 assert.deepEqual(ray(rig,0,0),[0,0,-1]);
 assert.deepEqual(ray(rig,50,-50),ray({...rig,x:700,y:100,z:9000},50,-50));
 assert.ok(ray(rig,0,-100)[1]<0);assert.notDeepEqual(ray({...rig,rotationX:45},0,0),ray(rig,0,0));
 const horizon=R.atmosphereRGB([0,0,-1],p),zenith=R.atmosphereRGB([0,-1,0],p);
 assert.ok(zenith[0]<horizon[0]&&zenith[2]>zenith[0]);
 assert.ok(R.atmosphereRGB([0,-1,0],p,[0,-1,0])[0]>zenith[0]);
 assert.ok(R.atmosphereRay(basis,20,30,100).every(Number.isFinite));
});
test("atmosphere shares preview and export and draws before stars and disks",()=>{
 const h=fs.readFileSync("index.html","utf8"),r=fs.readFileSync("engine/tokie-light-render.js","utf8");
 assert.ok(h.includes('"stars","atmosphere","fog"'));assert.ok(h.includes("大気（外観）"));
 assert.ok(h.includes("paintCelestials(celestialCanvas"));assert.ok(h.includes("paintCelestials(celestialExportCanvas"));
 assert.ok(r.indexOf("if(paintAtmosphere(canvas,ctx")<r.indexOf("if(paintStars(ctx,row"));
});
