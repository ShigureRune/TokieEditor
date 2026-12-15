const test=require("node:test"),assert=require("node:assert/strict");
const R=require("../engine/tokie-light-render.js"),L=require("../engine/tokie-lights.js");
const sun=alt=>[0,-Math.sin(alt*Math.PI/180),Math.cos(alt*Math.PI/180)];
const ray=e=>sun(e);
function palette(a){
 const clock=L.clockAtSun(L.skyClock(L.createSky("time").props,0),sun(a));
 return R.atmospherePalette(L.applySkyClock([{item:L.createSky("atmosphere")}],clock)[0].item.props);
}
const sample=(a,e)=>R.atmosphereRGB(ray(e),palette(a),sun(a)),sum=c=>c.reduce((a,b)=>a+b,0);
test("twilight ground is shaded, horizon is continuous, and upper sky stays blue",()=>{
 const h=sample(0,0),g=sample(0,-25),z=sample(0,25),rose=sample(0,7);
 assert.ok(h[0]>h[1]&&h[1]>h[2]);
 assert.ok(sum(g)<sum(h)*.4);
 assert.ok(z[2]>z[0]&&z[2]>z[1]);
 assert.ok(rose[0]>rose[1]&&rose[2]>rose[1]);
 const a=sample(0,-.001),b=sample(0,.001);
 assert.ok(a.every((v,i)=>Math.abs(v-b[i])<=1));
});
test("late twilight fades, night ground does not rebrighten, and off keeps the authored ground",()=>{
 assert.ok(sum(sample(-10,0))<sum(sample(-6,0)));
 assert.ok(sum(sample(-16,-90))<=sum(sample(-6,-90)));
 const p={...palette(0),twilight:0};
 assert.ok(R.atmosphereRGB(ray(-90),p,sun(0)).every((v,i)=>Math.abs(v-p.ground[i])<=1));
 const a=sample(-.5001,7),b=sample(-.4999,7);assert.ok(a.every((v,i)=>Math.abs(v-b[i])<=1));
 const noon=palette(90);assert.deepEqual(R.atmosphereRGB(ray(90),noon),noon.zenith);
});
