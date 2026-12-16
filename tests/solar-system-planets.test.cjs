const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs");
const A=require("../engine/tokie-celestial3d.js"),L=require("../engine/tokie-lights.js");
const ids=["mercury","venus","earth","mars","jupiter","saturn","uranus","neptune"];
test("JPL heliocentric solution includes eight planets with plausible J2000 radii",()=>{
 const ranges=[[.3,.47],[.71,.74],[.98,1.02],[1.37,1.67],[4.9,5.5],[8.9,10.2],[18,20.2],[29.7,30.4]];
 ids.forEach((id,i)=>{
  const v=A.heliocentric(id,2451545),d=Math.hypot(...v)/A.AU;
  assert.ok(d>=ranges[i][0]&&d<=ranges[i][1],id+" "+d);
  assert.notDeepEqual(v,A.heliocentric(id,2451910));
 });
 assert.equal(A.heliocentric("pluto",2451545),null);
});
test("calendar has Sun, Earth, Moon and seven planets in a shared local frame",()=>{
 const p=L.createSky("time",{skyDate:"2026-12-15",skyLatitude:35,skyLongitude:140,skyUtcOffset:9}).props;
 const a=A.calendarFrame(43200,p),b=A.calendarFrame(43200,{...p,skyDate:"2027-01-15"});
 assert.equal(a.system.length,10);
 assert.deepEqual(a.system.slice(0,3).map(x=>x.id),["sun","earth","moon"]);
 assert.deepEqual(a.system.slice(3).map(x=>x.id),ids.filter(x=>x!=="earth"));
 for(const x of a.system.slice(3)){
  const v=A.planetVisual(x,a.system[0],a.origin);
  assert.ok(Number.isFinite(v.magnitude)&&v.angularRadius>0&&v.phase>0&&v.phase<=1);
  assert.notDeepEqual(x.center,b.system.find(y=>y.id===x.id).center);
 }
 assert.ok(Math.abs(Math.hypot(...a.system.find(x=>x.id==="saturn").ringPole)-1)<1e-10);
 assert.equal(A.clockFrame(0).system.length,3);
});
function render(planet,{visible=true,day=false,fov=45,zoom=100}={}){
 const sun={id:"sun",center:[0,0,A.AU],radius:A.radii.sun};
 const frame={system:[sun,{id:"earth",center:[0,0,0],radius:A.radii.earth},{id:"moon",center:[0,0,A.MOON_DISTANCE],radius:A.radii.moon},planet],origin:[0,0,0],sun:day?[0,-1,0]:[0,1,0]};
 const item=L.createSky("system"),basis=[{x:1,y:0,distance:0},{x:0,y:1,distance:0},{x:0,y:0,distance:-1}];
 let pixels;const ctx={save(){},restore(){},drawImage(){}},g={createImageData(w,h){return {data:new Uint8ClampedArray(w*h*4)}},putImageData(i){pixels=i.data}};
 const canvas={ownerDocument:{createElement(){return {getContext(){return g}}}}};
 A.paint(canvas,ctx,{item,clockSurface:true,clockFrameData:frame,clockVisibility:{planets:visible}}, {x:0,y:0,z:0,fov,zoom},basis,200,200,200,200,1);
 return pixels?Array.from(pixels).filter((v,i)=>i%4===3&&v>0).length:0;
}
test("unresolved planet draws a bounded point and obeys day, horizon, and visibility",()=>{
 const planet={id:"mars",center:[0,-A.AU*.2,-A.AU],radius:3389500};
 const n=render(planet);assert.ok(n>0&&n<50,"point pixels "+n);
 assert.equal(render(planet,{visible:false}),0);
 assert.equal(render(planet,{day:true}),0);
 assert.equal(render({...planet,center:[0,A.AU*.2,-A.AU]}),0);
});
test("zoomed Saturn draws ring beyond the planet disk",()=>{
 const planet={id:"saturn",center:[0,-A.AU*.001,-A.AU],radius:58232000};
 const opts={fov:1,zoom:400};
 const disk=render(planet,opts),rings=render({...planet,ringPole:[0,.6,.8]},opts);
 assert.ok(disk>20&&rings>disk*1.5,"disk "+disk+" ring "+rings);
});
test("planet visibility is persisted and wired to the calendar sky",()=>{
 assert.equal(L.createSky("time").props.skyPlanetsVisible,true);
 assert.equal(L.createSky("time",{skyPlanetsVisible:false}).props.skyPlanetsVisible,false);
 assert.ok(fs.readFileSync("index.html","utf8").includes("planets:cp.skyPlanetsVisible!==false"));
});

test("planet texture coordinates use body axes and wrap longitude",()=>{
 const axes=A.planetTextureAxes("mars",null,0);
 for(const k of ["x","y","z"])assert.ok(Math.abs(Math.hypot(...axes[k])-1)<1e-10);
 assert.ok(Math.abs(A.planetTextureUV(axes.z,axes)[1])<1e-8);
 assert.ok(Math.abs(A.planetTextureUV(axes.x,axes)[1]-.5)<1e-8);
 const rotated=A.planetTextureAxes("mars",null,A.DAY/2);
 assert.notDeepEqual(axes.x,rotated.x);
 assert.ok(A.planetTextureAxes("moon",null,0));
 assert.equal(A.planetTextureAxes("pluto",null,0),null);
});
test("texture interpolation wraps across seam and keeps unobserved regions transparent",()=>{
 const out=[0,0,0],map={width:2,height:1,data:new Uint8ClampedArray([100,20,0,255,0,60,100,255])};
 assert.equal(A.samplePlanetTexture(map,0,.5,out),1);
 assert.deepEqual(out,[50,40,50]);
 A.samplePlanetTexture(map,1,.5,out);assert.deepEqual(out,[50,40,50]);
 map.data[7]=0;assert.equal(A.samplePlanetTexture(map,0,.5,out),.5);
 assert.deepEqual(out,[100,20,0]);
 assert.equal(A.samplePlanetTexture(map,.75,.5,out),0);
});
test("observational texture settings opt in and connect to both preview and browser export",()=>{
 const p=L.createSky("time").props;
 assert.equal(p.skyPlanetTextures,false);assert.equal(p.skyVenusRadar,false);
 assert.equal(L.createSky("time",{skyPlanetTextures:true}).props.skyPlanetTextures,true);
 const html=fs.readFileSync("index.html","utf8");
 assert.ok(html.includes("skyPlanetTextures:cp.skyPlanetTextures"));
 assert.ok(html.includes("TokieCelestial3D.downloadPlanetTextures()"));
 assert.ok(html.includes("requirePlanetTextures(objectLightRows)"));
 const sources=JSON.parse(fs.readFileSync("data/planet-texture-sources.json","utf8"));
 assert.deepEqual(sources.map(s=>s.id),[...ids,"moon"]);
 for(const source of sources)assert.ok(source.url.startsWith("https://")&&source.credit&&source.note);
});
test("texture download keeps successes and retries failed planets",async()=>{
 const urls=[],map={width:2,height:1,data:new Uint8ClampedArray(8)};
 const fetcher=async url=>{urls.push(url);return {ok:!url.includes("neptune"),status:404,blob:async()=>({})}};
 const first=await A.downloadPlanetTextures(fetcher,async()=>map);
 assert.equal(first.count,8);assert.equal(first.ready,false);assert.equal(first.errors.length,1);
 const retry=await A.downloadPlanetTextures(async url=>{urls.push(url);return {ok:true,blob:async()=>({})}},async()=>map);
 assert.equal(retry.count,9);assert.equal(retry.ready,true);assert.equal(urls.length,10);
 assert.ok(urls[9].includes("neptune"));
});

test("lunar surface map follows the Earth-facing hemisphere in legacy modes",()=>{
 const system=A.bodies(0,50),moon=system[2];
 const axes=A.lunarTextureAxes(moon,system,null,0);
 const face=moon.center.map(v=>-v/Math.hypot(...moon.center));
 const uv=A.planetTextureUV(face,axes);
 assert.ok(Math.abs(uv[0]-.5)<1e-8&&Math.abs(uv[1]-.5)<1e-8);
 const plain=A.moonSkyPixel(.5,.7),dark=A.moonSkyPixel(.5,.7,false,[90,90,87.5]);
 assert.equal(plain[3],dark[3]);assert.ok(dark[0]<plain[0]);
});
