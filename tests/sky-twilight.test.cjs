const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs");
const L=require("../engine/tokie-lights.js"),R=require("../engine/tokie-light-render.js");
const at=(minute,props={})=>L.applySkyClock([{id:1,layer:1,item:L.createSky("atmosphere",props)},{id:2,layer:2,item:L.createSky("sun")}],L.skyClock({...L.createSky("time").props,skyTimeStart:minute},0));
test("dawn and dusk track opposite solar directions and fade at night and noon",()=>{
 const dawn=at(360),dusk=at(1080),noon=at(720),night=at(0);
 assert.ok(dawn[0].skySunDirection[2]>.99);assert.ok(dusk[0].skySunDirection[2]<-.99);
 assert.ok(R.twilightStrength(dawn[0].skySunDirection)>.9);
 assert.equal(R.twilightStrength(noon[0].skySunDirection),0);assert.equal(R.twilightStrength(night[0].skySunDirection),0);
 const below=at(1140);assert.equal(below[1].item.props.intensity,0);assert.ok(R.twilightStrength(R.atmosphereSun(below[0],[]))>0);
});
test("solar horizon is warmer than antisolar horizon, sunset differs from sunrise",()=>{
 const dawn=at(360)[0],dusk=at(1080)[0],sample=(row,z)=>R.atmosphereRGB([0,0,z],R.atmospherePalette(row.item.props),row.skySunDirection);
 const a=sample(dawn,1),b=sample(dawn,-1),c=sample(dusk,-1);
 assert.ok(a[0]>b[0]&&a[2]<b[2]);assert.ok(c[1]<a[1]);
 const off=at(360,{skyTwilight:0})[0];assert.equal(R.twilightState(R.atmospherePalette(off.item.props),off.skySunDirection).strength,0);
});
test("sun scene light follows twilight without mutating original and manual sun works",()=>{
 const rows=at(360),out=R.tintAtmosphereLights(rows);
 assert.equal(rows[1].item.props.color,"#ffffff");assert.ok(out[1].item.props.color!=="#ffffff");
 assert.equal(R.tintAtmosphereLights(at(720))[1].item.props.color,"#ffffff");
 const a={item:L.createSky("atmosphere")},sun={item:L.createSky("sun",{rotationX:90,rotationY:0})};
 assert.ok(R.atmosphereSun(a,[sun])[2]<-.99);
 assert.equal(R.tintAtmosphereLights([sun])[0],sun);
 assert.throws(()=>L.createSky("atmosphere",{skyTwilight:101}));
 const h=fs.readFileSync("index.html","utf8");assert.ok(h.includes("skyAntisolarColor"));assert.ok(h.includes("TokieLightRender.tintAtmosphereLights(TokieLights.applySkyClock(filtered,clock))"));
});
