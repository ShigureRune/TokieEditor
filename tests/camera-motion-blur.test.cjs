const test=require("node:test"),assert=require("node:assert/strict"),C=require("../engine/tokie-camera.js"),M=require("../engine/tokie-mobile-export.js"),fs=require("node:fs"),path=require("node:path");
const sample=(x,y,axes=[[x+100,y],[x,y+100]])=>({center:[x,y],axes});
test("motion blur is disabled for old camera poses and supports keyframes",()=>{
 const {motionShutter,motionSamples,motionMax,...old}=C.defaultItem();assert.equal(C.cameraItem(old).motionShutter,0);
 assert.throws(()=>C.cameraItem({...old,motionShutter:361}));
 const rig={...C.defaultItem(),motionShutter:180},keys=[{time:0,frame:C.defaultItem(),ease:"linear"},{time:2,frame:rig,ease:"linear"}];
 assert.equal(C.sampleItem(C.cameraItem({...rig,keys}),1).motionShutter,90);
});
test("temporal translation offsets retain direction and clamp magnitude",()=>{
 assert.equal(C.motionTrail([sample(1,1),sample(1,1)],80),null);
 const m=C.motionTrail([sample(20,0),sample(10,0),sample(0,0)],15);
 assert.deepEqual(m.offsets,[[0,0],[-10,0],[-15,0]]);assert.equal(m.spread,0);
 const n=C.motionTrail([sample(0,20),sample(0,30)],80);assert.deepEqual(n.offsets,[[0,0],[0,10]]);
});
test("rotation and scaling increase spread without center translation",()=>{
 const a=sample(0,0),b=sample(0,0,[[0,100],[-100,0]]),m=C.motionTrail([a,b],80);
 assert.deepEqual(m.offsets,[[0,0],[0,0]]);assert.ok(m.spread>0);
 const local=C.localMotionTrail({offsets:[[0,0],[10,0]],spread:0},b,100);assert.deepEqual(local.offsets,[[0,0],[0,-10]]);
 assert.ok(C.motionTrail([a,sample(0,0,[[200,0],[0,200]])],80).spread>0);
});
test("render paths carry trail metadata and scoped sample time is restored",()=>{
 const h=fs.readFileSync(path.join(__dirname,"../index.html"),"utf8");
 for(const s of ["motionShutter/360/fps","position=Math.max(c.start,scoped.start,at-exposure*i/(count-1))","finally{position=at;compressionFrame=oldComp;}","feComposite","row.motionTrail=m.trail","row.motionTrail=view.motionTrail"])assert.ok(h.includes(s),s);
 const el={tagName:"CANVAS",width:100,height:100,style:{opacity:"1",zIndex:"2"},dataset:{motionTrail:JSON.stringify({offsets:[[0,0],[-10,0]],spread:2})}};
 assert.equal(M.solidRows({children:[el]})[0].motionTrail.spread,2);
});
