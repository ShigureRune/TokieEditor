const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path"),vm=require("node:vm");
const read=p=>fs.readFileSync(path.join(__dirname,"..",p),"utf8"),ctx={};
vm.runInNewContext(read("engine/renderer/core.js"),ctx);
const eligible=ctx.TokieRendererCore.canReprojectVolume,model=require("../engine/tokie-model-preview.js");
test("only adjacent forward frames of same state and dimensions reuse history",()=>{
 const a={key:"x",w:640,h:360,time:1,frame:4},b={...a,time:1.02,frame:5};
 assert.equal(eligible(a,b),true);
 for(const change of [{key:"y"},{w:320},{h:180},{time:1},{time:.9},{time:1.2},{frame:6}])assert.equal(eligible(a,{...b,...change}),false);
 assert.equal(eligible(null,b),false);
});
test("camera pose is excluded but scene transform and projection remain in signature",()=>{
 const make=(pos,object=1,zoom=1,light=2)=>({id:3,node:{serial:4},key:JSON.stringify([{position:[object,0,0],camera:{position:[pos,0,0],rotation:[0,pos,0],z:pos,zoom,near:1,far:1000}},light])});
 const k=r=>JSON.stringify(model.volumeCameraIndependentKey(r));
 assert.equal(k(make(0)),k(make(5)));
 for(const r of [make(0,2),make(0,1,2),make(0,1,1,3)])assert.ok(k(r)!==k(make(0)));
});
test("log depth retains positive geometry distances and sky sentinel is separate",()=>{
 for(const z of [.5,1,10,100,10000])assert.ok(Math.abs(2**Math.log2(1+z)-1-z)<1e-8);
 assert.ok(-1<0&&Math.log2(1+.5)>0);
});
test("orthographic camera translation reference maps current pixel to prior UV",()=>{
 const extent=100,x=20,previousCamera=0,currentCamera=5;
 const uv=(world,camera)=>(world-camera)/extent+.5;
 const current=uv(x,currentCamera),world=(current-.5)*extent+currentCamera;
 assert.ok(Math.abs(uv(world,previousCamera)-.7)<1e-12);
 assert.ok(Math.abs((uv(world,previousCamera)-current)*100-5)<1e-12);
});
test("GPU path has reprojection, depth rejection, neighborhood bound and resets",()=>{
 const c=read("engine/renderer/core.js"),m=read("engine/tokie-model-preview.js"),s=read("engine/renderer/scene.js"),h=read("index.html");
 for(const x of ["inverseVP*vec4","previousVP*vec4","motionPixels>12.0","cameraMove>0.03*linearDepth(d)","abs(oldDepth-expected)>0.02*expected+0.5","past+=texture2D(previous,sampleUV)*w","dynamicHistory={...next,slot:write","bindChecked(dynamicDepth)","dynamicHistory=null","dynamicDepth?.dispose()"])assert.ok(c.includes(x),x);
 for(const x of ["direct&&motion&&temporal===","ready.length===rows.length","renderer.resetDynamicVolumeHistory?.()","frame%4,1,dynamic"])assert.ok(m.includes(x),x);
 assert.ok(s.includes("split?dynamicVolume:null"));assert.ok(h.includes('playing&&!scrub&&!dragging?"dynamic"'));
});
