"use strict";
const assert=require("node:assert/strict");
require("../engine/shatter-effect.js");
const passed=(()=>{
const S=WorkspaceShatter;
let passed=0;const eq=(a,b)=>{assert.deepEqual(a,b);passed++;};const ok=v=>{assert.ok(v);passed++;};
const p=S.normalize({duration:1,columns:6,rows:4,spread:350,fall:250,spin:180,seed:1}),parts=S.shards(p);
eq(parts.length,48);eq(S.progress(p,0,5),0);eq(S.progress(p,4,5),0);eq(S.progress(p,4.5,5),.5);eq(S.progress(p,5,5),1);eq(S.progress(p,.25,.5),.5);
eq(S.shards(p),parts);ok(JSON.stringify(S.shards({...p,seed:2}))!==JSON.stringify(parts));
const area=parts.reduce((sum,{points:[[a,b],[c,d],[e,f]]})=>sum+Math.abs((c-a)*(f-b)-(e-a)*(d-b))/2,0);
ok(Math.abs(area-1)<1e-10);
ok(parts.every(s=>s.points.every(v=>v.every(x=>x>=0&&x<=1))));
eq(S.pose(parts[0],p,0),{dx:0,dy:0,rotation:parts[0].rotation*0,alpha:1});
eq(S.pose(parts[0],p,1).alpha,0);ok(S.pose(parts[0],p,.7).alpha<1);
eq(S.fit(960,540,100,100),{x:210,y:0,w:540,h:540});
eq(S.normalize(JSON.parse(JSON.stringify(p))),p);
for(const bad of [{columns:1},{rows:7},{seed:-1},{duration:0},{spin:Infinity},{spread:NaN},{oops:1}]){assert.throws(()=>S.normalize(bad));passed++;}
const calls=[];let depth=0;
const ctx=new Proxy({save(){depth++;},restore(){depth--;}},{get(o,k){return k in o?o[k]:(...v)=>calls.push([k,...v]);}});
S.draw(ctx,{},S.fit(960,540,1280,720),parts,p,.5,.5,960,540);
eq(calls.filter(x=>x[0]==="drawImage").length,48);eq(calls.filter(x=>x[0]==="clip").length,48);eq(depth,0);
ok(calls.flat().filter(x=>typeof x==="number").every(Number.isFinite));
calls.length=0;S.draw(ctx,{},S.fit(960,540,1280,720),parts,p,1,.5,960,540);eq(calls.map(x=>x[0]),["clearRect"]);
calls.length=0;S.draw(ctx,{},S.fit(960,540,1280,720),parts,p,0,.5,960,540);eq(calls.map(x=>x[0]),["clearRect","drawImage"]);
return passed;
})();
console.log(passed+" shatter regression assertions passed.");
