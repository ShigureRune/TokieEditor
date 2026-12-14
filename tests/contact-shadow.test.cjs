const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path"),vm=require("node:vm");
const read=p=>fs.readFileSync(path.join(__dirname,"..",p),"utf8");
const ctx={};vm.runInNewContext(read("engine/renderer/lighting.js"),ctx);
const L=ctx.TokieRendererLighting;
function vendorChunk(){
 const source=read("engine/vendor/three-r170/build/three.module.min.js");
 const key='shadowmap_pars_fragment:',start=source.indexOf(key)+key.length,end=source.indexOf('",shadowmap_pars_vertex:',start);
 return JSON.parse(source.slice(start,end+1));
}
test("contact shadow patch applies to actual r170 chunk and is idempotent",()=>{
 const original=vendorChunk(),T={ShaderChunk:{shadowmap_pars_fragment:original}};
 assert.equal(L.installContactShadows(T),true);
 const patched=T.ShaderChunk.shadowmap_pars_fragment;
 assert.ok(patched.includes("TOKIE_CONTACT_SHADOW_V1"));
 assert.ok(patched.includes("if(shadowRadius<0.0)"));
 for(const axis of ["x","y"])assert.equal(patched.split("texelSize."+axis+" * tokieFilterRadius;").length-1,2);
 assert.equal(patched.slice(patched.indexOf("vec2 cubeToUV(")),original.slice(original.indexOf("vec2 cubeToUV(")));
 assert.equal(L.installContactShadows(T),true);
 assert.equal(T.ShaderChunk.shadowmap_pars_fragment,patched);
});
test("unrecognized shader layouts retain their original code",()=>{
 const T={ShaderChunk:{shadowmap_pars_fragment:"unsupported"}};
 assert.equal(L.installContactShadows(T),false);
 assert.equal(T.ShaderChunk.shadowmap_pars_fragment,"unsupported");
 assert.equal(L.installContactShadows({}),false);
});
test("only soft planar lights opt in; hard and point lights keep legacy PCF",()=>{
 const make=(point,softness)=>{
  const light={isPointLight:point,shadow:{camera:{updateProjectionMatrix(){}},mapSize:{set(){}}}};
  L.configureShadow(light,{strength:1,softness,range:500},1920);
  return light.shadow.radius;
 };
 assert.equal(make(false,0),1);
 assert.equal(make(false,60),-4);
 assert.equal(make(true,60),4);
});
test("renderer installs contact filtering before WebGL creation",()=>{
 const source=read("engine/renderer/core.js");
 assert.ok(source.indexOf("installContactShadows(THREE)")>=0);
 assert.ok(source.indexOf("installContactShadows(THREE)")<source.indexOf("new THREE.WebGLRenderer"));
});
