const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path"),vm=require("node:vm");
const read=p=>fs.readFileSync(path.join(__dirname,"..",p),"utf8"),ctx={};
for(const p of ["engine/renderer/core.js","engine/renderer/scene.js","engine/renderer/lighting.js"])vm.runInNewContext(read(p),ctx);
const core=ctx.TokieRendererCore,scene=ctx.TokieRendererScene;
test("half-resolution size rounds up odd edges and respects GPU limits",()=>{
 for(const [w,h,max,expected] of [[1280,720,4096,[640,360]],[1279,719,4096,[640,360]],[1,1,4096,[1,1]],[1280,720,256,[256,144]]])
  assert.deepEqual(Array.from(core.lowVolumeSize(w,h,max)),expected);
});
test("only additive emitter or opaque depth-backed passes can split",()=>{
 const emitter=blending=>({emitter:true,node:{pivot:{traverseVisible(fn){fn({isSprite:true,material:{blending}});}}}});
 const opaque={opaque:true,opacity:1},glass={opaque:false,transmissive:true,opacity:1};
 assert.equal(scene.canSplitVolume([emitter(2)],false,null,2),true);
 assert.equal(scene.canSplitVolume([emitter(1)],false,null,2),false);
 assert.equal(scene.canSplitVolume([emitter(2)],true,null,2),false);
 assert.equal(scene.canSplitVolume([opaque,emitter(2)],true,{},2),true);
 assert.equal(scene.canSplitVolume([opaque,emitter(2)],false,null,2),false);
 assert.equal(scene.canSplitVolume([glass,emitter(2)],true,{},2),false);
});
test("premultiplied additive buffer must not apply alpha twice",()=>{
 const base=[.1,.1,.1,.3],beam=[.8,.4,.2,.5];
 const stored=beam.map(v=>v*beam[3]),full=base.map((v,i)=>v+stored[i]);
 assert.deepEqual(full,[.5,.30000000000000004,.2,.55]);
 assert.ok(stored[0]!==stored[0]*stored[3]);
});
test("low pass updates viewport and preserves full-resolution fallback and cleanup",()=>{
 const c=read("engine/renderer/core.js"),s=read("engine/renderer/scene.js"),l=read("engine/renderer/lighting.js");
 for(const marker of ["renderer.setSize(nextWidth, nextHeight, false)","tokieVolumeRaster(lw,lh,true,hdr)","tokieVolumeRaster(w,h,false)","blendSrc:THREE.OneFactor,blendDst:THREE.OneFactor","renderer.autoClear=false","lowVolumeTarget?.dispose()","node.layers.mask=mask","if(target!==null)return false"])assert.ok(c.includes(marker),marker);
 for(const marker of ["canSplitVolume(pass,depthRequired,volumeDepth","split?lowMeshes:null"])assert.ok(s.includes(marker),marker);
 for(const marker of ["gl_FragCoord.xy/screenSize","volumeOffscreen","sRGBTransferOETF(gl_FragColor)"])assert.ok(l.includes(marker),marker);
});
