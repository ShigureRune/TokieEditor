const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs");
const C=require("../engine/tokie-camera.js"),A=require("../engine/tokie-celestial3d.js"),L=require("../engine/tokie-lights.js");
const p=L.createSky("time",{skyDate:"2026-12-15",skyLatitude:35.9,skyLongitude:139.65,skyUtcOffset:9}).props;
const f=A.calendarFrame(19800,p);
test("optional telescope settings preserve legacy camera pose and survive keys/compression",()=>{
 const base=C.defaultItem(),settings={target:"venus",mode:"space",fov:0},rig=C.cameraItem({...base,telescope:settings});
 assert.deepEqual(C.cameraItem(base),base);
 assert.deepEqual(rig.telescope,settings);
 assert.deepEqual(C.compressedRenderItem(rig,2).telescope,settings);
 assert.equal(C.sampleItem({...rig,keys:[{time:0,frame:rig,ease:"linear"},{time:2,frame:{...rig,telescope:{...settings,target:"mars"}},ease:"linear"}]},1).telescope.target,"venus");
 assert.throws(()=>C.cameraItem({...base,telescope:{...settings,fov:.0001}}));
 assert.throws(()=>C.cameraItem({...base,telescope:{...settings,target:"earth",mode:"ground"}}));
});
test("all eight planets plus Sun and Moon auto-fit and center in shared clock frame",()=>{
 for(const target of Object.keys(C.telescopeTargets)){
  const a=A.telescopeAim(f,{target,mode:"space",fov:0},16/9),body=f.system.find(b=>b.id===target);
  assert.ok(a&&a.fov>=.001&&a.fov<=10,target);
  const d=body.center.map((x,i)=>x-a.frame.origin[i]),n=Math.hypot(...d);
  const dot=k=>d.reduce((sum,v,i)=>sum+v*a.basis[i][k],0)/n;
  assert.ok(Math.abs(dot("x"))<1e-10&&Math.abs(dot("y"))<1e-10&&Math.abs(dot("distance")-1)<1e-10,target);
  if(target==="earth")assert.notDeepEqual(a.frame.origin,f.origin);
 }
 assert.equal(A.telescopeAim(f,{target:"earth",mode:"ground",fov:0}),null);
 assert.equal(A.telescopeAim(f,{target:"mars",mode:"ground",fov:.001}).fov,.001);
 const later=A.telescopeAim(A.calendarFrame(23400,p),{target:"venus",mode:"ground",fov:0});
 assert.notDeepEqual(later.basis,A.telescopeAim(f,{target:"venus",mode:"ground",fov:0}).basis);
});
test("telescope basis is not mirrored and remains finite at zenith",()=>{
 const frame={origin:[0,0,0],system:[{id:"moon",center:[0,0,-100],radius:1}]};
 const a=A.telescopeAim(frame,{target:"moon",mode:"space",fov:0});
 assert.deepEqual(a.basis.map(b=>[b.x||0,b.y||0,b.distance||0]),[[1,0,0],[0,1,0],[0,0,-1]]);
 frame.system[0].center=[0,-100,0];
 assert.ok(A.telescopeAim(frame,{target:"moon",mode:"space",fov:0}).basis.every(b=>Object.values(b).every(Number.isFinite)));
});
test("space observation can draw below horizon without changing normal sky",()=>{
 const frame={origin:[0,0,0],sun:[0,1,0],system:[{id:"sun",center:[0,0,A.AU],radius:A.radii.sun},{id:"earth",center:[0,0,0],radius:A.radii.earth},{id:"moon",center:[0,0,A.MOON_DISTANCE],radius:A.radii.moon},{id:"mars",center:[0,A.AU*.2,-A.AU],radius:3389500}]};
 const a=A.telescopeAim(frame,{target:"mars",mode:"space",fov:0});
 assert.ok(a.altitude<0);
 let pixels;const ctx={save(){},restore(){},drawImage(){}},g={createImageData(w,h){return {data:new Uint8ClampedArray(w*h*4)}},putImageData(i){pixels=i.data}};
 const canvas={ownerDocument:{createElement(){return {getContext(){return g}}}}};
 const row={item:L.createSky("system"),clockSurface:true,clockFrameData:frame,clockVisibility:{planets:true},telescopeTarget:"mars"};
 A.paint(canvas,ctx,row,{x:0,y:0,z:0,fov:a.fov,zoom:100},a.basis,200,200,200,200,0);
 assert.ok(pixels&&pixels.some((v,i)=>i%4===3&&v>0));
});
test("UI saves telescope settings and both preview and export share sky renderer",()=>{
 const html=fs.readFileSync("index.html","utf8"),render=fs.readFileSync("engine/tokie-light-render.js","utf8");
 for(const v of ["cameraTelescopeMode","cameraTelescopeTarget","cameraTelescopeFov","v.telescope={mode,target,fov:","paintCelestials(celestialExportCanvas","paintCelestials(celestialCanvas"])assert.ok(html.includes(v),v);
 assert.ok(render.includes("TokieCelestial3D.telescopeAim(physical.clockFrameData"));
});
