const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs");
const L=require("../engine/tokie-lights.js"),R=require("../engine/tokie-light-render.js"),C=require("../engine/tokie-camera.js");
const rig=C.defaultItem(),project=p=>R.celestialProjection(p,rig,1920,1080,C.itemViewPoint),controller={id:1,layer:3};
test("new/reset standalone Sun and Moon project inside the default camera",()=>{
 const a=L.createSky("sun"),b=L.createSky("moon"),sun=project(a.props),moon=project(b.props);
 assert.ok(sun&&moon);assert.ok(sun.y<540&&moon.y<540);assert.ok(Math.abs(sun.x-moon.x)>100);
 assert.deepEqual(L.reset(L.createSky("sun",{rotationX:0})),a);
 assert.deepEqual(L.reset(L.createSky("moon",{rotationX:0})),b);
 assert.equal(project(L.createSky("sun",{rotationX:0}).props),null);
});
function timeline(minute){
 return L.applySkyClock(L.withClockNight(L.withClockSun(L.withClockAtmosphere([],controller),controller),controller,1),L.skyClock({...L.createSky("time").props,skyTimeStart:minute},0));
}
test("time supplies Moon and stars without duplicating or illuminating scene",()=>{
 const night=timeline(300),noon=timeline(720);
 assert.ok(night.find(x=>L.skyType(x.item)==="moon").item.props.intensity>0);
 assert.ok(night.find(x=>L.skyType(x.item)==="stars").item.props.starOpacity>0);
 assert.equal(noon.find(x=>L.skyType(x.item)==="moon").item.props.intensity,0);
 assert.equal(noon.find(x=>L.skyType(x.item)==="stars").item.props.starOpacity,0);
 assert.ok(night.every(x=>!R.affectsRow(x,7,0)));assert.equal(R.suppressesNeutralLight(night,0),false);
 const explicit=[{item:L.createSky("moon",{enabled:false})},{item:L.createSky("stars")}];
 assert.equal(L.withClockNight(explicit,controller),explicit);
 const physical=[{item:L.createSky("system")}];assert.equal(L.withClockNight(physical,controller),physical);
});
function fakeCanvas(){
 const counts={arcs:0,draws:0,images:0,litMoon:0};
 const gradient={addColorStop(){}},ctx={clearRect(){},save(){},restore(){},drawImage(){counts.draws++;},createRadialGradient(){return gradient;},fillRect(){},beginPath(){},arc(){counts.arcs++;},fill(){},translate(){},rotate(){}};
 const doc={createElement(){const c={width:0,height:0,getContext(){return {createImageData(w,h){return {data:new Uint8ClampedArray(w*h*4)}},putImageData(img){counts.images++;if(c.width===160&&c.height===160){const i=(80*160+80)*4;counts.litMoon=img.data[i];}}}}};return c;}};
 return {canvas:{getContext(){return ctx;},ownerDocument:doc},counts};
}
test("shared canvas renderer draws standalone Sun disk, Moon texture and star field",()=>{
 const paint=type=>{const {canvas,counts}=fakeCanvas();assert.equal(R.paintCelestials(canvas,[{item:L.createSky(type),time:0,layer:0}],()=>rig,1920,1080,C.itemViewPoint),true);return counts;};
 assert.equal(paint("sun").arcs,1);
 const moon=paint("moon");assert.equal(moon.draws,1);assert.ok(moon.litMoon>100);
 assert.ok(paint("stars").arcs>10);
});
test("night clock draws moon and stars in the same sky",()=>{
 const {canvas,counts}=fakeCanvas(),rows=timeline(300);
 assert.equal(R.paintCelestials(canvas,rows,()=>rig,1920,1080,C.itemViewPoint),true);
 assert.ok(counts.arcs>10);assert.ok(counts.draws>=2);
 assert.ok(fs.readFileSync("index.html","utf8").includes("TokieLights.withClockNight(TokieLights.withClockSun"));
});

test("hidden celestial disks do not consume the four visible disk slots",()=>{
 const row=(id,props)=>({id,layer:0,time:0,item:L.create("directional",{directionalMode:"sun",rotationX:90,...props})});
 const hidden=[row(1,{celestialVisible:false}),row(2,{enabled:false}),row(3,{intensity:0}),row(4,{celestialOpacity:0})];
 const {canvas,counts}=fakeCanvas();
 assert.equal(R.paintCelestials(canvas,hidden,()=>rig,320,180,C.itemViewPoint),false);
 assert.equal(counts.arcs,0);
 assert.equal(R.paintCelestials(canvas,[...hidden,row(5,{})],()=>rig,320,180,C.itemViewPoint),true);
 assert.equal(counts.arcs,1);
 const h=fs.readFileSync("index.html","utf8");
 assert.ok(h.includes("paintCelestials(celestialCanvas,rows,fogCamera"));
 assert.ok(h.includes("paintCelestials(celestialExportCanvas,objectLightRows,fogCamera"));
});
