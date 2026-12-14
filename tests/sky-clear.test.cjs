const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs");
const L=require("../engine/tokie-lights.js"),R=require("../engine/tokie-light-render.js"),C=require("../engine/tokie-camera.js");
const controller={id:1,layer:2},clock=minute=>L.skyClock({...L.createSky("time").props,skyTimeStart:minute},0);
const rows=minute=>L.applySkyClock(L.withClockSun(L.withClockAtmosphere([],controller),controller),clock(minute));
test("clock adds a bright visual-only sun without duplicates or unintended lighting",()=>{
 const noon=rows(720),night=rows(0),sun=noon[1];
 assert.equal(L.skyType(sun.item),"sun");assert.equal(sun.item.props.intensity,100);
 assert.equal(night[1].item.props.intensity,0);assert.equal(R.affectsRow(sun,3,0),false);
 assert.equal(R.suppressesNeutralLight(noon,0),false);
 assert.equal(sun.item.props.volumeStrength,0);
 for(const type of ["sun","system"]){const explicit=[{item:L.createSky(type)}];assert.equal(L.withClockSun(explicit,controller),explicit);}
 assert.equal(L.withClockSun([],null).length,0);
});
test("clear sky has a stronger blue gradient and restrained halo",()=>{
 const p=R.atmospherePalette(L.createSky("atmosphere").props),e=.25,ray=[0,-e,-Math.sqrt(1-e*e)];
 const blue=R.atmosphereRGB(ray,p),horizon=R.atmosphereRGB([0,0,-1],p);
 assert.ok(blue[0]<80&&blue[2]>blue[0]*2);assert.ok(horizon[0]>blue[0]+90);
 const halo=R.atmosphereRGB(ray,p,ray,{strength:0});
 assert.ok(halo[0]-blue[0]<45);
});
test("real render path paints an in-frame crisp disk, not just atmospheric glow",()=>{
 const noon=rows(720),evening=rows(1020),rig=C.defaultItem(),sun=evening[1];
 const q=R.celestialProjection(sun.item.props,rig,1920,1080,C.itemViewPoint);
 assert.ok(q&&q.r>10);assert.equal(R.celestialProjection(noon[1].item.props,rig,1920,1080,C.itemViewPoint),null);
 let arcs=0,draws=0;const gradient={addColorStop(){}};
 const ctx={clearRect(){},save(){},restore(){},drawImage(){draws++;},createRadialGradient(){return gradient;},fillRect(){},beginPath(){},arc(){arcs++;},fill(){}};
 const g={createImageData(w,h){return {data:new Uint8ClampedArray(w*h*4)}},putImageData(){}};
 const canvas={getContext(){return ctx;},ownerDocument:{createElement(){return {getContext(){return g;}}}}};
 assert.equal(R.paintCelestials(canvas,evening,()=>rig,1920,1080,C.itemViewPoint),true);
 assert.equal(arcs,1);assert.equal(draws,1);
 assert.ok(fs.readFileSync("index.html","utf8").includes("TokieLights.withClockSun(TokieLights.withClockAtmosphere"));
});
