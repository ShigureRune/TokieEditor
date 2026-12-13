const test=require("node:test"),assert=require("node:assert/strict");
const a=require("../engine/tokie-analysis-audio.js"),e=require("../engine/tokie-analysis-export.js");
test("zero PCM is measured silence, missing PCM is unknown",()=>{
 const z=a.accumulator(0,1);assert.equal(z.finish().status,"not_analyzed");
 z.push([new Float32Array(1000)],1000,0);assert.equal(z.finish().status,"silent");
 const p=a.accumulator(0,1);p.push([new Float32Array(500)],1000,0);assert.equal(p.finish().status,"partial");
});
test("streaming samples carry offset and never fill gaps with zero",()=>{
 const p=a.accumulator(3,1);p.push([new Float32Array(1000).fill(.5)],1000,3);
 const r=p.finish();assert.equal(r.status,"measured");assert.equal(r.frames[0].sourceStart,3);assert.ok(Math.abs(r.rms-.5)<1e-8);
 const gap=a.accumulator(0,1);gap.push([new Float32Array(200)],1000,0);gap.push([new Float32Array(200)],1000,.8);
 const g=gap.finish();assert.equal(g.status,"partial");assert.ok(g.frames.every(f=>f.end<=.2000001||f.start>=.799999));
 assert.equal(a.summarize(g.frames,1).silence.length,0);
});
test("container inspection distinguishes no track from failed decode",async()=>{
 class Input{async getPrimaryAudioTrack(){return null;}dispose(){}}
 const m={Input,BlobSource:class{},ALL_FORMATS:[]};
 assert.equal((await a.analyze({size:10},{length:1,loadModule:async()=>m,Audio:null})).status,"no_audio_track");
 const x=await a.analyze({size:10},{length:1,loadModule:async()=>{throw Error("bad");},Audio:class{async decodeAudioData(){throw Error("bad");}async close(){}}});
 assert.equal(x.status,"decode_failed");assert.equal(x.frames,undefined);
});
test("mapping and export retain missing fields and full stages",()=>{
 const mapping=e.mapping({id:3,asset:8,start:10,length:4,offset:5,layer:2},60,0);
 assert.deepEqual(e.time(11,mapping),{timelineSeconds:11,sourceSeconds:6,timelineFrame:660,itemLocalSeconds:1});
 const r={source:{mapping},stages:[{level:1,samples:[{sampleLocalTime:1,thumbnail:"x.jpg",thumbnailData:"data:x"}]}],rows:[{start:10,end:12,type:"tail"}],audio:{status:"decode_failed"},activity:[],details:[],mixed:[]};
 const d=e.documents(r,[{start:10,end:12,peakTime:11,peakStart:10,peakEnd:12,motion:80,detail:40,sound:null,text:null,approximate:true}],"0.45.1");
 assert.deepEqual(d.highlight.candidates[0].missingMetrics,["sound","text"]);assert.equal(d.highlight.candidates[0].thumbnail,"x.jpg");assert.equal(d.frame.stages[0].samples[0].thumbnailData,undefined);assert.equal(d.highlight.candidates[0].rest.length,1);
});
