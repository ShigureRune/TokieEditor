const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path"),audio=require("../engine/audio-engine.js");
const html=fs.readFileSync(path.join(__dirname,"../index.html"),"utf8"),updates=fs.readFileSync(path.join(__dirname,"../engine/update-check.js"),"utf8");
test("preview audio suspends only after resume, then resumes without recreating graph",async()=>{
 let ctx,created=0;class Audio{constructor(){ctx=this;this.state="suspended";this.calls=[];created++;}createStereoPanner(){}createMediaElementSource(){}async resume(){this.calls.push("resume");this.state="running";}async suspend(){this.calls.push("suspend");this.state="suspended";}}
 const r=audio.router(Audio);assert.equal(await r.suspend(),false);assert.equal(created,0);
 assert.equal(await r.resume(),true);assert.equal(await r.suspend(),true);assert.equal(await r.suspend(),false);assert.equal(await r.resume(),true);
 assert.equal(created,1);assert.deepEqual(ctx.calls,["resume","suspend","resume"]);
});
test("rapid pause/resume reflects latest intent",async()=>{
 let finishResume,finishSuspend;class Audio{constructor(){this.state="suspended";}createStereoPanner(){}createMediaElementSource(){}resume(){return new Promise(r=>{finishResume=()=>{this.state="running";r();};});}suspend(){return new Promise(r=>{finishSuspend=()=>{this.state="suspended";r();};});}}
 const r=audio.router(Audio),first=r.resume(),stop=r.suspend();finishResume();assert.equal(await first,false);finishSuspend();assert.equal(await stop,true);const again=r.resume();finishResume();assert.equal(await again,true);
 const unsupported=audio.router(null);assert.equal(await unsupported.resume(),false);assert.equal(await unsupported.suspend(),false);
});
test("hidden preview stops playback and measurement, not analysis or offline renderer",()=>{
 const src=html.slice(html.indexOf("function setupPerformance(){"),html.indexOf("function setupOfflineFrames(){"));
 for(const part of ['if(offlinePreview)return','if(!document.hidden)return','finish(false)','if(!checkbox.checked)return','if(playing)stopClock()','video.pause()','timer=setTimeout(()=>finish(true),5000)','d.addEventListener("close",()=>finish(false))'])assert.ok(src.includes(part),part);
 assert.ok(!src.includes('pauseCancel'));assert.ok(!src.includes('renderCancel'));assert.ok(html.includes('void audioRouter.suspend()'));assert.ok(html.includes('if(!m){showFrame();return;}'));
});
test("network polling stops when hidden and manager avoids overlapping requests",()=>{
 assert.ok(updates.includes('if(!document.hidden)timer=setTimeout'));
 assert.ok(updates.includes('()=>{schedule();resume();}'));
 assert.ok(html.includes('if(localBridge&&d.open&&!document.hidden)'));
 assert.ok(html.includes('if(!localBridge||managerPolling)return'));
 assert.ok(html.includes('finally{managerPolling=false;}'));
});

test("preview frame pacing skips excess calls without slowing the playback clock",()=>{
 const src=html.slice(html.indexOf("function previewFrameAt("),html.indexOf("function tick(now)"));
 const pace=new Function(src+";return previewFrameAt;")();
 assert.equal(pace(16,0,0),16);assert.equal(pace(16,0,30),null);
 for(const rate of [15,30]){let last=0,count=0;for(let i=1;i<=120;i++){const now=i*1000/120,next=pace(now,last,rate);if(next!==null){last=next;count++;}}assert.ok(count>=rate-1&&count<=rate+1);}
 assert.ok(html.includes("position+=Math.max(0,(now-last)/1000);last=now;"));
 assert.ok(html.includes("if(ended||next!==null)"));
 assert.ok(html.includes("if(wasPlaying)updateHead()"));
 assert.ok(html.includes('id="wsPerfRate"'));assert.ok(html.includes('id="wsPerfPlayback"'));
 assert.ok(html.includes("stopClock();position=at;show();"));
});
