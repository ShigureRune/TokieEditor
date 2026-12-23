const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs");
const A=require("../engine/tokie-celestial3d.js"),L=require("../engine/tokie-lights.js"),R=require("../engine/tokie-light-render.js");

test("solar photosphere stays white at the center and warms toward the limb",()=>{
 const center=A.solarSurfaceColor(1),middle=A.solarSurfaceColor(.5),edge=A.solarSurfaceColor(0);
 assert.ok(center.every(c=>c>=250));
 assert.ok(center[1]>middle[1]&&middle[1]>edge[1]);
 assert.ok(center[2]>middle[2]&&middle[2]>edge[2]);
 assert.deepEqual(A.solarSurfaceColor(-1),edge);
});
test("mean radii, distance, full, new and quarter phases",()=>{
 const full=A.bodies(0,50),fresh=A.bodies(0,0),quarter=A.bodies(0,25);
 assert.equal(Math.hypot(...full[0].center),A.AU);assert.ok(Math.abs(Math.hypot(...full[2].center)-A.MOON_DISTANCE)<1e-6);
 assert.equal(full[1].radius,6371000);assert.equal(full[2].radius,1737400);assert.equal(full[0].radius,695700000);
 const phase=s=>A.illuminatedFraction(s[2],s[0],s[1].center);
 assert.ok(phase(full)>.99);assert.ok(phase(fresh)<.01);assert.ok(Math.abs(phase(quarter)-.5)<.01);
 assert.ok(phase(A.bodies(A.MONTH*A.DAY/2,0))>.99);
});
test("sphere intersection, direct illumination, night and aligned eclipse",()=>{
 const system=A.bodies(0,50),earth=system[1],radius=earth.radius;
 assert.equal(A.hit([0,0,radius*3],[0,0,-1],earth),radius*2);
 assert.equal(A.hit([0,0,radius*3],[0,1,0],earth),null);
 assert.ok(A.surfaceLight([radius,0,0],[1,0,0],earth,system,false)>.99);
 assert.equal(A.surfaceLight([-radius,0,0],[-1,0,0],earth,system),0);
 const aligned=A.bodies(0,0);aligned[2].center=[A.MOON_DISTANCE,0,0];
 assert.equal(A.surfaceLight([radius,0,0],[1,0,0],aligned[1],aligned,true),0);
 assert.ok(A.surfaceLight([radius,0,0],[1,0,0],aligned[1],aligned,false)>.99);
 assert.ok(Math.abs(R.direction3(A.incomingRotation(system))[0]+1)<1e-10);
});
test("observer and saved Sky model",()=>{
 const s=A.bodies(0,50),pose=A.pose(s,"earthMoon",{x:0,y:0,z:0});
 assert.ok(Math.abs(Math.hypot(...pose.origin)-A.radii.earth-10000)<1e-6);
 const a=L.createSky("system");assert.equal(L.skyType(a),"system");assert.equal(a.props.intensity,0);
 assert.equal(R.hasSkyVisual({item:a}),true);assert.deepEqual(L.create(a.lightType,a.props),a);
 assert.throws(()=>L.createSky("system",{systemPhase:101}));
 const h=fs.readFileSync("index.html","utf8");for(const marker of ["tokie-celestial3d.js","TokieCelestial3D.bodies(physical.systemSeconds","systemSeconds:clock?.totalSeconds??time","実物大3D天体"])assert.ok(h.includes(marker),marker);
});
test("analytic sphere raster draws lit and dark surface with opaque depth",()=>{
 const item=L.createSky("system"),basis=[{x:1,y:0,distance:0},{x:0,y:1,distance:0},{x:0,y:0,distance:-1}];
 let pixels,draws=0;const ctx={save(){},restore(){},drawImage(){draws++;}},g={createImageData(w,h){return {data:new Uint8ClampedArray(w*h*4)}},putImageData(i){pixels=i.data}};
 const canvas={ownerDocument:{createElement(){return {getContext(){return g}}}}};
 assert.equal(A.paint(canvas,ctx,{item,systemSeconds:0},{x:0,y:0,z:0,fov:45,zoom:100},basis,80,60,80,60),true);
 assert.equal(draws,1);let dark=0,lit=0,empty=0;
 for(let i=0;i<pixels.length;i+=4){if(!pixels[i+3])empty++;else if(pixels[i+2]<20)dark++;else if(pixels[i+2]>100)lit++;}
 assert.ok(dark>0&&lit>0&&empty>0);
});

test("clock ground frame uses real spheres and shared sidereal time",()=>{
 const a=A.clockFrame(0),b=A.clockFrame(A.DAY),noon=A.clockFrame(A.DAY/2);
 assert.ok(a.sun[1]>.99&&noon.sun[1]<-.99);
 assert.ok(a.moon[1]<-.99);assert.ok(Math.abs(a.system[2].radius-1737400)<1e-6);
 assert.ok(Math.abs(Math.hypot(...a.system[2].center)-A.MOON_DISTANCE)<1e-6);
 assert.ok(Math.abs(((b.starPitch-a.starPitch+360)%360)-360/A.YEAR)<1e-8);
 assert.ok(Math.abs(A.LUNAR_ORBIT-27.32166)<.001);
 assert.ok(Math.abs(A.SIDEREAL_DAY-86164.09)<.1);
 assert.ok(Math.abs(A.clockFrame(0,25).moonLight-.5)<.02);
 assert.ok(A.clockFrame(A.MONTH*A.DAY/2,0).moonLight>.99);
 const dir=R.direction3(A.rotationForDirection(noon.sun));dir.forEach((v,i)=>assert.ok(Math.abs(v+noon.sun[i])<1e-10));
});

test("calendar orbits, seasons, longitude and UTC offset",()=>{
 const p=L.createSky("time").props,at=(date,lat=0,lon=0,offset=0,seconds=43200,tilt=23.4393)=>A.calendarFrame(seconds,{...p,skyDate:date,skyLatitude:lat,skyLongitude:lon,skyUtcOffset:offset,skyAxialTilt:tilt});
 const june=at("2026-06-21",35),dec=at("2026-12-21",35);
 assert.ok(-june.sun[1]>-dec.sun[1]+.3);
 assert.ok(at("2026-06-21",89,0,0,0).sun[1]<0);
 assert.ok(at("2026-12-21",89).sun[1]>0);
 const a=at("2026-01-01"),b=at("2026-07-01");assert.ok(Math.hypot(...a.system[0].center)<Math.hypot(...b.system[0].center));
 assert.ok(Math.abs(Math.hypot(...a.system[2].center)-Math.hypot(...b.system[2].center))>100000);
 const tokyo=at("2026-06-21",35,135,9),same=at("2026-06-21",35,135,0,10800);
 tokyo.sun.forEach((v,i)=>assert.ok(Math.abs(v-same.sun[i])<1e-10));
 assert.ok(at("2026-03-20",0,90).sun[1]>-.1);
 assert.equal(at("2024-02-28",0,0,0,86400).jd,at("2024-02-29",0,0,0,0).jd);
 assert.ok(at("2026-06-21",35,0,0,43200,0).sun[1]>june.sun[1]);
 for(const row of tokyo.starMatrix)assert.ok(Math.abs(Math.hypot(...row)-1)<1e-10);
 assert.throws(()=>L.createSky("time",{skyDate:"2026-02-30"}));assert.throws(()=>L.createSky("time",{skyLatitude:91}));
 assert.equal(L.create("ambient",{ambientMode:"time"}).props.skyOrbitMode,"mean");
 assert.equal(p.skyOrbitMode,"calendar");
});

test("calendar sky handedness matches a south-facing camera and preserves phase",()=>{
 const C=require("../engine/tokie-camera.js");
 const p=L.createSky("time",{skyDate:"2026-12-15",skyLatitude:35,skyLongitude:140,skyUtcOffset:9}).props;
 const f=A.calendarFrame(773*60,p);
 const rig={...C.defaultItem(),x:0,y:0,z:0,rotationX:30,rotationY:0,rotationZ:0};
 const view=v=>C.itemViewPoint({x:v[0],y:v[1],z:v[2]},rig);
 assert.ok(view(f.sun).x>0&&view(f.moon).x<0);
 assert.ok(view(f.sun).distance>0&&view(f.moon).distance>0);
 assert.ok(f.moonLight>.29&&f.moonLight<.32);
 const az=v=>(Math.atan2(-v[0],v[2])*180/Math.PI+360)%360;
 assert.ok(az(f.sun)>195&&az(f.sun)<205&&az(f.moon)>120&&az(f.moon)<130);
 for(const v of [f.sun,f.moon]){
  const d=R.direction3(A.rotationForDirection(v));d.forEach((x,i)=>assert.ok(Math.abs(x+v[i])<1e-10));
 }
 const [w,d,n]=f.starMatrix,cross=[w[1]*d[2]-w[2]*d[1],w[2]*d[0]-w[0]*d[2],w[0]*d[1]-w[1]*d[0]];
 assert.ok(cross.reduce((a,v,i)=>a+v*n[i],0)<-.999999);
 const palette=R.atmospherePalette(L.createSky("atmosphere").props);
 assert.deepEqual(R.twilightState(palette,[-1,0,0],true).warm,palette.dawn);
 assert.deepEqual(R.twilightState(palette,[1,0,0],true).warm,palette.dusk);
 assert.deepEqual(R.twilightState(palette,[0,0,1]).warm,palette.dawn);
});
test("calendar waxing crescent raster is brighter on its right",()=>{
 const C=require("../engine/tokie-camera.js");
 const p=L.createSky("time",{skyDate:"2026-12-15",skyLatitude:35,skyLongitude:140,skyUtcOffset:9}).props;
 const seconds=773*60,f=A.calendarFrame(seconds,p),az=Math.atan2(-f.moon[0],f.moon[2])*180/Math.PI;
 const rig={...C.defaultItem(),x:0,y:0,z:0,rotationX:Math.asin(-f.moon[1])*180/Math.PI,rotationY:180-az,rotationZ:0,fov:15,zoom:400};
 const basis=R.skyBasis(rig,C.itemViewPoint),size=400;
 let pixels;const ctx={save(){},restore(){},drawImage(){}},g={createImageData(w,h){return {data:new Uint8ClampedArray(w*h*4)}},putImageData(i){pixels=i.data}};
 const canvas={ownerDocument:{createElement(){return {getContext(){return g}}}}};
 assert.ok(A.paint(canvas,ctx,{item:L.createSky("system"),clockSurface:true,clockCalendar:p,systemSeconds:seconds},rig,basis,size,size,size,size));
 let left=0,right=0,count=0;
 for(let y=0;y<size;y++)for(let x=0;x<size;x++){const i=(y*size+x)*4;if(pixels[i+3]){count++;if(x<size/2)left+=pixels[i];else right+=pixels[i];}}
 assert.ok(count>500&&right>left*1.5,"moon right "+right+" left "+left+" count "+count);
});
