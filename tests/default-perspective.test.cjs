const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path");
const c=require("../engine/tokie-camera.js");
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-8*Math.max(1,Math.abs(b)),a+" != "+b);
test("45 degree calibrated default matches every canvas edge at Z=0",()=>{
 for(const [w,h] of [[1920,1080],[1980,1080],[1080,1920],[3840,2160],[1,1],[16384,16384]]){
  const rig=c.projectItem(h);assert.equal(rig.projection,"perspective");assert.equal(rig.fov,45);
  assert.equal(rig.focusDistance,rig.z);assert.ok(rig.near<rig.z&&rig.far>rig.z);
  assert.deepEqual(c.cameraItem(rig),rig);
  for(const [x,y] of [[-w/2,-h/2],[w/2,h/2],[0,0]]){
   const p=c.worldItemViewPoint({x,y,z:0},rig),f=h/(2*Math.tan(rig.fov*Math.PI/360));
   close(p.x*f/p.distance,x);close(p.y*f/p.distance,y);
  }
  const at=z=>rig.z/c.worldItemViewPoint({x:0,y:0,z},rig).distance;
  close(at(0),1);close(at(-rig.z),.5);close(at(rig.z/2),2);
 }
 assert.deepEqual(c.projectItem(1080,"orthographic"),c.defaultItem());
 for(const h of [0,-1,NaN,Infinity])assert.throws(()=>c.projectItem(h));
});
test("perspective coordinate encoding preserves explicit projection and old documents",()=>{
 const doc={initialProjection:"perspective",items:[{props:{y:20},animation:{}}]};
 assert.deepEqual(c.decodePlanarProject(c.encodePlanarProject(doc)),doc);
 const old={items:[]};assert.equal(c.decodePlanarProject(old),old);
});
test("new projects, save/load, preset return and scoped camera all use calibrated fallback",()=>{
 const html=fs.readFileSync(path.join(__dirname,"../index.html"),"utf8");
 assert.match(html,/maxId:0,initialPerspective:true/);
 assert.ok(html.includes('initialPerspective:doc.initialProjection==="perspective"'));
 assert.ok(html.includes('doc.initialProjection=initialPerspective?"perspective":"orthographic"'));
 assert.match(html,/function snapshotMain\(\)\{return \{(?:thumbnailDocument,thumbnailVariants,)?initialOrthographic,initialPerspective,/);
 assert.ok(html.includes('c.cameraItem=projectDefaultCamera()'));
 assert.ok(html.includes('initialPerspective||workspace3D(c)'));
 assert.ok(html.includes('TokieCamera.projectItem(projectHeight)'));
});
