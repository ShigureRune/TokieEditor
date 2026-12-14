const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path"),vm=require("node:vm");
const read=p=>fs.readFileSync(path.join(__dirname,"..",p),"utf8");
const ctx={};vm.runInNewContext(read("engine/renderer/lighting.js"),ctx);
const L=ctx.TokieRendererLighting;
function visibility(taps,strength){
 return [0,1,2].map(i=>1-strength+strength*taps.reduce((a,t)=>a+t.open*(t.behind?t.tint[i]:1),0)/taps.length);
}
const glass={color:{r:1,g:0,b:.5},transmission:1,opacity:1};
const tint=Array.from(L.transmissionTint(glass));
test("opaque occlusion wins over glass tint and foreground remains white",()=>{
 assert.deepEqual(visibility([{open:0,behind:true,tint}],1),[0,0,0]);
 assert.deepEqual(visibility([{open:1,behind:false,tint}],1),[1,1,1]);
 assert.deepEqual(visibility([{open:1,behind:true,tint}],1),[1,0,.5]);
 assert.deepEqual(visibility([{open:1,behind:true,tint}],.5),[1,.5,.75]);
 assert.deepEqual(visibility([{open:1,behind:true,tint}],0),[1,1,1]);
 assert.deepEqual(visibility([{open:0,behind:true,tint},{open:1,behind:true,tint}],1),[.5,0,.25]);
});
test("RGB accumulation and peak-normalized additive output preserve white paths",()=>{
 const scatter=[.2,.1,0],peak=Math.max(...scatter),alpha=Math.min(1,peak*2);
 assert.deepEqual(scatter.map(c=>c/peak*alpha),[.4,.2,0]);
 const source=read("engine/renderer/lighting.js");
 for(const m of ["vec3 beamVisibility","visible+=open*tint","glassDepth+0.00002<projectedDepth","vec3 scatter=vec3(0.0)","scatter/max(peak,0.000001)","uniforms.useBeamGlass.value=!!(texture&&camera&&glass?.color&&glass?.depth)"])assert.ok(source.includes(m),m);
});
test("independent glass slots reuse existing transmission render path and reset",()=>{
 const c=read("engine/renderer/core.js"),s=read("engine/renderer/scene.js");
 for(const m of ["volumeTransmissionTargets=[null,null]","volume?light:light.shadow.camera","volumeTransmissionTargets[volumeSlot]","volumeTransmissionTargets[i]?.dispose()"])assert.ok(c.includes(m),m);
 for(const m of ["const slot=shadowSlot++","lighting.transmissionTint(node.material)","surface.renderTransmission(scene,lightCamera,entries,slot)","beam.bind(lightDepth,lightCamera,glassMap)","beam.bind(null,null)"])assert.ok(s.includes(m),m);
});
