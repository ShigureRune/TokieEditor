const test=require("node:test"),assert=require("node:assert/strict");
const v6=require("../engine/tokie-caption3d-v6.js"),preview=require("../engine/tokie-model-preview.js");

test("V6 foundation is explicitly selected without changing legacy defaults",()=>{
 assert.equal(preview.caption3DVersion(""),"v5");
 assert.equal(preview.caption3DVersion("?caption3dv6=0"),"v5");
 assert.equal(preview.caption3DVersion("?caption3dv6=1"),"v6");
 assert.equal(preview.caption3DVersion("?caption3dv6=1&caption3dv2=0"),"v6");
 assert.equal(preview.caption3DVersion("?caption3dv3=1"),"v3");
 assert.equal(preview.caption3DVersion("?caption3dv3=0"),"v2");
 assert.equal(preview.caption3DVersion("?caption3dv2=0"),"v1");
});
test("V6 is deliberately empty and does not create any mesh",async()=>{
 assert.equal(v6.describe().implemented,false);
 assert.equal(v6.describe().triangles,0);
 assert.equal(v6.describe().vertices,0);
 assert.equal(await v6.load({text:"字幕"},{bevelEnabled:false},{}),null);
 assert.equal(await v6.load({text:"字幕"},{bevelEnabled:true},{}),null);
});
test("V6 preview dispatch never enters V2-V5 or the legacy rendering path",async()=>{
 const saved=new Map();
 for(const key of ["location","TokieCaption3DV6","TokieCaption3DV2","document"]){
  saved.set(key,Object.getOwnPropertyDescriptor(globalThis,key));
 }
 const fail=()=>{throw Error("legacy path entered");};
 try{
  Object.defineProperty(globalThis,"location",{configurable:true,value:{search:"?caption3dv6=1"}});
  Object.defineProperty(globalThis,"TokieCaption3DV6",{configurable:true,value:v6});
  Object.defineProperty(globalThis,"TokieCaption3DV2",{configurable:true,get:fail});
  Object.defineProperty(globalThis,"document",{configurable:true,get:fail});
  assert.equal(await preview.loadCaption3D({text:"字幕"},{bevelEnabled:true},{}),null);
  Object.defineProperty(globalThis,"TokieCaption3DV6",{configurable:true,value:undefined});
  await assert.rejects(preview.loadCaption3D({text:"字幕"},{bevelEnabled:false},{}),/V6/);
 }finally{for(const [key,descriptor] of saved){if(descriptor)Object.defineProperty(globalThis,key,descriptor);else delete globalThis[key];}}
});
