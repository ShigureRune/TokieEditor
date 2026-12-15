const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs");
const A=require("../engine/tokie-celestial3d.js"),L=require("../engine/tokie-lights.js"),R=require("../engine/tokie-light-render.js"),C=require("../engine/tokie-camera.js");
test("daylight lunar dark side is transparent, lit side pale, night and occultation remain opaque",()=>{
 assert.equal(A.moonSkyPixel(0,1)[3],0);
 const bright=A.moonSkyPixel(1,1);assert.ok(bright[0]>230&&bright[1]>230&&bright[2]>230&&bright[3]===1);
 assert.equal(A.moonSkyPixel(0,0)[3],1);
 assert.equal(A.moonSkyPixel(0,.5)[3],.5);
 assert.equal(A.moonSkyPixel(0,1,true)[3],1);
 assert.ok(A.moonSkyPixel(.25,1)[3]>0&&A.moonSkyPixel(.25,1)[3]<1);
});
function render(frame,opacity){
 const az=Math.atan2(-frame.moon[0],frame.moon[2])*180/Math.PI;
 const rig={...C.defaultItem(),x:0,y:0,z:0,rotationX:Math.asin(-frame.moon[1])*180/Math.PI,rotationY:180-az,rotationZ:0,fov:15,zoom:400};
 const size=240;let pixels;
 const ctx={save(){},restore(){},drawImage(){}},g={createImageData(w,h){return {data:new Uint8ClampedArray(w*h*4)}},putImageData(i){pixels=i.data}};
 const canvas={ownerDocument:{createElement(){return {getContext(){return g}}}}};
 A.paint(canvas,ctx,{item:L.createSky("system"),clockSurface:true,clockFrameData:frame,clockVisibility:{sun:1,moon:1,earth:0}},rig,R.skyBasis(rig,C.itemViewPoint),size,size,size,size,opacity);
 return pixels;
}
test("calendar daytime crescent raster drops opaque black pixels while retaining sunlit pixels",()=>{
 const p=L.createSky("time",{skyDate:"2026-12-15",skyLatitude:35,skyLongitude:140,skyUtcOffset:9}).props;
 const f=A.calendarFrame(773*60,p),old=render(f,0),day=render(f,1);
 let darkOld=0,blackDay=0,brightDay=0,removed=0;
 for(let i=0;i<old.length;i+=4){
  if(old[i+3]&&old[i]<10){darkOld++;if(!day[i+3])removed++;}
  if(day[i+3]&&day[i]<10)blackDay++;
  if(day[i+3]>100&&day[i]>230)brightDay++;
 }
 assert.ok(darkOld>100&&removed>darkOld*.9&&blackDay===0&&brightDay>100);
});
test("aligned solar eclipse still renders an opaque foreground silhouette",()=>{
 const origin=[0,-A.radii.earth-2,0],dir=[0,-Math.SQRT1_2,-Math.SQRT1_2];
 const system=[{id:"sun",center:origin.map((v,i)=>v+dir[i]*A.AU),radius:A.radii.sun},{id:"earth",center:[0,0,0],radius:A.radii.earth},{id:"moon",center:origin.map((v,i)=>v+dir[i]*A.MOON_DISTANCE),radius:A.radii.moon}];
 const data=render({origin,system,sun:dir,moon:dir},1);
 const i=(120*240+120)*4;assert.ok(data[i+3]===255&&data[i]<10);
});
test("shared sky compositor passes actual painted atmosphere opacity to physical Moon",()=>{
 const source=fs.readFileSync("engine/tokie-light-render.js","utf8");
 assert.ok(source.includes("width,height,w,h,atmosphereOpacity)||painted"));
 assert.ok(source.includes("moonTexture(canvas.ownerDocument,p.moonPhase,daylight)"));
});
