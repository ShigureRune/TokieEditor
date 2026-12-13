const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path");
const C=require("../engine/tokie-camera.js"),L=require("../engine/tokie-lights.js"),R=require("../engine/tokie-light-render.js"),G=require("../engine/group-core.js"),S=require("../engine/tokie-spatial.js"),Slider=require("../engine/tokie-slider.js");
const M=require("../engine/tokie-model-preview.js");
test("large transforms persist and rotations only wrap for drawing",()=>{
 const rig={...C.defaultItem(),x:-999999,y:80000,z:200000,rotationX:380,rotationY:-740,rotationZ:1440,far:500000};
 assert.deepEqual(C.cameraItem(rig),rig);
 const p={x:0,y:0,z:0,rx:380,ry:-740,rz:1440,scale:1},wrapped={...p,rx:20,ry:-20,rz:0};
 assert.deepEqual(M.timelinePose(p,1920,1080,rig).rotation,M.timelinePose(wrapped,1920,1080,rig).rotation);
 const keys=[{time:0,frame:{...rig,rotationX:0},ease:"linear"},{time:2,frame:{...rig,rotationX:1440},ease:"linear"}];
 assert.equal(C.sampleItem({...rig,keys},1).rotationX,720);
 assert.throws(()=>C.cameraItem({...rig,x:Infinity}));
 assert.equal(C.frame({...C.defaultFrame(),roll:-1080}).roll,-1080);
 assert.equal(G.normalize({id:"g_large",x:-100000,rotation:1440}).rotation,1440);
 assert.equal(S.depthRows([{id:1,layer:0}],true,()=>90000)[0].z,90000);
 const slider=Slider.displayRange(-1e12,1e12,[-360,360],-10000);assert.ok(slider.min<=-10000);
});
test("light range and rotation retain extended settings; CPU samples beyond source sixteen",()=>{
 const p=L.create("spot",{x:-80000,z:60000,rotationY:-740,intensity:20000,range:40000});
 assert.equal(p.props.rotationY,-740);assert.ok(R.effectiveRange(p.props)>32000);
 const rows=Array.from({length:17},(_,i)=>({id:i+1,layer:1,item:L.create("ambient",{color:i===16?"#ffffff":"#000000",intensity:100}),time:0}));
 assert.ok(R.objectLight(rows,1,{x:0,y:0,z:0},0)[0]>0);
 assert.throws(()=>L.create("spot",{angle:180}));
 assert.throws(()=>L.create("spot",{x:NaN}));
});
test("editor validates and stores multi-turn values without fixed 360 caps",()=>{
 const h=fs.readFileSync(path.join(__dirname,"../index.html"),"utf8");
 const limits=new Function(h.match(/const workspaceLimits=\{[^\n]+\};/)[0]+"return workspaceLimits")();
 for(const k of ["x","y","z","rotation","rotationX","rotationY"]){assert.ok(limits[k][0]<-100000);assert.ok(limits[k][1]>100000);}
 const s=h.slice(h.indexOf("const codePropKeys="),h.indexOf("function codeMaterial("));
 const v=new Function(s+"return validateCodeProps;")();
 v({x:50000,y:-50000,z:60000,rotation:1440,rotationX:-1080,rotationY:380},"props");
 assert.throws(()=>v({x:Infinity},"props"));
});
