/* Local canvas export for browsers without Region Capture. No uploads or screen sharing.
   Composites 2D media/text/audio with actual V6 subtitle render surfaces; other unsupported projects are rejected by the caller. */
const TokieMobileExport=(()=>{
"use strict";
const MAX_SECONDS=120,MAX_EDGE=1280,MAX_FPS=30,MAX_MEDIA=24;
function supported(env=globalThis){return !!(env.HTMLCanvasElement?.prototype?.captureStream&&env.MediaRecorder?.isTypeSupported);}
function size(w,h){if(![w,h].every(v=>Number.isFinite(v)&&v>0))throw Error("出力サイズ不正");const s=Math.min(1,MAX_EDGE/Math.max(w,h));return [Math.max(2,Math.floor(w*s/2)*2),Math.max(2,Math.floor(h*s/2)*2)];}
// TimelineRenderer canvases already contain camera-space geometry. Copy
// each visible render pass exactly once, preserving its stacking and alpha.
function solidRows(host){
 return Array.from(host.children).filter(el=>el.tagName==="CANVAS"&&!el.hidden&&el.width>1&&el.height>1).map(el=>({surface:el,order:Number(el.style.zIndex),opacity:Number(el.style.opacity||1)*100,scale:100}));
}
function paint(ctx,w,h,rows){
 ctx.setTransform(1,0,0,1,0,0);ctx.fillStyle="#000";ctx.fillRect(0,0,ctx.canvas.width,ctx.canvas.height);
 for(const row of rows){
  if(row.opacity<=0||row.scale<=0)continue;
  ctx.save();try{
   if(row.surface){ctx.globalAlpha=Math.min(1,row.opacity/100);ctx.drawImage(row.surface,0,0,ctx.canvas.width,ctx.canvas.height);continue;}
   ctx.scale(ctx.canvas.width/w,ctx.canvas.height/h);ctx.translate(w/2+row.x,h/2+row.y);ctx.rotate(row.rotation*Math.PI/180);ctx.scale(row.scale/100,row.scale/100);ctx.globalAlpha=Math.min(1,row.opacity/100);
   if(row.source){
    const sw=row.source.videoWidth||row.source.naturalWidth,sh=row.source.videoHeight||row.source.naturalHeight;if(!sw||!sh)throw Error("素材の描画準備ができていません。");
    const fit=Math.min(w/sw,h/sh);ctx.drawImage(row.source,-sw*fit/2,-sh*fit/2,sw*fit,sh*fit);
   }else if(row.text!==undefined){
    const p=row.style,fs=p.fontSize,lh=fs*p.lineHeight/100;
    ctx.font=(p.italic?"italic ":"normal ")+(p.bold?"700 ":"400 ")+fs+"px "+p.fontFamily;ctx.textBaseline="middle";
    const lines=String(row.text).split("\n"),width=Math.max(0,...lines.map(l=>ctx.measureText(l).width)),height=lines.length*lh;
    const [ax,ay]=p.anchor,align=p.align==="left"?0:p.align==="right"?1:.5;
    ctx.textAlign=align===0?"left":align===1?"right":"center";ctx.fillStyle=p.color;ctx.strokeStyle=p.strokeColor;ctx.lineJoin="round";ctx.lineWidth=p.strokeWidth*2;
    const x=-width*ax/100+width*align;
    lines.forEach((line,i)=>{const y=-height*ay/100+(i+.5)*lh;if(p.strokeWidth>0)ctx.strokeText(line,x,y);ctx.fillText(line,x,y);});
   }
  }finally{ctx.restore();}
 }
}
function waitMedia(el,event,signal,ready){
 if(ready())return Promise.resolve();
 return new Promise((resolve,reject)=>{let timer;const done=e=>{clearTimeout(timer);el.removeEventListener(event,ok);el.removeEventListener("error",bad);signal?.removeEventListener("abort",abort);e?reject(e):resolve();},ok=()=>done(),bad=()=>done(Error("素材を読み込めません。")),abort=()=>done(Error("中断しました。"));timer=setTimeout(()=>done(Error("素材の準備がタイムアウトしました。")),15000);el.addEventListener(event,ok,{once:true});el.addEventListener("error",bad,{once:true});signal?.addEventListener("abort",abort,{once:true});if(signal?.aborted)abort();else if(ready())ok();});
}
async function prepare(items,start,signal,document,audioContext,destination){
 const entries=new Map();
 try{
  if(items.length>MAX_MEDIA)throw Error("スマホ書き出しはメディア素材24個までです。");
  for(const item of items){
   const image=item.kind==="image",el=document.createElement(image?"img":item.kind==="video"?"video":"audio"),entry={el,item,playing:false,pending:null};entries.set(item.id,entry);
   if(!image){
    el.preload="auto";el.playsInline=true;el.muted=!audioContext;
    if(audioContext){const source=audioContext.createMediaElementSource(el),gain=audioContext.createGain(),pan=audioContext.createStereoPanner?.();entry.source=source;entry.gain=gain;entry.pan=pan;gain.gain.value=0;source.connect(gain);if(pan){gain.connect(pan);pan.connect(destination);}else gain.connect(destination);}
   }
   el.src=item.url;
   if(image)await waitMedia(el,"load",signal,()=>el.complete&&el.naturalWidth>0);
   else{
    await waitMedia(el,"loadedmetadata",signal,()=>el.readyState>=1);
    const t=Math.max(0,Math.min(el.duration-.001,item.offset+Math.max(0,start-item.start)));if(!Number.isFinite(t))throw Error("素材の時間が不正です。");
    if(Math.abs(el.currentTime-t)>.01){el.currentTime=t;await waitMedia(el,"seeked",signal,()=>!el.seeking);}
    await waitMedia(el,"loadeddata",signal,()=>el.readyState>=2);
   }
  }
  return entries;
 }catch(e){dispose(entries);throw e;}
}
function dispose(entries){for(const {el,source,gain,pan} of entries?.values()||[]){if(el.tagName!=="IMG"){el.pause();for(const node of [source,gain,pan])try{node?.disconnect();}catch{}el.removeAttribute("src");el.load();}else el.removeAttribute("src");}}
function sync(entries,at,levels,onError){
 for(const [id,e] of entries){if(e.item.kind==="image")continue;const active=levels.has(id);
  if(!active){if(e.gain)e.gain.gain.value=0;if(e.playing)e.el.pause();e.playing=false;continue;}
  const {level,pan}=levels.get(id);if(e.gain)e.gain.gain.value=level;if(e.pan)e.pan.pan.value=pan;
  const time=e.item.offset+at-e.item.start;if(!e.el.seeking&&Math.abs(e.el.currentTime-time)>.25)e.el.currentTime=Math.max(0,Math.min(e.el.duration-.001,time));
  if(!e.playing){e.playing=true;try{e.pending=Promise.resolve(e.el.play()).catch(error=>onError(Error("素材再生失敗: "+(error.message||error))));}catch(error){onError(error);}}
 }
}
return Object.freeze({supported,size,solidRows,paint,prepare,dispose,sync,MAX_SECONDS,MAX_EDGE,MAX_FPS,MAX_MEDIA});
})();
if(typeof module!=="undefined"&&module.exports)module.exports=TokieMobileExport;
