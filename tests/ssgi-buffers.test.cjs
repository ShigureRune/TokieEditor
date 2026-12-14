const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path"),vm=require("node:vm");
const read=p=>fs.readFileSync(path.join(__dirname,"..",p),"utf8"),ctx={};
vm.runInNewContext(read("engine/renderer/core.js"),ctx);
const {create,ssgiBufferSize,ssgiCaptureMeshes,SSGI_TRACE_SHADER,SSGI_COMPOSITE_SHADER}=ctx.TokieRendererCore;
class Color{
 constructor(r=0,g=0,b=0){this.r=r;this.g=g;this.b=b;}
 clone(){return new Color(this.r,this.g,this.b);}
 multiplyScalar(v){this.r*=v;this.g*=v;this.b*=v;return this;}
}
const material=()=>({isMeshStandardMaterial:true,opacity:1,depthWrite:true,color:new Color(.8,.4,.2),metalness:.5});
const mesh=(m=material())=>({isMesh:true,material:m,geometry:{getAttribute:n=>n==="normal"?{}:null}});
const scene=(...nodes)=>({traverseVisible:fn=>nodes.forEach(fn)});
function harness(){
 const targets=[],temp=[],draws=[];
 const state={complete:true,hdr:true,lost:false,throwOn:0,target:{id:"old"},face:2,mip:3,alpha:.25,color:new Color(.1,.2,.3)};
 class Target{
  constructor(w,h,options){this.width=w;this.height=h;this.options=options;this.texture={};targets.push(this);}
  dispose(){this.disposed=true;}
 }
 class Depth{constructor(w,h,type){this.width=w;this.height=h;this.type=type;}}
 class Mat{constructor(options){Object.assign(this,options);temp.push(this);}dispose(){this.disposed=true;}}
 class Normal extends Mat{constructor(o){super(o);this.kind="normal";}}
 class Basic extends Mat{constructor(o){super(o);this.kind="albedo";}}
 let renderer;
 class Renderer{
  constructor(){renderer=this;this.domElement={addEventListener(){},removeEventListener(){},remove(){}};this.shadowMap={};this.autoClear=true;this.extensions={has:()=>state.hdr};this.capabilities={maxTextureSize:4096};}
  setPixelRatio(){} setSize(){}
  setClearColor(c,a){state.color=c instanceof Color?c.clone():new Color(c,c,c);state.alpha=a;}
  getClearColor(c){Object.assign(c,state.color);return c;} getClearAlpha(){return state.alpha;}
  getContext(){return {isContextLost:()=>state.lost,FRAMEBUFFER:1,FRAMEBUFFER_COMPLETE:2,checkFramebufferStatus:()=>state.complete?2:0};}
  getRenderTarget(){return state.target;}getActiveCubeFace(){return state.face;}getActiveMipmapLevel(){return state.mip;}
  setRenderTarget(t,f=0,m=0){state.target=t;state.face=f;state.mip=m;}
  clear(){}
  render(s,c){let mats=[];s.traverseVisible(n=>{if(n.isMesh)mats.push(n.material);});draws.push({target:state.target,shadow:this.shadowMap.enabled,mats});if(draws.length===state.throwOn)throw Error("mock draw failed");}
  dispose(){}forceContextLoss(){}
 }
 const T={WebGLRenderer:Renderer,WebGLRenderTarget:Target,DepthTexture:Depth,MeshNormalMaterial:Normal,MeshBasicMaterial:Basic,Color,HalfFloatType:1,UnsignedByteType:2,UnsignedIntType:3,NearestFilter:4,NoColorSpace:""};
 const surface=create(T,()=>{});
 state.color=new Color(.1,.2,.3);state.alpha=.25;
 const camera={isPerspectiveCamera:true,near:.5,far:1000,projectionMatrix:{clone:()=>({p:1})},projectionMatrixInverse:{clone:()=>({p:2})}};
 return {surface,targets,temp,draws,state,renderer,camera,T};
}
test("bounded half-resolution GI buffer size",()=>{
 for(const [w,h,limit,x,y] of [[1280,720,4096,640,360],[4000,2000,4096,768,384],[1920,1080,256,256,144],[3,1,4096,2,1]]){
  const s=ssgiBufferSize(w,h,limit);assert.equal(s[0],x);assert.equal(s[1],y);
 }
 assert.equal(ssgiBufferSize(0,10,4096),null);assert.equal(ssgiBufferSize(10,10,NaN),null);
});
test("capture rejects unsupported materials, geometry, lighting and scene effects",()=>{
 const m=mesh();assert.equal(ssgiCaptureMeshes(scene(m))[0],m);
 for(const overrides of [{map:{}},{normalMap:{}},{transparent:true},{opacity:.5},{metalness:NaN},{emissive:new Color(1,0,0)},{isMeshPhysicalMaterial:true},{wireframe:true},{depthWrite:false}]){
  assert.equal(ssgiCaptureMeshes(scene(mesh({...material(),...overrides}))),null);
 }
 for(const n of [{...m,isSkinnedMesh:true},{...m,isInstancedMesh:true},{isSprite:true},{isLight:true,isAmbientLight:true},{...m,geometry:{getAttribute:()=>null}}])assert.equal(ssgiCaptureMeshes(scene(m,n)),null);
 for(const k of ["background","fog","environment","overrideMaterial"])assert.equal(ssgiCaptureMeshes({...scene(m),[k]:{}}),null);
});
test("capture is explicit, scoped by caller, separate from normal render, and returns aligned buffers",()=>{
 const h=harness(),m=mesh(),original=m.material,s=scene(m,{isLight:true,isDirectionalLight:true});
 assert.equal(h.surface.captureSSGIBuffers(s,h.camera,1280,720),null);assert.equal(h.targets.length,0);
 h.surface.render(s,h.camera,1280,720);assert.equal(h.targets.length,0);h.draws.length=0;
 const b=h.surface.captureSSGIBuffers(s,h.camera,1280,720,{directOnly:true});
 assert.ok(b);assert.equal(b.width,640);assert.equal(b.height,360);assert.equal(b.near,.5);assert.equal(b.orthographic,false);
 assert.equal(h.targets.length,3);assert.equal(h.targets[0].options.type,h.T.HalfFloatType);assert.equal(h.targets[1].options.type,h.T.UnsignedByteType);
 assert.equal(b.depth,h.targets[0].depthTexture);assert.equal(b.normal,h.targets[1].texture);assert.equal(b.albedo,h.targets[2].texture);
 assert.equal(h.draws[0].mats[0],original);assert.equal(h.draws[0].shadow,true);
 assert.equal(h.draws[1].mats[0].kind,"normal");assert.equal(h.draws[1].shadow,false);
 assert.equal(h.draws[2].mats[0].kind,"albedo");assert.equal(h.draws[2].mats[0].color.r,.4);
 assert.equal(m.material,original);assert.ok(h.temp.every(t=>t.disposed));assert.equal(h.state.target.id,"old");
 assert.equal(h.state.face,2);assert.equal(h.state.mip,3);assert.equal(h.state.alpha,.25);assert.equal(h.state.color.r,.1);assert.equal(h.renderer.autoClear,true);assert.equal(h.renderer.shadowMap.enabled,true);
 h.surface.captureSSGIBuffers(s,h.camera,1280,720,{directOnly:true});assert.equal(h.targets.length,3);
 h.surface.captureSSGIBuffers(s,h.camera,640,360,{directOnly:true});assert.equal(h.targets.length,6);assert.ok(h.targets.slice(0,3).every(t=>t.disposed));
 h.surface.dispose();assert.ok(h.targets.every(t=>t.disposed));
});
test("capture failure restores materials/state and disposes partial buffers; HDR absence allocates nothing",()=>{
 const h=harness(),m=mesh(),original=m.material,s=scene(m);
 h.state.hdr=false;assert.equal(h.surface.captureSSGIBuffers(s,h.camera,1280,720,{directOnly:true}),null);assert.equal(h.targets.length,0);
 h.state.hdr=true;h.state.throwOn=2;
 assert.equal(h.surface.captureSSGIBuffers(s,h.camera,1280,720,{directOnly:true}),null);
 assert.equal(m.material,original);assert.ok(h.targets.every(t=>t.disposed));assert.ok(h.temp.every(t=>t.disposed));
 assert.equal(h.state.target.id,"old");assert.equal(h.renderer.shadowMap.enabled,true);assert.equal(h.renderer.autoClear,true);
 h.state.throwOn=0;h.state.complete=false;
 assert.equal(h.surface.captureSSGIBuffers(s,h.camera,1280,720,{directOnly:true}),null);
 assert.ok(h.targets.every(t=>t.disposed));
});

test("receiver-only mask is optional, depth aligned and restores original materials",()=>{
 const h=harness(),a=mesh(),b=mesh(),ma=a.material,mb=b.material;
 const g=h.surface.captureSSGIBuffers(scene(a,b),h.camera,640,360,{directOnly:true,receiverMeshes:new Set([a])});
 assert.ok(g.mask);assert.equal(h.targets.length,4);assert.equal(h.draws.length,4);
 assert.equal(h.draws[3].mats[0].color,0xffffff);assert.equal(h.draws[3].mats[1].color,0);
 assert.equal(a.material,ma);assert.equal(b.material,mb);assert.ok(h.temp.every(t=>t.disposed));
});
test("screen-space shaders have bounded traversal, receiver mask and depth guard",()=>{
 for(const token of ["j<=16","k<4","i<4","projectPoint","inFront","dot(normalAt(hit),dir)","gMask","gAlbedo","sum*0.25"])assert.ok(SSGI_TRACE_SHADER.includes(token),token);
 for(const token of ["base.a>0.0","gMask","abs(z-lz)","colorspace_fragment"])assert.ok(SSGI_COMPOSITE_SHADER.includes(token),token);
});
test("scope accepts only identical single unshadowed supported sources and keeps CPU fallback",()=>{
 const c={};vm.runInNewContext(read("engine/renderer/scene.js"),c);
 const {ssgiCommonLight}=c.TokieRendererScene;
 const l={type:"directional",giId:7,giStrength:.5,sourceGain:.6,direction:[0,0,1],color:[1,1,1]};
 const a={id:1,giModel:true,opaque:true,opacity:1,camera:{projection:"orthographic"},hasTimelineLights:true,lights:[l]},b={...a,id:2};
 assert.equal(ssgiCommonLight([a],[a,b]),l);
 for(const change of [{giModel:false},{opacity:.5},{emitter:true},{pbr:true},{distanceFog:{}},{shadowIds:[7]},{camera:{projection:"perspective"}},{lights:[]},{lights:[{...l,giId:8}]},{lights:[{...l,giStrength:0}]},{lights:[l,l]},{lights:[{...l,type:"spot"}]}])assert.equal(ssgiCommonLight([a],[a,{...b,...change}]),null);
 assert.equal(ssgiCommonLight([a,b],[a,b]),null);
 assert.equal(ssgiCommonLight([a],[a]),null);
 const src=read("engine/renderer/scene.js");
 assert.ok(src.indexOf("if(done)return true")<src.indexOf("for(const bounce of estimateGIBounces"));
 assert.ok(src.includes('get("ssgi")==="1"'));
});

test("positional source scope compares actual native source parameters, not center gain or direction",()=>{
 const c={};vm.runInNewContext(read("engine/renderer/scene.js"),c);
 const {ssgiCommonLight,giIncident}=c.TokieRendererScene;
 for(const type of ["point","spot"]){
  const l={type,giId:7,giStrength:.5,sourceGain:.6,gain:.2,direction:[0,0,1],color:[1,.5,.25],position:[0,0,256],range:1024,decay:2,aim:[0,0,-1],cone:Math.PI/4,penumbra:.5};
  const a={id:1,giModel:true,opaque:true,opacity:1,camera:{projection:"orthographic"},hasTimelineLights:true,lights:[l]};
  const b={...a,id:2,lights:[{...l,gain:.1,direction:[1,0,0],color:[1,.5+1e-12,.25]}]};
  assert.equal(ssgiCommonLight([a],[a,b]),l);
  for(const change of [{giOnly:true},{shadow:{}},{giId:8},{position:[0,0,257]},{range:0},{range:1000},{decay:-1},{decay:1},{sourceGain:.7},{giStrength:.4},{color:[1,0,0]}]){
   assert.equal(ssgiCommonLight([a],[a,{...b,lights:[{...b.lights[0],...change}]}]),null);
  }
  assert.equal(ssgiCommonLight([a],[a,{...b,shadowId:0}]),null);
  if(type==="spot")for(const change of [{aim:[0,0,1]},{aim:[0,0,0]},{cone:0},{penumbra:1.1},{penumbra:.1}])assert.equal(ssgiCommonLight([a],[a,{...b,lights:[{...l,...change}]}]),null);
  const incident=giIncident(l,[0,0,0]);assert.ok(incident.attenuation>0);
  assert.equal(giIncident(l,[0,0,-800]),null);
 }
});
test("shader evaluates position-dependent source and rejects invalid upsample taps",()=>{
 for(const token of ["directDiffuse(hit)","lightPosition-positionAt","65536.0","distanceToLight>=lightRange","lightType==2","lightPenumbra","x*x*(3.0-2.0*x)"])assert.ok(SSGI_TRACE_SHADER.includes(token),token);
 for(const token of ["lowSize","y<2","x<2","gMask,nearest","gMask,uv","td>=1.0","similarity<0.8","plane>=planeTol","sum/weights","abs(z-lz)"])assert.ok(SSGI_COMPOSITE_SHADER.includes(token),token);
 const core=read("engine/renderer/core.js");
 assert.ok(core.includes("applyMatrix4(camera.matrixWorldInverse)"));
 assert.ok(core.includes("lightAim:aim"));
});
