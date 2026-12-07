"use strict";
const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");
const source=fs.readFileSync(path.join(__dirname,"../engine/environment-particles.js"),"utf8");
const P=Function(source+"\nreturn EnvironmentParticles;")();

function run(P,old,assert){
 let passed=0;
 const eq=(a,b)=>{assert.deepEqual(a,b);passed++;};
 const ok=x=>{assert.ok(x);passed++;};
 function trace(p,t,w=960,h=540,count=p.count){
  const calls=[];let depth=0;
  const ctx=new Proxy({save(){depth++;calls.push(["save"]);},restore(){depth--;calls.push(["restore"]);},createRadialGradient(...args){calls.push(["gradient",...args]);return {addColorStop(...a){calls.push(["stop",...a]);}};},createLinearGradient(...args){calls.push(["linear",...args]);return {addColorStop(...a){calls.push(["stop",...a]);}};}},{get(o,k){return k in o?o[k]:(...args)=>calls.push([k,...args]);},set(o,k,v){o[k]=v;calls.push([k,v]);return true;}});
  P.draw(ctx,p,t,w,h,count);if(depth!==0)throw Error("unbalanced canvas state");
  if(calls.some(c=>c.some(v=>typeof v==="number"&&!Number.isFinite(v))))throw Error("nonfinite coordinate");
  return calls;
 }
 const p=P.normalize({type:"fireworks"});
 eq(P.names.fireworks,"花火");eq(P.isEffect("fireworks"),true);eq(p.loop,0);eq(p.count,160);eq(P.cost("fireworks"),12);
 eq(Object.keys(P.names).length,33);
 eq(P.normalize(JSON.parse(JSON.stringify(p))),p);
 const a=trace(p,.5),b=trace(p,1.5);ok(a.some(x=>x[0]==="stroke"));ok(a.some(x=>x[0]==="gradient"));ok(a.some(x=>x[0]==="arc"));
 ok(JSON.stringify(a)!==JSON.stringify(b));eq(a,trace(p,.5));
 eq(trace(p,p.lifetime),[["clearRect",0,0,960,540]]);
 eq(trace({...p,opacity:0},.5),[["clearRect",0,0,960,540]]);
 eq(trace(p,.5,960,540,0),[["clearRect",0,0,960,540]]);
 const loop=P.normalize({type:"fireworks",loop:1,lifetime:2});
 eq(trace(loop,.5),trace(loop,2.5));
 ok(JSON.stringify(a)!==JSON.stringify(trace({...p,seed:2},.5)));
 const small=trace(p,.5,960,540,7);eq(small.filter(x=>x[0]==="gradient").length,7);
 for(const invalid of [{count:401},{loop:2},{lifetime:0},{color:"bad"}]){
  assert.throws(()=>P.normalize({type:"fireworks",...invalid}));passed++;
 }
 for(const type of Object.keys(P.names)){
  const q=P.normalize({type});
  for(const t of [0,.37,1.21,30]){const result=trace(q,t);ok(result.length>0);}
 }
 if(old)for(const type of Object.keys(old.names)){eq(P.normalize({type}),old.normalize({type}));eq(P.cost(type),old.cost(type));}
 return passed;
}

console.log(run(P,null,assert)+" particle regression assertions passed.");
