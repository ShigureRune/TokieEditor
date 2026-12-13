const test=require("node:test"),assert=require("node:assert/strict"),f=require("../engine/tokie-frame-export.js");
test("fixed frame count supports 60fps and fractional range",()=>{
 assert.equal(f.countFrames(0,10,60),600);
 assert.equal(f.countFrames(2,3,30),30);
 assert.equal(f.countFrames(0,.041,60),3);
 assert.throws(()=>f.countFrames(0,121,60));
});
test("frame clock awaits drawing and encoder backpressure without skipping",async()=>{
 const events=[];
 await f.runFrames({start:3,end:3.1,fps:30,render:async(t,i)=>{events.push(["start",i,t]);await Promise.resolve();events.push(["drawn",i]);},add:async(t,d,k)=>{events.push(["encoded",t,d,k]);await Promise.resolve();},yieldFrame:async()=>{}});
 assert.equal(events.length,9);
 for(let i=0;i<3;i++){assert.deepEqual(events[i*3],["start",i,3+i/30]);assert.deepEqual(events[i*3+1],["drawn",i]);assert.deepEqual(events[i*3+2],["encoded",i/30,1/30,i===0||i===2]);}
});
test("cancel stops before encoding an unfinished frame",async()=>{
 const c=new AbortController();let added=0;
 await assert.rejects(f.runFrames({start:0,end:1,fps:30,signal:c.signal,render:async()=>c.abort(Error("cancel")),add:async()=>added++}),/cancel/);
 assert.equal(added,0);
});
test("frame export does not require MediaRecorder and checks audio support separately",()=>{
 const env={VideoEncoder:class{},VideoFrame:class{}};
 assert.equal(f.supported(env),true);assert.equal(f.supported(env,true),false);
 assert.equal(f.supported({...env,AudioEncoder:class{},OfflineAudioContext:class{}},true),true);
});
test("editor offers fixed frame mode and seeks video instead of playing it",()=>{
 const html=require("node:fs").readFileSync(require("node:path").join(__dirname,"../index.html"),"utf8");
 assert.match(html,/option value="frames"/);assert.match(html,/if\(offline\)await TokieMobileExport\.seekVideos/);assert.match(html,/TokieFrameExport\.encode/);
});
