/* Temporary, preview-only proxies. No project files or source URLs are modified. */
"use strict";
const TokieProxy=(()=>{
 const MAX_SECONDS=180, MAX_FILE=64*1024*1024, MAX_CACHE=96*1024*1024;
 function dimensions(w,h){
  if(!Number.isFinite(w)||!Number.isFinite(h)||w<2||h<2)return null;
  const scale=Math.min(1280/Math.max(w,h),720/Math.min(w,h),1);
  if(scale>=1)return null;
  return {width:Math.max(2,Math.floor(w*scale/2)*2),height:Math.max(2,Math.floor(h*scale/2)*2)};
 }
 function abortError(){return new DOMException("proxy cancelled","AbortError");}
 function wait(el,event,signal,start,timeout=15000){
  return new Promise((resolve,reject)=>{
   let timer;
   const finish=err=>{clearTimeout(timer);el.removeEventListener(event,ok);el.removeEventListener("error",bad);signal.removeEventListener("abort",cancel);err?reject(err):resolve();};
   const ok=()=>finish(),bad=()=>finish(Error("proxy media error")),cancel=()=>finish(abortError());
   if(signal.aborted){reject(abortError());return;}
   el.addEventListener(event,ok,{once:true});el.addEventListener("error",bad,{once:true});signal.addEventListener("abort",cancel,{once:true});
   timer=setTimeout(()=>finish(Error("proxy media timeout")),timeout);
   try{start?.();}catch(e){finish(e);}
  });
 }
 function dispose(el){el.pause();el.removeAttribute("src");el.load();}
 async function generate(asset,signal){
  if(typeof MediaRecorder!=="function"||typeof HTMLCanvasElement==="undefined"||!HTMLCanvasElement.prototype.captureStream)return null;
  const source=document.createElement("video"),canvas=document.createElement("canvas");
  source.muted=true;source.playsInline=true;source.preload="auto";
  let stream,recorder,raf=0,frameId=null,url=null;
  try{
   await wait(source,"loadedmetadata",signal,()=>{source.src=asset.url;source.load();});
   const size=dimensions(source.videoWidth,source.videoHeight),duration=source.duration;
   if(!size||!Number.isFinite(duration)||duration<1||duration>MAX_SECONDS)return null;
   if(source.readyState<2)await wait(source,"loadeddata",signal);
   canvas.width=size.width;canvas.height=size.height;
   const ctx=canvas.getContext("2d",{alpha:false});if(!ctx)return null;
   const draw=()=>ctx.drawImage(source,0,0,size.width,size.height);
   draw();stream=canvas.captureStream(60);
   const types=["video/mp4;codecs=avc1.42001f","video/mp4","video/webm;codecs=vp8","video/webm"];
   const mimeType=types.find(t=>MediaRecorder.isTypeSupported(t));if(!mimeType)return null;
   recorder=new MediaRecorder(stream,{mimeType,videoBitsPerSecond:2500000});
   const chunks=[];let bytes=0;
   const result=await new Promise((resolve,reject)=>{
    let settled=false,timer,started=0,playingAt=0,frames=0,lastMediaTime=0;
    const finish=(err,blob)=>{if(settled)return;settled=true;clearTimeout(timer);signal.removeEventListener("abort",cancel);source.removeEventListener("ended",ended);source.removeEventListener("error",bad);source.removeEventListener("waiting",stall);recorder.ondataavailable=null;recorder.onerror=null;recorder.onstop=null;err?reject(err):resolve(blob);};
    const cancel=()=>finish(abortError()),bad=()=>finish(Error("proxy encoding failed"));
    const stall=()=>{if(playingAt&&source.currentTime<duration-.1)finish(Error("proxy source stalled"));};
    const ended=()=>{if(recorder.state!=="inactive")recorder.stop();};
    function paint(){
     if(settled||signal.aborted)return;
     try{
      if(source.readyState>=2){draw();if(source.currentTime!==lastMediaTime){frames++;lastMediaTime=source.currentTime;}}
      if(!source.ended){if(typeof source.requestVideoFrameCallback==="function")frameId=source.requestVideoFrameCallback(paint);else raf=requestAnimationFrame(paint);}
     }catch(e){finish(e);}
    }
    if(signal.aborted){cancel();return;}
    signal.addEventListener("abort",cancel,{once:true});source.addEventListener("ended",ended,{once:true});source.addEventListener("error",bad,{once:true});source.addEventListener("waiting",stall);
    recorder.onerror=bad;
    recorder.ondataavailable=e=>{if(!e.data.size)return;bytes+=e.data.size;if(bytes>MAX_FILE){finish(Error("proxy size limit"));return;}chunks.push(e.data);};
    recorder.onstop=()=>{if(!source.ended||!frames||!playingAt||Math.abs((performance.now()-started)/1000-duration)>.75){finish(Error("proxy timing mismatch"));return;}finish(null,new Blob(chunks,{type:recorder.mimeType||mimeType}));};
    timer=setTimeout(()=>finish(Error("proxy encoding timeout")),(duration+15)*1000);
    try{
     recorder.start(1000);started=performance.now();
     const play=source.play();
     Promise.resolve(play).then(()=>{if(settled)return;playingAt=performance.now();if(playingAt-started>200||source.currentTime>.2){finish(Error("proxy start delayed"));return;}paint();},finish);
    }catch(e){finish(e);}
   });
   if(signal.aborted)throw abortError();
   if(!result.size)return null;
   url=URL.createObjectURL(result);
   const check=document.createElement("video");check.muted=true;check.playsInline=true;check.preload="auto";
   try{
    await wait(check,"loadedmetadata",signal,()=>{check.src=url;check.load();});
    // Some WebM recordings initially expose an unknown duration; seek to discover the end.
    if(!Number.isFinite(check.duration))await wait(check,"seeked",signal,()=>{check.currentTime=1e9;},5000);
    if(!Number.isFinite(check.duration)||Math.abs(check.duration-duration)>.15||check.videoWidth!==size.width||check.videoHeight!==size.height)throw Error("proxy validation failed");
    if(check.readyState<2)await wait(check,"loadeddata",signal);
    const target=duration/2;
    if(Math.abs(check.currentTime-target)>.05)await wait(check,"seeked",signal,()=>{check.currentTime=target;},5000);
    if(Math.abs(check.currentTime-target)>.15)throw Error("proxy cannot seek");
   }finally{dispose(check);}
   const output={url,bytes:result.size};url=null;return output;
  }finally{
   cancelAnimationFrame(raf);if(frameId!==null)source.cancelVideoFrameCallback?.(frameId);
   if(recorder&&recorder.state!=="inactive")try{recorder.stop();}catch{}
   stream?.getTracks().forEach(t=>t.stop());dispose(source);canvas.width=canvas.height=0;
   if(url)URL.revokeObjectURL(url);
  }
 }
 function manager({build=generate,delay=800,revoke=u=>URL.revokeObjectURL(u)}={}){
  const entries=new Map();let timer=null,job=null,enabled=true,bytes=0,wanted=[];
  const key=a=>a?.kind==="video"&&a.file&&a.url||null;
  const cancel=()=>{if(timer!==null){clearTimeout(timer);timer=null;}if(job)job.controller.abort();};
  function entry(a){const k=key(a);return k?entries.get(k):null;}
  function url(a,offline=false){return !offline&&enabled&&entry(a)?.state==="ready"?entry(a).url:a?.url;}
  function state(a){return enabled?(entry(a)?.state||"original"):"disabled";}
  function fail(a){
   const k=key(a),e=entries.get(k);if(!k||e?.state!=="ready")return;
   bytes-=e.bytes;revoke(e.url);entries.set(k,{state:"failed"});
  }
  function clear(){cancel();wanted=[];for(const e of entries.values())if(e.state==="ready")revoke(e.url);entries.clear();bytes=0;}
  function setEnabled(value){enabled=!!value;if(!enabled)cancel();}
  function observe(list,canRun,onChange){
   wanted=list.filter(a=>key(a));
   if(!enabled||!canRun()){cancel();return;}
   if(job){if(!wanted.some(a=>key(a)===job.key))job.controller.abort();return;}
   if(timer!==null)return;
   if(!wanted.some(a=>!entry(a)))return;
   timer=setTimeout(async()=>{
    timer=null;if(!enabled||!canRun()||job)return;
    const a=wanted.find(a=>!entry(a));if(!a)return;
    const k=key(a),controller=new AbortController();job={key:k,controller};entries.set(k,{state:"building"});onChange();
    let output;
    try{
     output=await build(a,controller.signal);
     if(controller.signal.aborted||!enabled){if(output)revoke(output.url);if(entries.get(k)?.state==="building")entries.delete(k);}
     else if(output&&bytes+output.bytes<=MAX_CACHE){entries.set(k,{state:"ready",...output});bytes+=output.bytes;}
     else{if(output)revoke(output.url);entries.set(k,{state:output?"failed":"skipped"});}
    }catch(e){if(controller.signal.aborted){if(entries.get(k)?.state==="building")entries.delete(k);}else entries.set(k,{state:"failed"});}
    finally{job=null;onChange();}
   },delay);
  }
  return Object.freeze({url,state,fail,clear,setEnabled,observe,cancel,enabled:()=>enabled,bytes:()=>bytes});
 }
 return Object.freeze({dimensions,manager});
})();
if(typeof module!=="undefined"&&module.exports)module.exports=TokieProxy;
