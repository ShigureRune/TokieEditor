const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs");
const L=require("../engine/tokie-lights.js"),R=require("../engine/tokie-light-render.js"),C=require("../engine/tokie-camera.js");
const rad=Math.PI/180,rig=C.defaultItem(),basis=R.skyBasis(rig,C.itemViewPoint),width=1920,height=1080,f=height/(2*Math.tan(rig.fov*rad/2));
const raw=["sun","moon","stars","atmosphere"].map(type=>({item:L.createSky(type)}));
const at=minute=>L.applySkyClock(raw,L.skyClock({...L.createSky("time").props,skyTimeStart:minute},0));
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-7, a+" != "+b);
test("catalog reference star follows exactly the Sun and Moon daily paths",()=>{
 for(const minute of [960,990,1020,1050,270,285,300,315]){
  const [sun,moon,stars,atmosphere]=at(minute),pitch=stars.skyClockRotationX*rad;
  const body=minute>=720?sun:moon,reference=minute>=720?{x:0,y:-1,z:0}:{x:0,y:1,z:0};
  const q=R.starProjection(reference,basis,0,f,width,height,pitch),p=R.celestialProjection(body.item.props,rig,width,height,C.itemViewPoint);
  if(!q||!p)continue;
  near(q.x,p.x);near(q.y,p.y);
  const direction=R.direction3(sun.item.props).map(v=>-v);
  direction.forEach((v,i)=>near(v,atmosphere.skySunDirection[i]));
 }
 for(const [m,ref,idx] of [[1020,{x:0,y:-1,z:0},0],[300,{x:0,y:1,z:0},1]]){
  const rows=at(m),q=R.starProjection(ref,basis,0,f,width,height,rows[2].skyClockRotationX*rad),p=R.celestialProjection(rows[idx].item.props,rig,width,height,C.itemViewPoint);
  assert.ok(q&&p);near(q.x,p.x);near(q.y,p.y);
 }
});
test("star azimuth stays manual, and daily rotation wraps continuously",()=>{
 const original={item:L.createSky("stars",{starRotation:37})},clock=L.createSky("time").props;
 const [a]=L.applySkyClock([original],L.skyClock({...clock,skyTimeStart:0,skyTimeRate:3600},0));
 const [b]=L.applySkyClock([original],L.skyClock({...clock,skyTimeStart:0,skyTimeRate:3600},24));
 assert.equal(a.item.props.starRotation,37);assert.equal(b.item.props.starRotation,37);
 assert.equal(a.skyClockRotationX,b.skyClockRotationX);assert.equal(original.skyClockRotationX,undefined);
 assert.equal(L.applySkyClock([original],null)[0],original);
 const s={x:0,y:0,z:-1};
 assert.ok(R.starProjection(s,basis,.1,f,width,height).x<width/2);
 assert.ok(R.starProjection(s,basis,0,f,width,height,.1).y>height/2);
});
test("painted star positions use shared pitch and horizon fade uses rotated altitude",()=>{
 const item=L.createSky("stars",{starDensity:20,starTwinkle:0,starRotation:13}),row={item,layer:0,time:0,skyClockRotationX:63};
 const points=[],ctx={clearRect(){},save(){},restore(){},beginPath(){},arc(x,y){points.push([x,y])},fill(){},fillRect(){}};
 const canvas={getContext(){return ctx}};
 assert.ok(R.paintCelestials(canvas,[row],()=>rig,width,height,C.itemViewPoint));
 const expected=R.skyStars(20).map(s=>R.starProjection(s,basis,13*rad,f,width,height,63*rad)).filter(Boolean);
 assert.ok(expected.length>0);assert.equal(points.length,expected.length);
 points.forEach(([x,y],i)=>{near(x,expected[i].x*1280/1920);near(y,expected[i].y*1280/1920);});
 const star={...R.skyStars(1)[0],y:.8},p={...item.props,horizonFade:100};
 assert.equal(R.starAlpha(star,p,0,0),0);assert.ok(R.starAlpha(star,p,0,.8)>0);
 const h=fs.readFileSync("index.html","utf8");assert.ok(h.includes("TokieLights.applySkyClock(filtered,clock)"));
});
