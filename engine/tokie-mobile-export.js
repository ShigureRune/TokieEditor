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
// Keep the source alpha intact while applying the same RGB exposure map
// as the editor. The 32px map is interpolated over the output frame.
function modulatePixels(data,map,gain){
 for(let i=0;i<data.length;i+=4){
  if(!data[i+3])continue;
  for(let k=0;k<3;k++)data[i+k]*=map?map[i+k]/127.5:gain[k];
 }
 return data;
}
let litCanvas,mapCanvas,mapSmall;
function scratch(canvas,w,h){
 if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h;}
 const c=canvas.getContext("2d",{willReadFrequently:true});
 c.setTransform(1,0,0,1,0,0);c.clearRect(0,0,w,h);return c;
}
function paintLit(ctx,w,h,row){
 const cw=ctx.canvas.width,ch=ctx.canvas.height,doc=ctx.canvas.ownerDocument||document;
 litCanvas??=doc.createElement("canvas");const layer=scratch(litCanvas,cw,ch);
 paintRow(layer,w,h,{...row,opacity:100,light:null,shadow:null});
 const pixels=layer.getImageData(0,0,cw,ch);let map=null;
 if(row.light.map){
  mapCanvas??=doc.createElement("canvas");mapSmall??=doc.createElement("canvas");
  const small=scratch(mapSmall,row.light.width,row.light.height),image=small.createImageData(row.light.width,row.light.height);image.data.set(row.light.map);small.putImageData(image,0,0);
  const scaled=scratch(mapCanvas,cw,ch);scaled.imageSmoothingEnabled=true;scaled.drawImage(mapSmall,0,0,cw,ch);map=scaled.getImageData(0,0,cw,ch).data;
 }
 modulatePixels(pixels.data,map,row.light.gain);layer.putImageData(pixels,0,0);
 ctx.save();try{
  ctx.globalAlpha=Math.min(1,row.opacity/100);
  if(row.shadow){ctx.shadowColor="rgba(0,0,0,"+row.shadow.alpha+")";ctx.shadowOffsetX=row.shadow.x*cw/w;ctx.shadowOffsetY=row.shadow.y*ch/h;ctx.shadowBlur=row.shadow.blur*cw/w;}
  ctx.drawImage(litCanvas,0,0);
 }finally{ctx.restore();}
}
function paint(ctx,w,h,rows){
 ctx.setTransform(1,0,0,1,0,0);ctx.fillStyle="#000";ctx.fillRect(0,0,ctx.canvas.width,ctx.canvas.height);
 for(const row of rows){
  if(row.opacity<=0||row.scale<=0)continue;
  if(row.light)paintLit(ctx,w,h,row);else paintRow(ctx,w,h,row);
 }
}
// Project camera-space coordinates in the same Y-down convention as the
// editor's camera item. UVs are carried through near/far polygon clipping.
function projectCameraPoint(p,rig,w,h){
 const k=rig.zoom/100*(rig.projection==="perspective"?h/(2*Math.tan(rig.fov*Math.PI/360))/p.distance:1);
 return {x:w/2+p.x*k,y:h/2+p.y*k};
}
function clipDepth(vertices,limit,keepGreater){
 const out=[];
 for(let i=0;i<vertices.length;i++){
  const a=vertices[i],b=vertices[(i+1)%vertices.length],inside=p=>keepGreater?p.distance>=limit:p.distance<=limit;
  if(inside(a))out.push(a);
  if(inside(a)!==inside(b)){
   const t=(limit-a.distance)/(b.distance-a.distance);
   out.push({x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t,distance:limit,u:a.u+(b.u-a.u)*t,v:a.v+(b.v-a.v)*t});
  }
 }
 return out;
}
function triangleTransform(a,b,c,A,B,C){
 const ux=b.u-a.u,uy=b.v-a.v,vx=c.u-a.u,vy=c.v-a.v,d=ux*vy-uy*vx;
 if(!Number.isFinite(d)||Math.abs(d)<1e-12)return null;
 const x=B.x-A.x,y=B.y-A.y,z=C.x-A.x,q=C.y-A.y;
 const m=[(x*vy-z*uy)/d,(y*vy-q*uy)/d,(z*ux-x*vx)/d,(q*ux-y*vx)/d];
 m.push(A.x-m[0]*a.u-m[2]*a.v,A.y-m[1]*a.u-m[3]*a.v);
 return m.every(Number.isFinite)?m:null;
}
let textPlane;
function cameraTexture(ctx,w,h,row){
 if(row.source){
  const sw=row.source.videoWidth||row.source.naturalWidth,sh=row.source.videoHeight||row.source.naturalHeight;
  if(!sw||!sh)throw Error("素材の描画準備ができていません。");
  const fit=Math.min(w/sw,h/sh);
  return {source:row.source,sw,sh,width:sw*fit,height:sh*fit,ax:.5,ay:.5};
 }
 const p=row.style,fs=p.fontSize,lh=fs*p.lineHeight/100,lines=String(row.text).split("\n"),font=(p.italic?"italic ":"normal ")+(p.bold?"700 ":"400 ")+fs+"px "+p.fontFamily;
 ctx.font=font;const tw=Math.max(0,...lines.map(l=>ctx.measureText(l).width)),th=lines.length*lh,pad=Math.max(2,p.strokeWidth+2,fs*.25);
 const width=Math.max(1,tw+2*pad),height=Math.max(1,th+2*pad),ratio=Math.min(1,MAX_EDGE/Math.max(width,height)),sw=Math.max(1,Math.ceil(width*ratio)),sh=Math.max(1,Math.ceil(height*ratio));
 textPlane??=(ctx.canvas.ownerDocument||document).createElement("canvas");
 const c=scratch(textPlane,sw,sh);c.scale(sw/width,sh/height);c.font=font;c.textBaseline="middle";c.textAlign=p.align==="left"?"left":p.align==="right"?"right":"center";c.fillStyle=p.color;c.strokeStyle=p.strokeColor;c.lineJoin="round";c.lineWidth=p.strokeWidth*2;
 const x=pad+tw*(p.align==="left"?0:p.align==="right"?1:.5);
 lines.forEach((line,i)=>{const y=pad+(i+.5)*lh;if(p.strokeWidth>0)c.strokeText(line,x,y);c.fillText(line,x,y);});
 return {source:textPlane,sw,sh,width,height,ax:(pad+tw*p.anchor[0]/100)/width,ay:(pad+th*p.anchor[1]/100)/height};
}
let projectedPlane;
function paintCameraRow(ctx,w,h,row){
 const {rig,pose,viewPoint,surfacePoint}=row.camera,center=viewPoint(pose,rig);
 // Match the preview's center visibility rule, then clip partial polygons.
 if(center.distance<rig.near||center.distance>rig.far)return;
 const tex=cameraTexture(ctx,w,h,row),cw=ctx.canvas.width,ch=ctx.canvas.height,doc=ctx.canvas.ownerDocument||document;
 const plane={...pose,width:tex.width,height:tex.height,ax:tex.ax,ay:tex.ay};
 const point=(u,v)=>({...viewPoint(surfacePoint(plane,u,v),rig),u:u*tex.sw,v:v*tex.sh});
 const corners=[point(0,0),point(1,0),point(1,1),point(0,1)];
 const project=p=>projectCameraPoint(p,rig,w,h);
 const fullyVisible=corners.every(p=>p.distance>=rig.near&&p.distance<=rig.far);
 const flat=rig.projection==="orthographic"||corners.every(p=>Math.abs(p.distance-center.distance)<=Math.abs(center.distance)*1e-8);
 if(fullyVisible&&flat){
  const [a,b,,d]=corners,M=triangleTransform(a,b,d,project(a),project(b),project(d));if(!M)return;
  ctx.scale(cw/w,ch/h);ctx.transform(...M);ctx.globalAlpha=Math.min(1,row.opacity/100);ctx.drawImage(tex.source,0,0,tex.sw,tex.sh);return;
 }
 projectedPlane??=doc.createElement("canvas");const layer=scratch(projectedPlane,cw,ch),steps=rig.projection==="perspective"?8:1;
 layer.scale(cw/w,ch/h);
 const grid=Array.from({length:steps+1},(_,y)=>Array.from({length:steps+1},(_,x)=>point(x/steps,y/steps)));
 function drawTriangle(a,b,c){
  const A=project(a),B=project(b),C=project(c),M=triangleTransform(a,b,c,A,B,C);
  if(!M||![A.x,A.y,B.x,B.y,C.x,C.y].every(Number.isFinite))return;
  layer.save();try{layer.beginPath();layer.moveTo(A.x,A.y);layer.lineTo(B.x,B.y);layer.lineTo(C.x,C.y);layer.closePath();layer.clip();layer.transform(...M);layer.drawImage(tex.source,0,0,tex.sw,tex.sh);}finally{layer.restore();}
 }
 function drawPoly(poly){
  const v=clipDepth(clipDepth(poly,rig.near,true),rig.far,false);
  for(let i=1;i<v.length-1;i++)drawTriangle(v[0],v[i],v[i+1]);
 }
 for(let y=0;y<steps;y++)for(let x=0;x<steps;x++){
  const a=grid[y][x],b=grid[y][x+1],c=grid[y+1][x+1],d=grid[y+1][x];drawPoly([a,b,c,d]);
 }
 ctx.globalAlpha=Math.min(1,row.opacity/100);ctx.drawImage(projectedPlane,0,0);
}
function paintRow(ctx,w,h,row){
  ctx.save();try{
   if(row.fill){ctx.globalAlpha=Math.min(1,row.opacity/100);ctx.fillStyle=row.fill;ctx.fillRect(0,0,ctx.canvas.width,ctx.canvas.height);return;}
   if(row.surface){ctx.globalAlpha=Math.min(1,row.opacity/100);ctx.drawImage(row.surface,0,0,ctx.canvas.width,ctx.canvas.height);return;}
   if(row.camera){paintCameraRow(ctx,w,h,row);return;}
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
return Object.freeze({supported,size,solidRows,modulatePixels,projectCameraPoint,clipDepth,triangleTransform,paint,prepare,dispose,sync,MAX_SECONDS,MAX_EDGE,MAX_FPS,MAX_MEDIA});
})();
if(typeof module!=="undefined"&&module.exports)module.exports=TokieMobileExport;
