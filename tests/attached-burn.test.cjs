const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path"),vm=require("node:vm");
const root=path.join(__dirname,".."),html=fs.readFileSync(path.join(root,"index.html"),"utf8");
const ep=vm.runInNewContext(fs.readFileSync(path.join(root,"engine/environment-particles.js"),"utf8")+"\nEnvironmentParticles");
test("alpha expansion and exterior feather",()=>{
 const a=new Uint8ClampedArray(11*11*4),at=(x,y)=>(y*11+x)*4+3;a[at(5,5)]=255;
 ep.expandAlphaMask(a,11,11,2,2);
 assert.equal(a[at(5,5)],255);assert.equal(a[at(7,5)],255);assert.ok(a[at(8,5)]>0&&a[at(8,5)]<255);assert.equal(a[at(9,5)],0);
 const empty=new Uint8ClampedArray(64);ep.expandAlphaMask(empty,4,4,2,2);assert.ok(!empty.some(Boolean));
});
test("independent flame and ash passes",()=>{
 let flames=0,ash=0;const grad=()=>({addColorStop(){}});
 const ctx=new Proxy({quadraticCurveTo(){flames++;},fillRect(){ash++;},createLinearGradient:grad,createRadialGradient:grad},{get(o,k){return o[k]??(()=>{});}});
 const p=ep.normalize({type:"dissolveBurn"});
 ep.drawBurn(ctx,p,1,960,540,120,"flame");assert.ok(flames>0);assert.equal(ash,0);
 flames=0;ep.drawBurn(ctx,p,1,960,540,120,"ash",()=>true);assert.equal(flames,0);assert.ok(ash>0);
 ash=0;ep.drawBurn(ctx,p,1,960,540,120,"ash",()=>false);assert.equal(ash,0);
});
test("legacy and extended burn settings accepted",()=>{
 const code=html.slice(html.indexOf("function validateWorkspaceEffects("),html.indexOf("function workspacePreviewOnly("));
 const validate=new Function("validateCodeNumber",code+"\nreturn validateWorkspaceEffects;")((v,k,l,h)=>{if(typeof v!=="number"||!Number.isFinite(v)||v<l||v>h)throw Error(k)});
 const burn={duration:4,seed:1,stagger:72};validate({burn});validate({burn:{...burn,clipping:true,expansion:5,feather:8}});
 for(const bad of [{clipping:1},{expansion:-1},{feather:201}])assert.throws(()=>validate({burn:{...burn,...bad}}));
});