const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path");
const camera=require("../engine/tokie-camera.js"),lights=require("../engine/tokie-lights.js"),render=require("../engine/tokie-light-render.js"),slider=require("../engine/tokie-slider.js"),spatial=require("../engine/tokie-spatial.js"),model=require("../engine/tokie-model-preview.js");
test("multi-turn camera and native pose render without losing raw rotation",()=>{
 const rig={...camera.defaultItem(),x:50000,y:-40000,z:30000,rotationX:-740,rotationY:1100,rotationZ:1440};
 const a=camera.itemViewPoint({x:50001,y:40000,z:29999},rig),b=camera.itemViewPoint({x:50001,y:40000,z:29999},{...rig,rotationX:-20,rotationY:20,rotationZ:0});
 for(const k of Object.keys(a))assert.ok(Math.abs(a[k]-b[k])<1e-8,k);
 const v={x:0,y:0,z:0,rx:380,ry:-740,rz:720,scale:1};
 assert.equal(camera.itemTransform(v,rig,50,50,1920,1080),camera.itemTransform({...v,rx:20,ry:-20,rz:0},rig,50,50,1920,1080));
 assert.deepEqual(model.timelinePose(v,1920,1080).rotation,model.timelinePose({...v,rx:20,ry:-20,rz:0},1920,1080).rotation);
 assert.equal(rig.rotationX,-740);
 assert.equal(spatial.depthRows([{id:1,layer:0,z:90000}],true,c=>c.z)[0].z,90000);
});
test("light coordinates, rotation, intensity and range exceed historical caps",()=>{
 const item=lights.create("spot",{x:50000,y:-50000,z:90000,rotationX:-720,rotationY:1080,range:40000,intensity:2500,autoRange:false});
 assert.equal(item.props.rotationX,-720);
 assert.equal(render.effectiveRange(item.props),40000);
 assert.throws(()=>lights.create("spot",{rotationX:Infinity}));
});
test("inspector and JSON use the same enlarged finite ranges",()=>{
 const h=fs.readFileSync(path.join(__dirname,"../index.html"),"utf8");
 const limits=new Function(h.match(/const workspaceLimits=\{[^\n]+\};/)[0]+"return workspaceLimits;")();
 for(const k of ["x","y","z","rotation","rotationX","rotationY"])assert.deepEqual(limits[k],[-Number.MAX_SAFE_INTEGER,Number.MAX_SAFE_INTEGER]);
 assert.equal(limits.scale[1],Number.MAX_SAFE_INTEGER);
 const base=slider.baseRange("rotation",...limits.rotation);
 assert.deepEqual(base,[-360,360]);
 assert.equal(slider.displayRange(...limits.rotation,base,360,slider.displayRange(...limits.rotation,base,359)).max,720);
 assert.equal(slider.displayRange(...limits.rotation,base,-360,slider.displayRange(...limits.rotation,base,-359)).min,-720);
 assert.deepEqual(limits.opacity,[0,100]);
});
