"use strict";
const assert=require("node:assert/strict");
require("../engine/shatter-effect.js");
const passed=(()=>{
const S=WorkspaceShatter;let passed=0;const ok=x=>{assert.ok(x);passed++;},eq=(a,b)=>{assert.deepEqual(a,b);passed++;};
const p=S.normalize();eq(p.mode,"voronoi");eq(p.delay,45);eq(S.normalize({duration:1}).mode,"triangles");
const area=poly=>Math.abs(poly.reduce((sum,v,i)=>{const w=poly[(i+1)%poly.length];return sum+v[0]*w[1]-v[1]*w[0];},0))/2;
for(const [w,h] of [[1920,1080],[1080,1920],[500,50],[50,500],[1,16384],[16384,1],[16,16]]){
 for(const size of [16,120,1500]){
  const q=S.normalize({...p,size}),parts=S.shards(q,w,h);
  ok(parts.length>=1&&parts.length<=120);
  ok(Math.abs(parts.reduce((a,s)=>a+area(s.points),0)-1)<1e-7);
  ok(parts.every(s=>s.points.length>=3&&s.points.flat().every(v=>Number.isFinite(v)&&v>=0&&v<=1)));
  ok(parts.every(s=>Number.isFinite(s.cx)&&Number.isFinite(s.cy)&&s.distance>=0&&s.distance<=1));
  eq(S.shards(q,w,h),parts);
 }
}
const q=S.normalize({...p,originX:0,originY:50,delay:80,distance:100});
const parts=S.shards(q,1920,1080).sort((a,b)=>a.distance-b.distance);
ok(parts.some(s=>s.points.length>3));ok(parts[0].distance<parts.at(-1).distance);
const u=(parts[0].distance+parts.at(-1).distance)*q.delay/200;
const near=S.pose(parts[0],q,u),far=S.pose(parts.at(-1),q,u);
ok(Math.hypot(near.dx,near.dy)>0);ok(Math.hypot(far.dx,far.dy)===0);eq(far.alpha,1);
ok(parts.every(s=>S.pose(s,q,1).alpha===0));
ok(S.shards({...q,size:32},1920,1080).length>S.shards({...q,size:500},1920,1080).length);
ok(JSON.stringify(S.shards({...q,seed:2}))!==JSON.stringify(S.shards(q)));
const reverse=S.normalize({...p,reverse:1});eq(S.progress(reverse,0,5),1);eq(S.progress(reverse,.5,5),.5);eq(S.progress(reverse,1,5),0);eq(S.progress(reverse,4,5),0);
eq(S.progress(p,4,5),0);eq(S.progress(p,4.5,5),.5);eq(S.progress(p,5,5),1);
eq(S.normalize(JSON.parse(JSON.stringify(q))),q);
for(const bad of [{mode:"bad"},{size:0},{originX:101},{delay:91},{reverse:2},{distance:-1}]){assert.throws(()=>S.normalize(bad));passed++;}
return passed;
})();
console.log(passed+" Voronoi shatter regression assertions passed.");
