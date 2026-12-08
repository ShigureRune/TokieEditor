const test=require("node:test"),assert=require("node:assert/strict"),T=require("../engine/templates.js");
const decode=d=>{if(d.schema!=="tokie-characters/1"||!Array.isArray(d.characters))throw Error("characters");return d.characters;},project=p=>{if(!Array.isArray(p.assets))throw Error("project");return p;};
const chars={schema:"tokie-characters/1",characters:[{id:"a",pitchPercent:105}]};
const p={schema:"tokie-project/1",width:1920,height:1080,fps:60,layerCount:12,position:9,assets:[{id:1,name:"test.wav"}],items:[]};
const m=T.manifest("template_test","実況",p,chars,[{id:1,size:3,type:"audio/wav"}]);
test("independent template snapshot",()=>{assert.equal(m.project.position,0);assert.equal(p.position,9);assert.equal(m.characters.characters[0].pitchPercent,105);assert.equal(T.validate(m,project,decode).total,3);assert.throws(()=>T.validate({...m,schema:"ai-workspace-preset/1"},project,decode));});
test("media limits and ordering",()=>{assert.throws(()=>T.validate({...m,media:[{id:2,size:3,type:"audio/wav"}]},project,decode));assert.throws(()=>T.validate({...m,media:[{id:1,size:T.maxMedia+1,type:"audio/wav"}]},project,decode));});
test("merge preserves unrelated profiles",()=>{const result=T.merge([{id:"a",pitchPercent:100},{id:"b"}],chars.characters,decode);assert.deepEqual(result.merged,[{id:"b"},{id:"a",pitchPercent:105}]);assert.equal(result.changed.length,1);});
test("binary round trip",async()=>{const file=T.pack(m,{"1":new Blob(["abc"],{type:"audio/wav"})}),decoded=await T.unpack(file,project,decode);assert.deepEqual(decoded.manifest,m);assert.equal(await decoded.blobs["1"].text(),"abc");await assert.rejects(T.unpack(file.slice(0,file.size-1),project,decode));await assert.rejects(T.unpack(new Blob(["invalid"]),project,decode));});
