const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path"),vm=require("node:vm");
const root=path.join(__dirname,".."),html=fs.readFileSync(path.join(root,"index.html"),"utf8");
const ep=vm.runInNewContext(fs.readFileSync(path.join(root,"engine/environment-particles.js"),"utf8")+"\nEnvironmentParticles");
test("inverse direction orthogonal to all component policies",()=>{
 for(const type of Object.keys(ep.names)){
  assert.equal(ep.normalizeClip(type).inverse,false);
  const defaults=ep.clipParts(type);
  for(const mode of ["auto","all","none","custom"])for(const inverse of [false,true]){
   const cfg={...ep.normalizeClip(type,{mode,inverse,expansion:5,feather:8}),defaults};
   assert.equal(ep.clipComposite(cfg),inverse?"destination-out":"destination-in");
   for(const part of Object.keys(defaults))assert.equal(ep.clipEnabled(cfg,part),mode==="all"||(mode==="auto"||mode==="custom")&&defaults[part]);
  }
 }
 assert.throws(()=>ep.normalizeClip("flame",{inverse:"true"}));
});
test("protected interior and feathered exterior are complementary",()=>{
 const w=21,h=21,a=new Uint8ClampedArray(w*h*4),at=x=>(10*w+x)*4+3;
 a[at(10)]=255;ep.expandAlphaMask(a,w,h,5,3);
 const inverse=x=>255-a[at(x)];
 assert.equal(inverse(10),0);assert.equal(inverse(15),0);assert.ok(inverse(16)>0&&inverse(16)<255);assert.equal(inverse(18),255);
 assert.equal(ep.burnSourceHidden(ep.normalizeClip("dissolveBurn")),true);
 assert.equal(ep.burnSourceHidden(ep.normalizeClip("dissolveBurn",{inverse:true})),false);
 assert.equal(ep.burnSourceHidden(ep.normalizeClip("dissolveBurn",{inverse:true,mode:"none"})),true);
});
test("legacy and inverse burn settings validate",()=>{
 const code=html.slice(html.indexOf("function validateWorkspaceEffects("),html.indexOf("function workspacePreviewOnly("));
 const validate=new Function("EnvironmentParticles","validateCodeNumber",code+"\nreturn validateWorkspaceEffects;")(ep,(v,k,l,h)=>{if(typeof v!=="number"||!Number.isFinite(v)||v<l||v>h)throw Error(k)});
 const b={duration:4,seed:1,stagger:72};validate({burn:b});validate({burn:{...b,inverse:true,mode:"all",expansion:5,feather:8}});
 assert.throws(()=>validate({burn:{...b,inverse:1}}));
});