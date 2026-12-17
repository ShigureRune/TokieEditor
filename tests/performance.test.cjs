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
 for(const part of ['if(offlinePreview)return','if(!document.hidden){if(projectMode&&!playing)show();return;}','finish(false)','if(!checkbox.checked)return','if(playing)stopClock()','video.pause()','timer=setTimeout(()=>finish(true),5000)','d.addEventListener("close",()=>finish(false))'])assert.ok(src.includes(part),part);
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

test("unused preview video unloads once and can reload from the same source",()=>{
 const src=html.slice(html.indexOf("function unloadPreviewVideo("),html.indexOf("function resetExtraMedia("));
 const {unloadPreviewVideo,disposePreviewCanvas}=new Function("pendingVideoPlays",src+";return {unloadPreviewVideo,disposePreviewCanvas};")(new WeakMap());
 let source="blob:source",loads=0,pauses=0;
 const el={pause(){pauses++;},hasAttribute(){return source!==null;},removeAttribute(){source=null;},load(){loads++;}};
 unloadPreviewVideo(el);unloadPreviewVideo(el);assert.equal(loads,1);assert.equal(pauses,2);assert.equal(source,null);
 const canvas={width:1280,height:720,remove(){this.removed=true;}};
 disposePreviewCanvas(canvas);disposePreviewCanvas(null);assert.equal(canvas.width,0);assert.equal(canvas.height,0);assert.ok(canvas.removed);
 assert.ok(html.includes('pvideo.getAttribute("src")!==asset.url'));
 assert.ok(html.includes('pimage.getAttribute("src")!==asset.url'));
});
test("wave windows reuse entries and evict the least recently used",()=>{
 const src=html.slice(html.indexOf("function cachedWaveWindow("),html.indexOf("function decorateAudioWave("));
 let calls=0;const waves=new WeakMap();
 const f=new Function("waveWindows","TokieAudio",src+";return cachedWaveWindow;")(waves,{windowPeaks(d,o,l,n){calls++;return [o,l,n];}});
 const data={};const first=f(data,0,3);assert.equal(f(data,0,3),first);assert.equal(calls,1);
 for(let i=1;i<32;i++)f(data,i,3);f(data,0,3);f(data,32,3);
 assert.equal(waves.get(data).size,32);assert.equal(f(data,0,3),first);assert.equal(waves.get(data).has(JSON.stringify([1,3])),false);
 assert.ok(f({},0,3)!==first);
});
test("manual cache cleanup preserves project sources and history",()=>{
 const src=html.slice(html.indexOf('by("wsPerfClearCache").onclick'),html.indexOf("measure.onclick=()=>"));
 for(const key of ["audioWaves=new WeakMap()","waveWindows=new WeakMap()","formulaCache.clear()","fontProbeCache.clear()","audioWaveBusy","perfMeasure"])assert.ok(src.includes(key),key);
 for(const key of ["assets.clear","revokeObjectURL","codeHistory=","clips.splice","nativeInstall","indexedDB"])assert.ok(!src.includes(key),key);
 assert.ok(html.includes("fontProbeCache.size>256"));
});

test("timeline zoom geometry preserves existing clip nodes and labels",()=>{
 const src=html.slice(html.indexOf("function sizeTimelineClip("),html.indexOf("// Zoom only changes geometry"));
 const small={textContent:"",remove(){this.removed=true;label.small=null;}},label={small:null,querySelector(){return this.small;},append(n){this.small=n;}};
 const el={style:{},querySelector(){return label;}},clip={start:2,length:4};
 let px=20,creates=0;
 const api=new Function("document","fmt","px",src+";return {sizeTimelineClip,setZoom(v){px=v;}};")({createElement(){creates++;return small;}},()=>"00:00:04.00",px);
 api.sizeTimelineClip(el,clip);assert.equal(el.style.left,"40px");assert.equal(el.style.width,"80px");assert.equal(creates,0);
 api.setZoom(60);api.sizeTimelineClip(el,clip);assert.equal(el.style.left,"120px");assert.equal(el.style.width,"240px");assert.equal(creates,1);assert.equal(label.small,small);
 api.sizeTimelineClip(el,clip);assert.equal(creates,1);
 api.setZoom(20);api.sizeTimelineClip(el,clip);assert.equal(label.small,null);
 assert.equal(clip.start,2);assert.equal(clip.length,4);
});
test("zoom uses existing nodes with safe fallback and retains structural rendering",()=>{
 const src=html.slice(html.indexOf("function zoomTimeline("),html.indexOf("function render(){",html.indexOf("function zoomTimeline(")));
 const entries=[{el:{},clip:{}},{el:{},clip:{}}];let resized=[],renders=0,rulers=0,heads=0,portalUpdates=0;
 const factory=new Function("timelineRuler","dragging","scrub","timelineEntries","render","updateTimelineRuler","timelineGeometry","sizeTimelineClip","updateHead","resizeCameraLanes","scheduleWorldPortalProjection",src+";return zoomTimeline;");
 const zoom=(connected,dragging,scrub)=>factory({isConnected:connected},dragging,scrub,entries,()=>renders++,()=>rulers++,()=>({}),(...x)=>resized.push(x),()=>heads++,()=>{},()=>portalUpdates++);
 zoom(true,false,false)();assert.equal(resized.length,2);assert.equal(resized[0][0],entries[0].el);assert.equal(renders,0);assert.equal(rulers,1);assert.equal(heads,1);assert.equal(portalUpdates,1);
 zoom(false,false,false)();zoom(true,true,false)();zoom(true,false,true)();assert.equal(renders,3);assert.equal(resized.length,2);assert.equal(portalUpdates,1);
 assert.ok(html.includes("stage.replaceChildren();lanes.length=0;timelineEntries=[]"));
 assert.ok(html.includes("timelineEntries.push({el:drawGroupProxy(c),clip:c})"));
 assert.ok(html.includes("px=next;zoomTimeline();scroller.scrollLeft=left"));
 assert.ok(html.includes('px=next;by("tlZoom").value=String(px);zoomTimeline()'));
 assert.ok(html.includes("px=z;zoomTimeline()"));
});
test("all playheads share a single position and playback reuses duration",()=>{
 assert.ok(html.includes("left:var(--tl-head-x,0px)"));
 assert.ok(html.includes('stage.style.setProperty("--tl-head-x",position*px+"px")'));
 assert.ok(!html.includes("for(const h of heads)"));
 assert.ok(html.includes("updateHead(duration);show()"));
 assert.ok(html.includes("refreshTransport(duration);updateTools()"));
});

test("interactive video seeks are coalesced while an earlier seek is active",()=>{
 const src=html.slice(html.indexOf("function requestVideoSeek("),html.indexOf("function seekMedia("));
 const measure={videoSeeks:0,seekDeferred:0,videoPlays:0};
 const factory=new Function("bounded","offlinePreview","perfMeasure","playing","pendingVideoPlays",src+";return {requestVideoSeek,requestVideoPlay};");
 const {requestVideoSeek}=factory((v,a,b)=>Math.max(a,Math.min(b,v)),false,measure,true,new WeakMap());
 const el={readyState:1,duration:10,currentTime:1,seeking:false};
 assert.equal(requestVideoSeek(el,1.1,.22),false);assert.equal(requestVideoSeek(el,3,.22),true);
 el.seeking=true;assert.equal(requestVideoSeek(el,8,.22),false);assert.equal(el.currentTime,3);
 el.seeking=false;assert.equal(requestVideoSeek(el,12,.22),true);assert.equal(el.currentTime,10);
 assert.equal(measure.videoSeeks,2);assert.equal(measure.seekDeferred,1);
 el.readyState=0;assert.equal(requestVideoSeek(el,4,.035),false);
 el.readyState=1;el.seeking=true;
 const offline=factory((v,a,b)=>Math.max(a,Math.min(b,v)),true,null,false,new WeakMap());
 assert.equal(offline.requestVideoSeek(el,4,.035),true);assert.equal(el.currentTime,4);
});
test("pending playback promises are not issued twice and rejection releases the guard",async()=>{
 const src=html.slice(html.indexOf("function requestVideoSeek("),html.indexOf("function seekMedia("));
 const api=new Function("bounded","offlinePreview","perfMeasure","playing","pendingVideoPlays",src+";return requestVideoPlay;")(Math.min,false,null,true,new WeakMap());
 let reject,resolve,calls=0;const el={paused:true,readyState:2,play(){calls++;return new Promise((a,b)=>{resolve=a;reject=b;});}};
 api(el);api(el);assert.equal(calls,1);reject(Error("abort"));await Promise.resolve();
 api(el);assert.equal(calls,2);resolve();await Promise.resolve();el.paused=false;api(el);assert.equal(calls,2);
});
test("main and layered video use new synchronization without changing exact offline frame seek",async()=>{
 assert.ok(html.includes("else seekMedia(t,playing?.22:.035)"));
 assert.ok(html.includes("requestVideoSeek(el,t,playing?.22:.035)"));
 assert.ok(html.includes('extraMediaNodes.get(c.id)===node)show()'));
 assert.ok(html.includes("videoSeeks:0,seekDeferred:0,videoPlays:0"));
 // Execute the actual fixed-frame helper, rather than requiring its old
 // one-line spelling. The interactive .035s tolerance must not leak here.
 const start=html.indexOf(" async function confirmVideo("),end=html.indexOf(" async function init(doc,w,h)",start);
 assert.ok(start>=0&&end>start);
 const offline=html.slice(html.indexOf(" async function frameAt(at)"),html.indexOf('Object.defineProperty(globalThis,"TokieOfflineFrames"'));
 assert.ok(offline.includes("await confirmVideo(el,c.offset+at-c.start);"));
 const events=[];let time=1;
 const el={readyState:2,duration:3,seeking:false,error:null,pause(){},
  get currentTime(){return time;},set currentTime(value){time=value;this.seeking=true;events.push(["seek",value]);}};
 const confirm=new Function("wait","bounded",html.slice(start,end)+"\nreturn confirmVideo;")(async(node,event)=>{
  assert.equal(event,"seeked");events.push(event);await Promise.resolve();node.seeking=false;
 },(v,a,b)=>Math.max(a,Math.min(b,v)));
 await confirm(el,1.001);
 assert.equal(time,1.001);assert.deepEqual(events,["seeked",["seek",1.001]]);
 await confirm(el,1.001);assert.equal(events.length,2);
 await confirm(el,99);assert.equal(time,3-.000001);assert.equal(el.seeking,false);
});

test("paused hidden interactive preview is deferred, offline and active playback are not",()=>{
 const src=html.slice(html.indexOf("function show(){"),html.indexOf("function showFrame(){"));
 const run=(projectMode,offlinePreview,hidden,playing)=>{let draws=0;const show=new Function("projectMode","offlinePreview","document","playing","perfMeasure","showFrame",src+";return show;")(projectMode,offlinePreview,{hidden},playing,null,()=>draws++);show();return draws;};
 assert.equal(run(true,false,true,false),0);assert.equal(run(true,false,false,false),1);
 assert.equal(run(true,false,true,true),1);assert.equal(run(true,true,true,false),1);
 assert.equal(run(false,true,false,true),0);
});
test("manual pause refreshes the exact current position and visible return repaints",()=>{
 const src=html.slice(html.indexOf("function toggle(){if(playing)"),html.indexOf("let clipClipboard=null;"));
 let stopped=0,draws=0;
 const toggle=new Function("playing","stopClock","show",src+";return toggle;")(true,()=>stopped++,()=>draws++);
 toggle();assert.equal(stopped,1);assert.equal(draws,1);
 assert.ok(html.includes("if(!document.hidden){if(projectMode&&!playing)show();return;}"));
 assert.ok(html.includes("stopClock();position=at;show();"));
});
