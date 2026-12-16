const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path"),vm=require("node:vm");
const read=p=>fs.readFileSync(path.join(__dirname,"..",p),"utf8");
const model=require("../engine/tokie-model-preview.js");
const ctx={};vm.runInNewContext(read("engine/renderer/lighting.js"),ctx);
test("four deterministic distinct tile translations",()=>{
 const phase=ctx.TokieRendererLighting.volumeNoisePhase;
 const a=Array.from({length:4},(_,i)=>Array.from(phase(i)));
 assert.deepEqual(a[0],[0,0]);assert.equal(new Set(a.map(v=>JSON.stringify(v))).size,4);
 assert.ok(a.flat().every(v=>Number.isInteger(v)&&v>=0&&v<32));
 assert.deepEqual(Array.from(phase(99)),a[3]);
});
test("unchanged passes converge, invalidation restarts, fixed export completes",()=>{
 const p=model.volumeHistoryPlan;
 for(let i=0;i<4;i++)assert.deepEqual(p("progressive",true,i),{previous:i,end:i+1,more:i<3});
 assert.deepEqual(p("progressive",true,4),{previous:4,end:4,more:false});
 assert.deepEqual(p("progressive",false,4),{previous:0,end:1,more:true});
 assert.deepEqual(p("fixed",true,2),{previous:2,end:4,more:false});
 assert.deepEqual(p("fixed",false,4),{previous:0,end:4,more:false});
 assert.deepEqual(p("off",true,4),{previous:0,end:1,more:false});
});
test("normalized weights average premultiplied color and alpha",()=>{
 const samples=[[.2,.1,0,.5],[.1,.2,0,.3],[0,.2,.1,.4],[.4,0,.1,.6]];
 let mean=[0,0,0,0];
 for(let i=0;i<samples.length;i++){
  const [a,b]=model.volumeHistoryWeights(i);assert.ok(Math.abs(a+b-1)<1e-12);
  mean=mean.map((v,j)=>v*a+samples[i][j]*b);
 }
 mean.forEach((v,j)=>assert.ok(Math.abs(v-samples.reduce((a,s)=>a+s[j],0)/4)<1e-12));
});
test("canvas accumulation uses scratch, clears before lighter blend, restores state",()=>{
 const calls=[],make=name=>({width:1,height:1,getContext(){return {save(){calls.push([name,"save"])},restore(){calls.push([name,"restore"])},clearRect(){calls.push([name,"clear"])},drawImage(src){calls.push([name,"draw",src===scratch?"scratch":src===source?"source":"canvas",this.globalAlpha,this.globalCompositeOperation])}}}});
 const canvas=make("canvas"),scratch=make("scratch"),source={width:8,height:4};
 model.accumulateVolumeFrame(canvas,scratch,source,0);
 assert.equal(canvas.width,8);assert.equal(canvas.height,4);
 model.accumulateVolumeFrame(canvas,scratch,source,1);
 assert.deepEqual(calls.slice(-5),[["canvas","save"],["canvas","clear"],["canvas","draw","scratch",.5,"lighter"],["canvas","draw","source",.5,"lighter"],["canvas","restore"]]);
 assert.throws(()=>model.accumulateVolumeFrame(canvas,scratch,{width:9,height:4},1));
});
test("cache, redraw budget, phase propagation and fixed export are connected",()=>{
 const m=read("engine/tokie-model-preview.js"),s=read("engine/renderer/scene.js"),h=read("index.html");
 for(const k of ["n.key===signature","row.geometryKey,row.opacity","refineBudget=3","refineBudget--","cancelVolumeRefine()","scene.render(renderer,pass,ready,renderScale,phase)","volumeHistoryCount=phase+1","historyActive,occluders.map(r=>[r.id,r.node.serial,r.key]),alphaPair])"])assert.ok(m.includes(k),k);
 assert.ok(s.includes("tokieVolumePhase?.(volumePhase)"));assert.ok(h.includes('temporal:"fixed"'));
});
