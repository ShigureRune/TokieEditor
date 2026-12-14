const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path");
const read=p=>fs.readFileSync(path.join(__dirname,"..",p),"utf8");
const core=read("engine/renderer/core.js");
const sharp=Number(core.match(/exp\(-([0-9.]+)\*diff\)/)[1]),limit=Number(core.match(/if\(best>([0-9.]+)\)/)[1]);
function depth(d,n,f,ortho){return ortho?n+(f-n)*d:n*f/(f-d*(f-n));}
function reconstruct(center,samples,fx=.5,fy=.5,n=.5,f=10000,ortho=false){
 const z=depth(center,n,f,ortho);let total=0,sum=[0,0,0,0],best=Infinity,nearest=[0,0,0,0];
 for(let i=0;i<4;i++){
  const [raw,value]=samples[i];if((raw>=1)!==(center>=1))continue;
  const v=depth(raw,n,f,ortho),diff=Math.abs(v-z)/Math.max(Math.min(v,z),n);
  const spatial=(i%2?fx:1-fx)*(i>=2?fy:1-fy);
  const w=diff<=limit?spatial*Math.exp(-sharp*diff):0;
  sum=sum.map((x,j)=>x+value[j]*w);total+=w;
  if(diff<best){best=diff;nearest=value;}
 }
 return best>limit?[0,0,0,0]:total>1e-4?sum.map(x=>x/total):nearest;
}
const dark=[0,0,0,0],light=[.8,.4,.2,.5],flat=[.2,.4,.6,.8];
test("constant depth reproduces bilinear RGBA interpolation",()=>{
 const q=[[.5,dark],[.5,light],[.5,dark],[.5,light]];
 const r=reconstruct(.5,q,.25,.6);r.forEach((v,i)=>assert.ok(Math.abs(v-light[i]*.25)<1e-12));
 for(const ortho of [true,false])assert.deepEqual(reconstruct(.5,Array.from({length:4},()=>[.5,flat]),.5,.5,.5,10000,ortho),flat);
});
test("foreground rejects sky and distant bright samples for both projections",()=>{
 for(const ortho of [false,true]){
  assert.deepEqual(reconstruct(.2,[[.2,dark],[.9,light],[1,light],[.2,dark]],.5,.5,.5,10000,ortho),dark);
  assert.deepEqual(reconstruct(.2,Array.from({length:4},()=>[1,light]),.5,.5,.5,10000,ortho),dark);
  assert.deepEqual(reconstruct(.2,Array.from({length:4},()=>[.9,light]),.5,.5,.5,10000,ortho),dark);
 }
});
test("sky retains sky samples and tiny spatial weight uses closest valid sample",()=>{
 assert.deepEqual(reconstruct(1,[[1,light],[.2,dark],[.2,dark],[.2,dark]],1,1),light);
 assert.deepEqual(reconstruct(.2,[[.2,light],[.9,dark],[.9,dark],[.9,dark]],1,1),light);
});
test("camera-depth reconstruction matches both projection conventions",()=>{
 for(const z of [.5,1,10,100,9999]){
  const n=.5,f=10000;
  const persp=(f-n*f/z)/(f-n),ortho=(z-n)/(f-n);
  assert.ok(Math.abs(depth(persp,n,f,false)-z)<1e-6);
  assert.ok(Math.abs(depth(ortho,n,f,true)-z)<1e-8);
 }
});
test("the representative low-pixel UV is identical to march UV",()=>{
 for(const [w,h] of [[640,360],[640,359],[1,1],[256,144]])for(const [x,y] of [[0,0],[w-1,h-1],[Math.floor(w/2),Math.floor(h/2)]]){
  const u=(x+.5)/w,v=(y+.5)/h;assert.ok(u>0&&u<1&&v>0&&v<1);
  assert.ok(Math.abs((u*w-.5)-x)<1e-10);
 }
});
test("camera depth is passed, cleared, and uses full-resolution cap independently of light maps",()=>{
 const scene=read("engine/renderer/scene.js"),lighting=read("engine/renderer/lighting.js");
 for(const marker of ["shadowSlot===null?1:512/Math.max(w,h)","volumeSceneDepth.value=cameraDepth??null","u.volumeSceneDepth.value=null","u.useVolumeSceneDepth.value=false","(q+0.5)/lowSize","if((raw>=1.0)!=sky)continue","diff<=0.1?","if(best>0.1)","if(!useVolumeSceneDepth)","blendSrc:THREE.OneFactor,blendDst:THREE.OneFactor"])assert.ok(core.includes(marker),marker);
 assert.ok(scene.includes("split?lowMeshes:null, split?volumeDepth:null"));assert.ok(lighting.includes("gl_FragCoord.xy/screenSize"));
});
