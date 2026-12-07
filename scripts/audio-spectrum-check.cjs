"use strict";
const assert=require("node:assert/strict");
require("../engine/audio-spectrum.js");
const passed=(()=>{
const S=WorkspaceSpectrum;
let passed=0;const eq=(a,b)=>{assert.deepEqual(a,b);passed++;};const ok=v=>{assert.ok(v);passed++;};
const p=S.normalize({sourceId:12,count:64});eq(p.sourceId,12);eq(p.mode,"bars");
const rate=22050,pcm=Float32Array.from({length:rate},(_,i)=>.8*Math.sin(2*Math.PI*440*i/rate));
const data=S.analyze([pcm],rate,.5),peak=data.bins.reduce((best,v,i)=>v>data.bins[best]?i:best,0);
ok(Math.abs(peak*rate/2048-440)<rate/2048);ok(data.bins[peak]>.5);
const anti=S.analyze([pcm,Float32Array.from(pcm,x=>-x)],rate,.5);ok(Math.abs(anti.bins[peak]-data.bins[peak])<1e-5);
const silence=S.analyze([new Float32Array(rate)],rate,.5);ok(S.bands(silence,rate,p).every(x=>x===0));
const values=S.bands(data,rate,p);eq(values.length,64);ok(values.every(x=>x>=0&&x<=1));ok(Math.max(...values)>.5);
ok(S.bands(data,rate,p,0).every(x=>x===0));
const source={kind:"video",start:5,length:3,offset:7,props:{visible:true,muted:false}};
eq(S.sourceTime(source,6),8);eq(S.sourceTime(source,4),null);eq(S.sourceTime(source,8),null);eq(S.sourceTime({...source,props:{muted:true}},6),null);eq(S.sourceTime({...source,start:6},7),8);
const calls=[];const ctx=new Proxy({createLinearGradient:()=>({addColorStop(){}})},{get:(t,k)=>k in t?t[k]:(...args)=>{calls.push([k,...args]);}});
for(const mode of Object.keys(S.modes)){calls.length=0;S.draw(ctx,data,rate,S.normalize({...p,mode}),960,540);ok(calls.some(c=>["fill","fillRect","stroke"].includes(c[0])));ok(calls.flat().filter(x=>typeof x==="number").every(Number.isFinite));}
calls.length=0;S.draw(ctx,null,rate,p,960,540);eq(calls.map(c=>c[0]),["clearRect"]);
for(const invalid of [{count:513},{low:500,high:200},{sourceId:-1},{mode:"bad"},{gain:NaN}]){assert.throws(()=>S.normalize(invalid));passed++;}
return passed;
})();
console.log(passed+" spectrum regression assertions passed.");
