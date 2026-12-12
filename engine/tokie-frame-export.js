/* Experimental deterministic, browser-only frame encoder. Independent of the preview. */
const TokieFrameExport=(()=>{
"use strict";
const MAX_BYTES=512*1024*1024,MAX_SECONDS=600;
const library=()=>import("https://cdn.jsdelivr.net/npm/mediabunny@1.65.2/+esm");
const supported=(env=globalThis)=>!!(env.isSecureContext&&env.VideoEncoder&&env.VideoFrame);
function timeline(start,end,fps){
 if(![start,end,fps].every(Number.isFinite)||start<0||end<=start||fps<1||fps>120||end-start>MAX_SECONDS)throw Error("出力範囲またはFPSが不正です（最大10分）。");
 const count=Math.ceil((end-start)*fps-1e-8);
 if(count<1||count>36000)throw Error("フレーム数は1〜36,000です。区間を分割してください。");
 return {count,timeAt:i=>start+i/fps,timestampAt:i=>i/fps,duration:count/fps};
}
function checkSize(w,h){if(!Number.isInteger(w)||!Number.isInteger(h)||w<2||h<2||w%2||h%2||w>4096||h>4096||w*h>4096*2160)throw Error("出力サイズは偶数、最大4096px・8,847,360画素です。");}
function fade(c,t){const elapsed=t-c.start;return Math.max(0,Math.min(1,c.fadeIn?elapsed/c.fadeIn:1,c.fadeOut?(c.length-elapsed)/c.fadeOut:1));}
function contain(w,h,sw,sh){if(!(sw>0&&sh>0))throw Error("素材寸法を取得できません。");const s=Math.min(w/sw,h/sh);return {x:-sw*s/2,y:-sh*s/2,w:sw*s,h:sh*s};}
function activeAt(clips,t){return clips.filter(c=>t>=c.start&&t<c.start+c.length&&c.props.visible!==false).sort((a,b)=>a.layer-b.layer||a.id-b.id);}
function checkProject(clips,{audio=false}={}){
 for(const c of clips){
  if(c.props.visible===false)continue;
  if(c.kind==="audio"){if(audio&&!c.props.muted&&Object.keys(c.workspaceEffects||{}).some(k=>!["audioEQ","audioCompressor"].includes(k)))throw Error("未対応の音声効果があります。");continue;}
  if(!["image","video","text","particle"].includes(c.kind)||c.portrait||(c.material&&!(c.kind==="text"&&c.material.text3D))||c.groupPath?.length||Object.keys(c.workspaceEffects||{}).some(k=>!["audioEQ","audioCompressor"].includes(k))||(!(c.kind==="text"&&c.material?.text3D)&&c.kind!=="particle"&&["z","rotationX","rotationY"].some(k=>c.props[k]||c.workspaceAnimation?.[k]||c.ymAnim?.[k])))throw Error("新方式未対応の素材・効果: "+(c.text||c.id)+"。旧方式を選択してください。");
  if(c.kind==="particle"&&(!c.particle||c.particle.type==="dissolveBurn"&&c.particle.applyBelow===1||c.workspaceAnimation?.["particle.applyBelow"]||c.particle.type!=="minecraftBillboard"&&["z","rotationX","rotationY"].some(k=>c.props[k]||c.workspaceAnimation?.[k])))throw Error("下位レイヤー合成・立体変形付きの粒子は未対応です。");
  if(c.kind==="text"&&(c.props.wrap||c.props.underline||c.props.strike||c.props.letterSpacing||c.props.basePoint!=="CenterCenter"||c.props.align!=="center"||String(c.text).includes("\n")||String(c.text).includes("\r")||String(c.text).includes("\t")))throw Error("新方式は中央揃え・単行字幕のみ対応しています。旧方式を選択してください。");

 }
}
function waitMedia(el,event,signal,action){
 return new Promise((resolve,reject)=>{
  let timer;const finish=err=>{clearTimeout(timer);el.removeEventListener(event,ok);el.removeEventListener("error",bad);signal?.removeEventListener("abort",abort);err?reject(err):resolve();};
  const ok=()=>finish(),bad=()=>finish(Error("素材デコードに失敗しました。")),abort=()=>finish(signal.reason||Error("中断しました。"));
  el.addEventListener(event,ok,{once:true});el.addEventListener("error",bad,{once:true});signal?.addEventListener("abort",abort,{once:true});timer=setTimeout(()=>finish(Error("素材デコードがタイムアウトしました。")),30000);
  if(signal?.aborted){abort();return;}try{action?.();}catch(e){finish(e);}
 });
}
async function createRenderer({clips,width,height,signal,sample,font,special=null,document:doc=globalThis.document}){
 const media=new Map(),dispose=()=>{for(const el of media.values()){if(el.tagName==="VIDEO"){el.pause();el.removeAttribute("src");el.load();}else el.removeAttribute("src");}media.clear();};
 try{
  for(const c of clips){
   signal.throwIfAborted();if(c.props.visible===false||!["image","video"].includes(c.kind))continue;
   if(!c.url)throw Error("素材を再リンクしてください: "+c.text);
   if(c.kind==="image"){const el=doc.createElement("img");media.set(c.id,el);await waitMedia(el,"load",signal,()=>{el.src=c.url;});await el.decode();}
   else{const el=doc.createElement("video");media.set(c.id,el);el.muted=true;el.playsInline=true;el.preload="auto";await waitMedia(el,"loadeddata",signal,()=>{el.src=c.url;el.load();});}
  }
  await doc.fonts?.ready;
  async function draw(ctx,t){
   const active=activeAt(clips,t);
   if(special){special.begin(active,t);if(active.some(c=>c.material?.text3D)&&!active.some(c=>c.kind==="particle"))active.sort((a,b)=>Math.max(-4000,Math.min(1000,sample(a,"z",t)||0))-Math.max(-4000,Math.min(1000,sample(b,"z",t)||0))||a.layer-b.layer||a.id-b.id);}
   await Promise.all(active.filter(c=>c.kind==="video").map(async c=>{
    const el=media.get(c.id),at=Math.max(0,Math.min(c.offset+t-c.start,Math.max(0,el.duration-.000001)));
    if(!Number.isFinite(at))throw Error("動画素材の長さが不正です。");
    if(el.seeking||Math.abs(el.currentTime-at)>1e-6)await waitMedia(el,"seeked",signal,()=>{el.currentTime=at;});
    if(el.readyState<2)await waitMedia(el,"loadeddata",signal);
   }));
   signal.throwIfAborted();
   ctx.save();ctx.setTransform(1,0,0,1,0,0);ctx.globalAlpha=1;ctx.fillStyle="#000";ctx.fillRect(0,0,width,height);ctx.restore();
   for(const c of active){
    if(c.kind==="audio")continue;
    if(c.kind==="particle"||c.material?.text3D){if(!special)throw Error("特殊描画エンジン未接続");await special.draw(ctx,c,t);continue;}
    const value=k=>sample(c,k,t),p=c.props;
    ctx.save();
    try{
     ctx.translate(width/2+value("x"),height/2+value("y"));ctx.rotate(value("rotation")*Math.PI/180);ctx.scale(value("scale")/100,value("scale")/100);ctx.globalAlpha=Math.max(0,Math.min(1,value("opacity")/100*fade(c,t)));
     if(c.kind==="text"){
      const size=value("fontSize");ctx.font=(p.italic?"italic ":"")+(p.bold?"700 ":"400 ")+size+"px "+font(c);ctx.textAlign="center";ctx.textBaseline="middle";ctx.lineJoin="round";ctx.fillStyle=p.color;ctx.strokeStyle=p.strokeColor;ctx.lineWidth=p.strokeWidth*2;
      if(p.strokeWidth>0)ctx.strokeText(String(c.text),0,0);ctx.fillText(String(c.text),0,0);
     }else{
      const el=media.get(c.id),rect=contain(width,height,el.videoWidth||el.naturalWidth,el.videoHeight||el.naturalHeight);ctx.drawImage(el,rect.x,rect.y,rect.w,rect.h);
     }
    }finally{ctx.restore();}
   }
  }
  return {draw,dispose};
 }catch(e){dispose();throw e;}
}
// Use the existing Three.js caption and EnvironmentParticles engines, not a flat substitute.
function createSpecialRenderer({width,height,signal,sample,font,captionRow,particleAt,document:doc=globalThis.document,model=globalThis.TokieModelPreview,particles=globalThis.EnvironmentParticles,projectBillboard}){
 const nodes=new Map(),canvas=doc.createElement("canvas");canvas.width=width;canvas.height=height;
 let counts=new Map();
 function disposeNode(n){n.renderer.clear();n.host.replaceChildren();}
 function begin(active,t){
  const ids=new Set(active.filter(c=>c.material?.text3D).map(c=>c.id));
  if(ids.size>4)throw Error("同時3D字幕は最大4個です。");
  for(const [id,n] of nodes)if(!ids.has(id)){disposeNode(n);nodes.delete(id);}
  let budget=2400;counts=new Map();
  const rows=active.filter(c=>c.kind==="particle"&&c.particle.type!=="none").slice().reverse().slice(0,6);
  for(const c of rows){const p=particleAt(c,t),cost=particles.cost(p.type),count=Math.min(p.count,Math.floor(budget/cost));budget-=count*cost;counts.set(c.id,{p,count});}
 }
 async function draw(ctx,c,t){
  signal.throwIfAborted();
  if(c.kind==="particle"){
   const entry=counts.get(c.id);if(!entry)return;
   const {p,count}=entry;
   if(p.type==="dissolveBurn"&&p.applyBelow===1)throw Error("下位レイヤー合成粒子は未対応です。");
   const local=canvas.getContext("2d");if(!local)throw Error("粒子描画面を作成できません。");
   local.clearRect(0,0,width,height);
   const at=Math.max(0,t-c.start)+(c.offset||0),v=k=>sample(c,k,t);
   const billboard=p.type===particles.billboardType;
   if(billboard)particles.drawBillboards(local,p,at,width,height,count,projectBillboard,{x:v("x"),y:v("y"),z:v("z"),scale:v("scale")/100});
   else particles.draw(local,p,at,width,height,count);
   ctx.save();try{ctx.globalAlpha=Math.max(0,Math.min(1,v("opacity")/100*fade(c,t)));if(billboard)ctx.drawImage(canvas,0,0);else{ctx.translate(width/2+v("x"),height/2+v("y"));ctx.rotate(v("rotation")*Math.PI/180);ctx.scale(v("scale")/100,v("scale")/100);ctx.drawImage(canvas,-width/2,-height/2);}}finally{ctx.restore();}
   return;
  }
  if(!String(c.text).trim())return;
  let n=nodes.get(c.id);
  if(!n){const host=doc.createElement("div");n={host,error:null};n.renderer=model.timelineRenderer({host,onChange:()=>{},onError:(_id,e)=>{n.error=e;}});nodes.set(c.id,n);}
  const row=captionRow(c,t);
  if(!row)throw Error("3D字幕設定が不正です。");
  n.renderer.draw([row],width,height,{motion:false});await n.renderer.settle();signal.throwIfAborted();
  const rendered=n.renderer.draw([row],width,height,{motion:false});
  if(n.error||!rendered.has(c.id))throw Error("3D字幕を立体描画できません: "+(n.error?.message||c.text));
  const surfaces=[...n.host.querySelectorAll("canvas")].filter(el=>!el.hidden&&el.width>1&&el.height>1);
  if(!surfaces.length)throw Error("3D字幕描画面がありません。");
  for(const el of surfaces){ctx.save();try{ctx.globalAlpha=Math.max(0,Math.min(1,Number(el.style.opacity||1)));ctx.drawImage(el,0,0,width,height);}finally{ctx.restore();}}
 }
 function dispose(){for(const n of nodes.values())disposeNode(n);nodes.clear();canvas.width=canvas.height=0;}
 return {begin,draw,dispose};
}
// Composites the actual preview's canvas/media surfaces at a fixed project size.
// CSS-only effects that cannot be represented faithfully fail explicitly.
function affineFromPoints(p0,p1,p2,p3,w,h){
 if(!(w>0&&h>0)||[p0,p1,p2,p3].some(p=>!Number.isFinite(p.x)||!Number.isFinite(p.y)))throw Error("描画座標が不正です。");
 if(Math.hypot(p0.x+p3.x-p1.x-p2.x,p0.y+p3.y-p1.y-p2.y)>.05)throw Error("CSS遠近投影は新方式未対応です。旧方式を選択してください。");
 return [(p1.x-p0.x)/w,(p1.y-p0.y)/w,(p2.x-p0.x)/h,(p2.y-p0.y)/h,p0.x,p0.y];
}
function paintPreview(ctx,stage,width,height,env=globalThis){
 const style=el=>env.getComputedStyle(el);
 function isVisible(el){for(let n=el;n&&n!==stage;n=n.parentElement){const s=style(n);if(n.hidden||s.display==="none"||Number(s.opacity)===0)return false;}return style(el).visibility!=="hidden";}
 function transform(el,s,w,h){
  const origin=s.transformOrigin.split(" ").map(parseFloat),ox=origin[0]||0,oy=origin[1]||0,oz=origin[2]||0;
  const m=new env.DOMMatrix(s.transform==="none"?undefined:s.transform);
  function point(x,y){const p=m.transformPoint({x:x-ox,y:y-oy,z:-oz,w:1});if(Math.abs(p.w)<1e-9)throw Error("CSS投影が不正です。");return {x:p.x/p.w+ox,y:p.y/p.w+oy};}
  ctx.transform(...affineFromPoints(point(0,0),point(w,0),point(0,h),point(w,h),w,h));
 }
 function clip(el,s,w,h){
  if(s.clipPath==="none"||!s.clipPath)return;
  const v=s.clipPath;
  const unit=(x,n)=>x.endsWith("%")?parseFloat(x)*n/100:parseFloat(x);
  if(v.startsWith("polygon(")){
   const points=v.slice(8,-1).split(",").map(x=>x.trim().split(/\s+/));
   if(points.length<3||points.some(p=>p.length!==2||p.some(x=>!/^[-+.\d]+(?:%|px)?$/.test(x))))throw Error("未対応のクリップ形状です。");
   ctx.beginPath();points.forEach(([x,y],i)=>{const a=unit(x,w),b=unit(y,h);if(i)ctx.lineTo(a,b);else ctx.moveTo(a,b);});ctx.closePath();ctx.clip();
  }else if(v.startsWith("inset(")){
   const a=v.slice(6,-1).trim().split(/\s+/);if(a.length<1||a.length>4||a.some(x=>!/^[-+.\d]+(?:%|px)?$/.test(x)))throw Error("未対応のクリップ形状です。");
   const [t,r,b,l]=[a[0],a[1]||a[0],a[2]||a[0],a[3]||a[1]||a[0]];ctx.beginPath();ctx.rect(unit(l,w),unit(t,h),Math.max(0,w-unit(l,w)-unit(r,w)),Math.max(0,h-unit(t,h)-unit(b,h)));ctx.clip();
  }else throw Error("未対応のクリップ形状です。");
 }
 function effects(s){
  if(s.mixBlendMode&&s.mixBlendMode!=="normal"||s.backdropFilter&&s.backdropFilter!=="none"||s.webkitBoxReflect&&s.webkitBoxReflect!=="none"||s.maskImage&&s.maskImage!=="none")throw Error("CSS合成効果は新方式未対応です。旧方式を選択してください。");
  if(s.filter&&s.filter!=="none"){
   if(s.filter.includes("url(")||!("filter" in ctx))throw Error("CSS/SVG光源・フィルターは新方式未対応です。旧方式を選択してください。");
   ctx.filter=s.filter;if(ctx.filter==="none")throw Error("フィルターを再現できません。");
  }
 }
 function dims(el,s){return [parseFloat(s.width)||el.offsetWidth||0,parseFloat(s.height)||el.offsetHeight||0];}
 function local(el,s,w,h,root=false){
  if(!root){const x=s.left!=="auto"?parseFloat(s.left):el.offsetLeft,y=s.top!=="auto"?parseFloat(s.top):el.offsetTop;ctx.translate(Number.isFinite(x)?x:0,Number.isFinite(y)?y:0);}
  transform(el,s,w,h);clip(el,s,w,h);ctx.globalAlpha*=Number(s.opacity);effects(s);
 }
 const elements=[...stage.querySelectorAll("canvas,img,video,.tlcaptionItem")].filter(isVisible);
 // Scope wrappers participate as a single stacking context at their own z-index.
 const stacking=el=>{let e=el;for(let p=el.parentElement;p&&p!==stage;p=p.parentElement)if(p.classList.contains("effectScopePlane")||p.classList.contains("attachedBurnPlane"))e=p;return Number(style(e).zIndex)||0;};
 elements.sort((a,b)=>stacking(a)-stacking(b));
 ctx.save();
 try{
  ctx.setTransform(1,0,0,1,0,0);ctx.globalAlpha=1;ctx.fillStyle="#000";ctx.fillRect(0,0,width,height);
  ctx.beginPath();ctx.rect(0,0,width,height);ctx.clip();local(stage,style(stage),width,height,true);
  // The camera stage also clips its contents before applying the project transform.
  ctx.beginPath();ctx.rect(0,0,width,height);ctx.clip();
  for(const el of elements){
   const s=style(el),[w,h]=dims(el,s);if(!(w>0&&h>0))continue;
   ctx.save();
   try{
    const parents=[];for(let p=el.parentElement;p&&p!==stage;p=p.parentElement)parents.unshift(p);
    for(const p of parents){const ps=style(p);if(ps.display==="contents")continue;const [pw,ph]=dims(p,ps);if(!(pw>0&&ph>0))continue;local(p,ps,pw,ph);}
    local(el,s,w,h);
    if(el.tagName==="CANVAS"){if(el.width>0&&el.height>0)ctx.drawImage(el,0,0,w,h);continue;}
    if(el.tagName==="IMG"||el.tagName==="VIDEO"){
     const sw=el.videoWidth||el.naturalWidth,sh=el.videoHeight||el.naturalHeight;
     if(!(sw&&sh))throw Error("素材描画面が準備されていません。");
     if(s.objectFit!=="contain"&&s.objectFit!=="fill")throw Error("未対応の素材配置です。");
     if(s.objectFit==="contain"){const r=contain(w,h,sw,sh);ctx.drawImage(el,w/2+r.x,h/2+r.y,r.w,r.h);}else ctx.drawImage(el,0,0,w,h);
     continue;
    }
    if(el.children.length||s.whiteSpace!=="pre"||s.textDecorationLine!=="none"||parseFloat(s.letterSpacing)||/[\r\n\t]/.test(el.textContent))throw Error("装飾・複数行CSS字幕は新方式未対応です。旧方式を選択してください。");
    ctx.font=s.fontStyle+" "+s.fontWeight+" "+s.fontSize+" "+s.fontFamily;ctx.textAlign="center";ctx.textBaseline="middle";ctx.lineJoin="round";ctx.fillStyle=s.color;
    const stroke=parseFloat(s.webkitTextStrokeWidth)||0;if(stroke){ctx.strokeStyle=s.webkitTextStrokeColor;ctx.lineWidth=stroke*2;ctx.strokeText(el.textContent,w/2,h/2);}ctx.fillText(el.textContent,w/2,h/2);
   }finally{ctx.restore();}
  }
 }finally{ctx.restore();}
}
// Offline stereo mix; no audio playback or recording.
const AUDIO_RATE=48000,MAX_AUDIO_SECONDS=120,MAX_PCM_BYTES=192*1024*1024;
function audioSpan(c,start,end,mediaDuration){
 const from=Math.max(start,c.start),to=Math.min(end,c.start+c.length,c.start+mediaDuration-c.offset);
 return to>from?{when:from-start,offset:c.offset+from-c.start,duration:to-from,from,to}:null;
}
// Match the preview: only the highest active non-portrait media supplies video audio.
function videoAudioIntervals(clips,start,end){
 const media=clips.filter(c=>["image","video"].includes(c.kind)&&!c.portrait&&c.props.visible!==false&&c.url&&c.start<end&&c.start+c.length>start);
 const times=[...new Set([start,end,...media.flatMap(c=>[Math.max(start,c.start),Math.min(end,c.start+c.length)])])].sort((a,b)=>a-b),result=new Map();
 for(let i=0;i<times.length-1;i++){
  const from=times[i],to=times[i+1],c=activeAt(media,(from+to)/2).at(-1);
  if(!c||c.kind!=="video"||c.props.muted)continue;
  const spans=result.get(c.id)||[],last=spans.at(-1);
  if(last&&last.to===from)last.to=to;else spans.push({from,to});
  result.set(c.id,spans);
 }
 return result;
}
async function mixAudio({clips,start,end,duration,signal,sample,groupVolume=()=>1,effects=null,load=library,env=globalThis}){
 if(duration>MAX_AUDIO_SECONDS)throw Error("音声付き試験版は最大120秒です。区間を分割してください。");
 const C=env.OfflineAudioContext||env.webkitOfflineAudioContext;if(!C)throw Error("OfflineAudioContext非対応です。");
 const frames=Math.ceil(duration*AUDIO_RATE),ctx=new C(2,frames,AUDIO_RATE),decoded=new Map(),videoSpans=videoAudioIntervals(clips,start,end);
 let bytes=frames*8,m=null;
 const account=buffer=>{bytes+=buffer.length*buffer.numberOfChannels*4;if(bytes>MAX_PCM_BYTES)throw Error("音声PCMメモリ上限を超えました。");};
 function graph(c,span){
  const gain=ctx.createGain(),pan=ctx.createStereoPanner();pan.connect(gain);gain.connect(ctx.destination);
  const wantsFX=!!(c.workspaceEffects?.audioEQ||c.workspaceEffects?.audioCompressor),fx=wantsFX?effects?.effectGraph(ctx,pan):null;if(wantsFX){if(!fx)throw Error("音声エフェクトを構成できません。");effects.configureEffects(fx,c.workspaceEffects);}
  const points=Math.max(1,Math.ceil((span.to-span.from)*120));
  for(let i=0;i<=points;i++){
   const t=span.from+(span.to-span.from)*i/points,when=t-start;
   const g=Math.max(0,Math.min(1,sample(c,"volume",t)/100*groupVolume(c)*fade(c,t))),p=Math.max(-1,Math.min(1,sample(c,"pan",t)/100));
   if(i===0){gain.gain.setValueAtTime(g,when);pan.pan.setValueAtTime(p,when);}
   else{gain.gain.linearRampToValueAtTime(g,when);pan.pan.linearRampToValueAtTime(p,when);}
  }
  return fx?.input||pan;
 }
 function schedule(buffer,output,when,offset,length){
  if(length<=0)return;const source=ctx.createBufferSource();source.buffer=buffer;source.connect(output);source.start(when,offset,length);
 }
 for(const c of clips){
  signal.throwIfAborted();
  if(!["audio","video"].includes(c.kind)||c.props.visible===false||c.props.muted||c.start>=end||c.start+c.length<=start)continue;
  if(c.kind==="video"){
   const spans=videoSpans.get(c.id);if(!spans?.length)continue;
   if(!c.url)throw Error("動画素材を再リンクしてください: "+c.text);
   m??=await load();signal.throwIfAborted();
   let file=c.file;if(!(file instanceof Blob)){const res=await env.fetch(c.url,{signal});if(!res.ok)throw Error("動画素材を取得できません。");file=await res.blob();}
   const input=new m.Input({source:new m.BlobSource(file),formats:m.ALL_FORMATS});
   const cancel=()=>input.dispose();signal.addEventListener("abort",cancel,{once:true});
   try{
    const track=await input.getPrimaryAudioTrack();if(!track)continue;
    if(!await track.canDecode())throw Error("動画内音声のコーデックに非対応: "+c.text);
    const origin=await input.getFirstTimestamp(),sink=new m.AudioBufferSink(track);
    for(const span of spans){
     signal.throwIfAborted();
     const a=origin+c.offset+span.from-c.start,b=origin+c.offset+span.to-c.start,output=graph(c,span);
     for await(const {buffer,timestamp} of sink.buffers(a,b)){
      signal.throwIfAborted();
      const from=Math.max(a,timestamp),to=Math.min(b,timestamp+buffer.duration);
      if(to<=from)continue;account(buffer);
      schedule(buffer,output,Math.max(0,span.from-start+from-a),Math.max(0,from-timestamp),to-from);
     }
    }
   }finally{signal.removeEventListener("abort",cancel);input.dispose();}
   continue;
  }
  if(!c.url)throw Error("音声素材を再リンクしてください: "+c.text);
  let buffer=decoded.get(c.url);
  if(!buffer){
   const res=await env.fetch(c.url,{signal});if(!res.ok)throw Error("音声素材を取得できません。");
   const raw=await res.arrayBuffer();signal.throwIfAborted();
   try{buffer=await ctx.decodeAudioData(raw);}catch{throw Error("音声素材をデコードできません: "+c.text);}
   signal.throwIfAborted();account(buffer);decoded.set(c.url,buffer);
  }
  const span=audioSpan(c,start,end,buffer.duration);if(!span)continue;
  schedule(buffer,graph(c,span),span.when,span.offset,span.duration);
 }
 signal.throwIfAborted();const buffer=await ctx.startRendering();signal.throwIfAborted();return buffer;
}
async function encode({width,height,fps,start,end,format,quality,signal,draw,audioBuffer=null,onProgress=()=>{},load=library,document:doc=globalThis.document}){
 checkSize(width,height);const plan=timeline(start,end,fps);
 if(!["mp4","webm"].includes(format))throw Error("出力形式が不正です。");
 signal.throwIfAborted();
 const m=await load();signal.throwIfAborted();
 const codec=await m.getFirstEncodableVideoCodec(format==="mp4"?["avc"]:["vp9","vp8"],{width,height,frameRate:fps});if(!codec)throw Error("この解像度・形式のWebCodecsエンコードは未対応です。");
 const canvas=doc.createElement("canvas");canvas.width=width;canvas.height=height;const ctx=canvas.getContext("2d",{alpha:false});if(!ctx)throw Error("Canvasを作成できません。");
 const target=new m.BufferTarget(),output=new m.Output({target,format:format==="mp4"?new m.Mp4OutputFormat():new m.WebMOutputFormat()});
 let bytes=0;const source=new m.CanvasSource(canvas,{codec,quality:new m.Quality({bitrate:TokieWebExport.bitrate(width,height,fps,quality),bitrateMode:"variable"}),latencyMode:"quality",keyFrameInterval:2,onEncodedPacket:p=>{bytes+=p.data.byteLength;}});
 output.addVideoTrack(source,{frameRate:fps});output.setMetadataTags({creationTime:null});
 let audioSource=null;
 if(audioBuffer){
  const audioCodec=await m.getFirstEncodableAudioCodec(format==="mp4"?["aac"]:["opus"],{numberOfChannels:2,sampleRate:AUDIO_RATE});
  if(!audioCodec)throw Error("選択した形式の音声エンコードに非対応です。");
  audioSource=new m.AudioBufferSource({codec:audioCodec,quality:new m.Quality({bitrate:128000})});output.addAudioTrack(audioSource);
 }
 const cancel=()=>{void output.cancel().catch(()=>{});};signal.addEventListener("abort",cancel,{once:true});
 try{
  signal.throwIfAborted();await output.start();
  const encodeVideo=async()=>{for(let i=0;i<plan.count;i++){
   signal.throwIfAborted();await draw(ctx,plan.timeAt(i));signal.throwIfAborted();await source.add(plan.timestampAt(i),1/fps,{keyFrame:i===0});signal.throwIfAborted();if(bytes>MAX_BYTES)throw Error("512 MiBを超えました。区間を分割してください。");
   onProgress(i+1,plan.count);await new Promise(resolve=>setTimeout(resolve,0));
  }
  source.close();};
  const encodeAudio=async()=>{if(audioSource){await audioSource.add(audioBuffer);audioSource.close();}};
  await Promise.all([encodeVideo(),encodeAudio()]);signal.throwIfAborted();await output.finalize();signal.throwIfAborted();if(!target.buffer?.byteLength||target.buffer.byteLength>MAX_BYTES)throw Error("出力サイズが不正です。");
  return new Blob([target.buffer],{type:"video/"+format});
 }catch(e){if(output.state!=="finalized"&&output.state!=="canceled")await output.cancel().catch(()=>{});signal.throwIfAborted();throw e;}
 finally{signal.removeEventListener("abort",cancel);canvas.width=0;canvas.height=0;}
}
return Object.freeze({supported,timeline,checkSize,fade,contain,activeAt,checkProject,createRenderer,createSpecialRenderer,affineFromPoints,paintPreview,waitMedia,audioSpan,videoAudioIntervals,mixAudio,encode,MAX_SECONDS,MAX_BYTES});
})();
if(typeof module!=="undefined"&&module.exports)module.exports=TokieFrameExport;
