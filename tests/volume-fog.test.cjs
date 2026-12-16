const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),vm=require("node:vm");
const V=require("../engine/tokie-volume-fog.js"),L=require("../engine/tokie-light-render.js"),C=require("../engine/tokie-camera.js");
const P=vm.runInNewContext(fs.readFileSync("engine/environment-particles.js","utf8")+"\nEnvironmentParticles");
function row(p={},time=0){const c={kind:"particle",id:1,layer:1,start:0,length:50,props:{visible:true}};return L.fogEffectRow(c,P.normalize({type:"fog",...p}),time);}
test("3D fog is default; the old effect mode is explicit and settings validated",()=>{
 const r=row();assert.equal(r.volume.fogVolume,1);assert.equal(row({fogVolume:0}).volume,undefined);
 for(const p of [{fogQuality:4},{fogVolume:.5},{fogDepth:0},{fogNoise:101},{fogSeed:.1}])assert.throws(()=>row(p));
});
test("finite 3D box and homogeneous Beer-Lambert integration",()=>{
 const r=row({fogNoise:0,fogEdge:0}),v=V.prepare(r,C.defaultItem()),ray=V.ray(v,.5,.5,1920,1080);
 assert.deepEqual(V.intersect(ray.origin,ray.direction,v.min,v.max,ray.near,ray.far),[500,2500]);
 assert.ok(Math.abs(V.integrate(v,ray)-(1-Math.exp(-100/450)))<1e-10);
 assert.equal(V.integrate(v,V.ray(V.prepare(r,{...C.defaultItem(),x:5000}),.5,.5,1920,1080)),0);
 const moved=V.prepare(r,{...C.defaultItem(),z:500});assert.ok(V.integrate(moved,V.ray(moved,.5,.5,1920,1080))<V.integrate(v,ray));
});
test("density varies on all three axes, deterministic seed and wind",()=>{
 const v=V.prepare(row({fogNoise:100,fogEdge:0}),C.defaultItem());
 const a=V.density(v,21,43,65);assert.equal(a,V.density(v,21,43,65));
 for(const point of [[421,43,65],[21,443,65],[21,43,465]])assert.notEqual(a,V.density(v,...point));
 assert.notEqual(a,V.density(V.prepare(row({fogNoise:100,fogEdge:0,fogSeed:2}),C.defaultItem()),21,43,65));
 const windy=V.prepare(row({fogNoise:100,fogEdge:0,fogWindX:20},5),C.defaultItem());assert.ok(Math.abs(a-V.density(windy,121,43,65))<1e-10);
});
test("camera rotation and perspective rays change viewing direction",()=>{
 const r=row(),a=V.prepare(r,C.defaultItem()),b=V.prepare(r,{...C.defaultItem(),rotationY:90,projection:"perspective"});
 assert.ok(Math.abs(V.ray(b,.5,.5,1920,1080).direction[0]+1)<1e-10);
 assert.notDeepEqual(V.ray(b,.25,.5,1920,1080).direction,V.ray(b,.75,.5,1920,1080).direction);
 const buf=V.raster([a],12,8,1920,1080);assert.equal(buf.length,384);assert.ok(new Set(buf.filter((_,i)=>i%4===3)).size>1);
});
test("fog path does not disable normal Three planes; preview and canvas export use the same volume painter",()=>{
 const h=fs.readFileSync("index.html","utf8");assert.ok(h.includes("TokieVolumeFog.paint(volumeFogCanvas,fogRows"));
 assert.ok(h.includes("TokieVolumeFog.paint(volumeExportCanvas,fog"));
 assert.ok(h.includes('c.kind==="particle"&&c.particle?.type!=="fog"||c.workspaceEffects?.burn'));
});

test("reused fog target clears on empty frames and invalidates cache after resize",()=>{
 let writes=0,clears=0,depth=0;
 const ctx={createImageData(w,h){return {data:new Uint8ClampedArray(w*h*4)}},putImageData(){writes++},save(){depth++},restore(){depth--},setTransform(...args){assert.deepEqual(args,[1,0,0,1,0,0]);},clearRect(x,y,w,h){clears++;assert.deepEqual([x,y,w,h],[0,0,canvas.width,canvas.height]);}};
 const canvas={width:0,height:0,getContext:()=>ctx},rig=()=>C.defaultItem(),rows=[row({fogNoise:0,fogEdge:0})];
 const paint=items=>V.paint(canvas,items,rig,32,18);
 assert.equal(paint(rows),true);assert.equal(writes,1);
 assert.equal(paint(rows),true);assert.equal(writes,1);
 canvas.width=1;
 assert.equal(paint(rows),true);assert.equal(writes,2);assert.equal(canvas.width,32);
 assert.equal(paint([]),false);assert.equal(clears,1);assert.equal(depth,0);
 assert.equal(paint(rows),true);assert.equal(writes,3);
});
