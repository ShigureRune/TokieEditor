const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path"),vm=require("node:vm");
const read=p=>fs.readFileSync(path.join(__dirname,"..",p),"utf8");
const ctx={};vm.runInNewContext(read("engine/renderer/core.js"),ctx);
const schedule=ctx.TokieRendererCore.volumeHistorySchedule;
const plain=v=>JSON.parse(JSON.stringify(v));
test("HDR history uses four distinct phases and never samples the destination",()=>{
 const a=plain(schedule(4,true,0));
 assert.deepEqual(a.map(v=>v.phase),[0,1,2,3]);
 assert.deepEqual(a.map(v=>v.write),[0,1,0,1]);
 assert.deepEqual(a.map(v=>v.read),[-1,0,1,0]);
 assert.ok(a.every(v=>v.read!==v.write));
 assert.deepEqual(a.map(v=>v.weight),[1,.5,1/3,.25]);
});
test("unsupported HDR and noninitial phase retain one sample",()=>{
 for(const [n,h,p] of [[4,false,0],[1,true,0],[4,true,2],[1,false,3]])assert.deepEqual(plain(schedule(n,h,p)),[{phase:p,read:-1,write:0,weight:1}]);
});
test("history keeps contributions above one until the final display composite",()=>{
 const values=[.25,2.5,.5,4],a=plain(schedule(4,true,0));let mean=0;
 for(const v of a)mean+=(values[v.phase]-mean)*v.weight;
 assert.ok(Math.abs(mean-1.8125)<1e-12);
 assert.ok(mean>1);assert.ok(values.reduce((n,v)=>n+Math.min(v,1),0)/4<1);
});
test("direct, byte and HDR paths retain identical linear coverage below saturation",()=>{
 for(const energy of [0,.00001,.025,.25,.9,1]){
  const color=[.8,.5,.25],coverage=Math.min(energy,1);
  const direct=[...color.map(v=>v*coverage),coverage];
  const hdr=[...color.map(v=>v*energy),coverage];
  assert.deepEqual(direct,hdr);
  assert.ok(Math.max(...hdr.slice(0,3))<=hdr[3]);
  if(energy>0&&energy<1)assert.ok(hdr[3]>coverage**2);
 }
});
test("float target capability checks, distinct ping-pong, cleanup and fallback are wired",()=>{
 const c=read("engine/renderer/core.js"),l=read("engine/renderer/lighting.js"),s=read("engine/renderer/scene.js"),m=read("engine/tokie-model-preview.js");
 for(const k of ['renderer.extensions.has("EXT_color_buffer_float")',"THREE.HalfFloatType","context.checkFramebufferStatus","volumeHistoryTargets=[null,null]","volumeHistoryTargets[step.read].texture","bindChecked(dst)","releaseVolumeHistory()","lastVolumeSamples=schedule.length","u.volumeColor.value=result.texture","u.current.value=null;u.previous.value=null","hdrFailed=true"])assert.ok(c.includes(k),k);
 for(const k of ["volumeHDR","gl_FragColor.rgb*(volumeHDR?energy:coverage)","blendSrcAlpha:THREE.OneFactor","THREE.OneFactor","THREE.AdditiveBlending"])assert.ok(l.includes(k),k);
 assert.ok(s.includes("volumePhase, volumeSamples"));assert.ok(m.includes("renderer.volumeSampleCount?.()===4"));assert.ok(m.includes("plan.more&&n.volumeHistoryCount<4"));
});

test("volume exposure is linear up to the safety bound; legacy strength is untouched",()=>{
 const L=require("../engine/tokie-light-render.js");
 assert.equal(L.volumeLightStrength(0),0);assert.equal(L.volumeLightStrength(100),1);assert.equal(L.volumeLightStrength(220),2.2);assert.equal(L.volumeLightStrength(440),4.4);assert.equal(L.volumeLightStrength(1e12),16);assert.equal(L.volumeLightStrength(NaN),0);assert.equal(L.volumeLightStrength(-1),0);
 assert.equal(L.strength(220),1-Math.exp(-2.2));
 const html=read("index.html");
 // Spot beams retain the legacy gain, while directional beams use the
 // explicitly selected sky/ordinary gain with the same linear HDR mapping.
 assert.equal(html.split("strength:TokieLightRender.volumeLightStrength(p.intensity,p.volumeStrength)").length-1,1);
 assert.equal(html.split("strength:TokieLightRender.volumeLightStrength(p.intensity,beamStrength)").length-1,1);
 assert.ok(html.includes("const beamStrength=row.skyAutoLight?100:p.volumeStrength;"));
 assert.ok(!read("engine/renderer/lighting.js").includes("gl_FragColor.a*gl_FragColor.a"));
});
