const test=require("node:test"),assert=require("node:assert/strict");
const L=require("../engine/tokie-lights.js"),R=require("../engine/tokie-light-render.js");
const p=R.atmospherePalette(L.createSky("atmosphere").props);
const sun=a=>[0,-Math.sin(a*Math.PI/180),Math.cos(a*Math.PI/180)];
const horizon=[0,0,1],zenith=[0,-1,0];
test("spherical twilight warms low sunlight and dims beneath Earth's shadow",()=>{
 const high=R.atmosphereRGB(horizon,p,sun(2)),set=R.atmosphereRGB(horizon,p,sun(0)),late=R.atmosphereRGB(horizon,p,sun(-6));
 assert.ok(set[2]<high[2]&&set[1]<high[1]&&set[0]>set[1]);
 assert.ok(late[0]<set[0]);
 const anti=R.atmosphereRGB([0,0,-1],p,sun(0));
 assert.ok(set[0]>anti[0]&&anti[2]>set[2]);
 const z=R.atmosphereRGB(zenith,p,sun(-2));assert.ok(z[2]>z[0]);
});
test("twilight LUT interpolates solar altitude and preserves existing controls",()=>{
 const a=R.atmosphereRGB(horizon,p,sun(-.5001)),b=R.atmosphereRGB(horizon,p,sun(-.4999));
 assert.ok(a.every((v,i)=>Math.abs(v-b[i])<=1));
 assert.notDeepEqual(R.atmosphereRGB(horizon,p,sun(0)),R.atmosphereRGB(horizon,{...p,twilight:0},sun(0)));
 assert.notDeepEqual(R.atmosphereRGB(horizon,{...p,haze:0},sun(0)),R.atmosphereRGB(horizon,{...p,haze:1},sun(0)));
 for(const angle of [-18,-12,-6,0,6,12,18,90])for(const ray of [horizon,zenith,[0,1,0]])assert.ok(R.atmosphereRGB(ray,p,sun(angle)).every(v=>Number.isInteger(v)&&v>=0&&v<=255));
});
