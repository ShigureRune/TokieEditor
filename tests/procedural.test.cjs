const test=require("node:test"),assert=require("node:assert/strict");
const P=require("../engine/tokie-procedural.js");
test("procedural defaults and bounded dimensions",()=>{
 const p=P.normalize({mode:"3d",width:2048,height:1024});assert.equal(p.mode,"3d");
 for(const input of [{width:4097},{width:4096,height:4096},{seed:-1},{scale:NaN},{mode:"unknown"},{extra:1},{mode:"3d",source:"vec3 material(vec3 p,float t){return p;}"}])assert.throws(()=>P.normalize(input));
 assert.equal(P.normalize().mode,"auto");
});
test("source is bounded and never evaluated as JavaScript",()=>{
 assert.throws(()=>P.normalize({source:"void main(){while(true) {}}"}));
 assert.throws(()=>P.normalize({source:"#include <file>"}));
 assert.throws(()=>P.normalize({source:"x".repeat(16001)}));
 assert.deepEqual(P.normalize(JSON.parse(JSON.stringify(P.normalize()))),P.normalize());
});
test("clipping settings validate and preserve older projects",()=>{
 const old=P.normalize({mode:"3d"});assert.equal(old.clipEnabled,false);
 const cut=P.normalize({clipEnabled:true,clipAxis:"-z",clipOffset:0.25,clipSpeed:1});
 assert.deepEqual(P.normalize(JSON.parse(JSON.stringify(cut))),cut);
 for(const input of [{clipEnabled:1},{clipAxis:"w"},{clipOffset:2},{clipSpeed:11}])assert.throws(()=>P.normalize(input));
});
