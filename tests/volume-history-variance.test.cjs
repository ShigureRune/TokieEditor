const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path");
const source=fs.readFileSync(path.join(__dirname,"../engine/renderer/core.js"),"utf8");
const cap=(v,a,b)=>Math.max(a,Math.min(b,v));
const encode=v=>v.map((n,i)=>i===3?cap(n,0,1):Math.log2(1+Math.max(n,0)));
const decode=v=>v.map((n,i)=>i===3?cap(n,0,1):Math.max(2**n-1,0));
const zero=[0,0,0,0];
function resolve(now,depth,neighbors,history,expected,fx,fy,motion=0){
 if(motion>12)return {value:now,weight:0};
 let sum=zero.slice(),support=0;
 for(let i=0;i<4;i++){
  const tap=history[i];
  if(tap.depth<0||Math.abs(tap.depth-expected)>.02*expected+.5)continue;
  const w=(i%2?fx:1-fx)*(i>=2?fy:1-fy);
  sum=sum.map((n,j)=>n+tap.value[j]*w);support+=w;
 }
 if(support<.25)return {value:now,weight:0};
 const center=encode(now),past=encode(sum.map(n=>n/support));
 let lo=center.slice(),hi=center.slice(),first=center.slice(),second=center.map(n=>n*n),total=1;
 for(const p of neighbors){
  if(p.depth<0)continue;
  const delta=Math.abs(p.depth-depth)/Math.max(Math.min(p.depth,depth),.5);
  if(delta>.05)continue;
  const w=Math.exp(-32*delta)/(1+p.x*p.x+p.y*p.y),v=encode(p.value);
  lo=lo.map((n,j)=>Math.min(n,v[j]));hi=hi.map((n,j)=>Math.max(n,v[j]));
  first=first.map((n,j)=>n+w*v[j]);second=second.map((n,j)=>n+w*v[j]*v[j]);total+=w;
 }
 const speed=cap(motion/12,0,1),radius=1.8-.8*speed;
 const mean=first.map(n=>n/total),sigma=second.map((n,i)=>Math.sqrt(Math.max(n/total-mean[i]**2,0)));
 const lower=center.map((n,i)=>Math.min(n,Math.max(lo[i],mean[i]-radius*sigma[i]))-(i===3?.001:.002));
 const upper=center.map((n,i)=>Math.max(n,Math.min(hi[i],mean[i]+radius*sigma[i]))+(i===3?.001:.002));
 const delta=past.map((n,i)=>n-center[i]);
 const retain=Math.min(1,...delta.map((n,i)=>Math.max(0,n>=0?upper[i]-center[i]:center[i]-lower[i])/Math.max(Math.abs(n),1e-6)));
 const old=decode(center.map((n,i)=>n+delta[i]*retain)),weight=(.8-.45*speed)*cap(support,0,1)*retain;
 return {value:now.map((n,i)=>n+(old[i]-n)*weight),weight,retain,support,lower,upper};
}
const taps=(value,depth=10)=>Array.from({length:4},()=>({value,depth}));
const neighbors=(value,depth=10)=>[-1,0,1].flatMap(y=>[-1,0,1].filter(x=>x||y).map(x=>({x,y,value,depth})));
test("unchanged HDR light retains intensity and 80 percent history",()=>{
 const now=[4,2,.5,.7],r=resolve(now,10,neighbors(now),taps(now),10,.3,.6);
 assert.ok(r.value.every((v,i)=>Math.abs(v-now[i])<1e-12));assert.ok(Math.abs(r.weight-.8)<1e-12);
});
test("depth edge excludes bright neighbors and rejects invalid historical taps",()=>{
 const bright=[100,20,5,1];
 const r=resolve(zero,10,neighbors(bright,100),taps(bright),10,.5,.5);
 assert.ok(r.value.every(v=>v<.0001));assert.ok(r.weight<.001);
 for(const depth of [-1,100])assert.equal(resolve(zero,10,[],taps(bright,depth),10,.5,.5).weight,0);
});
test("bilinear history uses surviving tap coverage and rejects insufficient support",()=>{
 const now=[1,.5,.25,.5],old=taps(now,100);old[0]={value:now,depth:10};
 const r=resolve(now,10,[],old,10,.5,.5);
 assert.equal(r.support,.25);assert.ok(Math.abs(r.weight-.2)<1e-12);
 assert.equal(resolve(now,10,[],old,10,.8,.8).weight,0);
});
test("variance clipping reduces outliers while motion lowers confidence",()=>{
 const now=[1,.5,.2,.4],near=neighbors([1.1,.55,.22,.42]),old=taps([2,1,.4,.8]);
 const a=resolve(now,10,near,old,10,.5,.5,0),b=resolve(now,10,near,old,10,.5,.5,12);
 assert.ok(a.retain<1&&a.retain>0);assert.ok(a.weight>b.weight);assert.ok(b.value[0]<=a.value[0]);
 assert.equal(resolve(now,10,near,old,10,.5,.5,13).weight,0);
});
test("clipped HDR output remains finite and nonnegative for high values",()=>{
 for(const intensity of [0,.001,1,20,1024,2048]){
  const now=[intensity,intensity*.5,intensity*.2,.7],r=resolve(now,10,neighbors(now),taps([2048,1024,500,1]),10,.3,.7,6);
  assert.ok(r.value.every(Number.isFinite));assert.ok(r.value.every(n=>n>=0));assert.ok(r.value[3]<=1);
 }
});
test("shader wiring retains reprojection checks and GPU history lifecycle",()=>{
 for(const k of ["support<0.25","past/=support","if(delta>0.05)continue","second/total-mean*mean","historySpace(past)","float retain=","confidence=clamp(support,0.0,1.0)*retain","mix(now,old,historyWeight)","motionPixels>12.0","dynamicHistory={...next,slot:write","bindChecked(dynamicDepth)"])assert.ok(source.includes(k),k);
});
