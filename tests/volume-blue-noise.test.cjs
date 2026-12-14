const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path"),vm=require("node:vm");
const source=fs.readFileSync(path.join(__dirname,"../engine/renderer/lighting.js"),"utf8");
const ctx={};vm.runInNewContext(source,ctx);
const create=ctx.TokieRendererLighting.createVolumeNoiseTile;
function bandPower(data){let power=0,variance=0;const avg=data.reduce((a,b)=>a+b,0)/data.length;for(const v of data)variance+=(v-avg)**2;for(let fy=-3;fy<=3;fy++)for(let fx=-3;fx<=3;fx++){if(fx*fx+fy*fy===0||fx*fx+fy*fy>9)continue;let re=0,im=0;for(let i=0;i<data.length;i++){const angle=2*Math.PI*(fx*(i%32)+fy*Math.floor(i/32))/32,v=data[i]-avg;re+=v*Math.cos(angle);im+=v*Math.sin(angle);}power+=re*re+im*im;}return power/(variance*data.length);}
test("periodic rank tile is deterministic and uniformly stratified",()=>{
 const a=create(),b=create(),hist=Array(256).fill(0);
 assert.equal(a.length,1024);assert.deepEqual(Array.from(a),Array.from(b));
 for(const n of a)hist[n]++;
 assert.ok(hist.every(n=>n===4));
 assert.equal(a.reduce((s,v)=>s+v,0)/a.length,127.5);
});
test("low spatial frequencies are suppressed in the tile and its half threshold",()=>{
 const a=create();
 assert.ok(bandPower(a)<.01);
 assert.ok(bandPower(Array.from(a,v=>v<128?0:1))<.01);
});
test("jitter remains within each interval and conserves its length",()=>{
 const a=create(),growth=Math.pow(4,1/24);
 for(const v of a){const j=(v+.5)/256;let t=0,step=(growth-1)/3,remaining=1;
  for(let i=0;i<24;i++){const end=i===23?1:Math.min(1,t+step),sample=t+(end-t)*j;assert.ok(sample>t&&sample<end);remaining*=Math.exp(-2*(end-t));t=end;step*=growth;}
  assert.ok(Math.abs(remaining-Math.exp(-2))<1e-12);
 }
});
test("shader samples one screen-space tile per ray with midpoint fallback and texture cleanup",()=>{
 for(const marker of ["float jitter=0.5","mod(floor(gl_FragCoord.xy),32.0)","mix(travel,nextDistance,jitter)","float ds=(nextDistance-travel)*metricLength","THREE.RedFormat","THREE.NearestFilter","noiseTexture?.dispose()","useVolumeNoise.value=false"])assert.ok(source.includes(marker),marker);
 assert.ok(source.indexOf("float jitter=0.5")<source.indexOf("for(int i=0;i<24;i++)"));
});
