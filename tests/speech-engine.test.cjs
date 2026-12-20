const test=require("node:test"),assert=require("node:assert/strict");
const api=require("../engine/speech-engine.js");
test("speaker styles are discovered and singing styles excluded",()=>{
 assert.deepEqual(api.talkStyles([{name:"Example",styles:[{id:2,name:"normal",type:"talk"},{id:4,name:"streaming",type:"streaming_talk"},{id:3,name:"song",type:"sing"},{id:2,name:"duplicate"}]}]),[{id:"2",name:"Example / normal",credit:"VOICEVOX:Example"},{id:"4",name:"Example / streaming",credit:"VOICEVOX:Example"}]);
 assert.throws(()=>api.validateText(" "));assert.throws(()=>api.bridgeOrigin("https://example.com"));assert.equal(api.bridgeOrigin("http://127.0.0.1:8765"),"http://127.0.0.1:8765");
});
const wav=()=>{const a=new Uint8Array(44);a.set([82,73,70,70],0);a.set([87,65,86,69],8);return new Blob([a],{type:"audio/wav"});};
test("VOICEVOX query and synthesis use local API",async()=>{
 const calls=[],mock=async(url,opts)=>{calls.push([url,opts]);return {ok:true,json:async()=>({speedScale:1}),blob:async()=>wav()};};
 const result=await api.synthesize(mock,"voicevox","https://example.com","2","hello");
 assert.equal(result.type,"audio/wav");assert.ok(calls[0][0].startsWith("http://127.0.0.1:50021/audio_query?"));assert.ok(calls[1][0].endsWith("/synthesis?speaker=2"));assert.equal(calls[1][1].body,'{"speedScale":1}');
});
test("yukkuri uses fixed local bridge and selected voice",async()=>{
 const calls=[],mock=async(url,opts)=>{calls.push([url,opts]);return {ok:true,blob:async()=>wav()};};
 await api.synthesize(mock,"yukkuri","http://127.0.0.1:8765","reimu","hello");assert.equal(calls[0][0],"http://127.0.0.1:8765/api/yukkuri/synthesis");assert.equal(JSON.parse(calls[0][1].body).voice,"reimu");
 await assert.rejects(api.synthesize(mock,"yukkuri","https://example.com","reimu","hello"));
});

test("local editor proxies VOICEVOX through the same origin",async()=>{
 const calls=[],mock=async(url,opts)=>{calls.push([url,opts]);return {ok:true,json:async()=>[{name:"Test",styles:[{id:3,name:"normal"}]}],blob:async()=>wav()};};
 const origin="http://127.0.0.1:8765";
 assert.equal((await api.speakers(mock,"voicevox",origin))[0].id,"3");
 await api.synthesize(mock,"voicevox",origin,"3","hello");
 assert.equal(calls[0][0],origin+"/api/voicevox/speakers");assert.equal(calls[1][0],origin+"/api/voicevox/synthesis");assert.equal(JSON.parse(calls[1][1].body).voice,"3");
});

test("alternate loopback ports use the local bridge",async()=>{
 const calls=[],mock=async(url)=>{calls.push(url);return {ok:true,json:async()=>[{name:"Test",styles:[{id:3,name:"normal"}]}]};};
 const origin="http://127.0.0.1:18766";
 assert.equal(api.bridgeOrigin(origin),origin);
 assert.equal((await api.speakers(mock,"voicevox",origin))[0].id,"3");
 assert.equal(calls[0],origin+"/api/voicevox/speakers");
 for(const bad of ["http://127.0.0.1:65536","http://127.0.0.1:8765.example.com","https://127.0.0.1:8765"])assert.equal(api.isBridge(bad),false);
});
