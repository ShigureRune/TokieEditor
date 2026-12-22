/* Local canvas export for browsers without Region Capture. No uploads or screen sharing.
   Composites 2D media/text/audio with actual V6 subtitle render surfaces; other unsupported projects are rejected by the caller. */
const TokieMobileExport=(()=>{
"use strict";
const visualFilters=typeof module!=="undefined"&&module.exports?require("./visual-filters.js"):null;
const renderEffects=typeof module!=="undefined"&&module.exports?require("./renderer/effects.js"):TokieRenderEffects;
const glintAPI=()=>typeof module!=="undefined"&&module.exports?require("./tokie-minecraft-glint.js"):TokieMinecraftGlint;
const MAX_SECONDS=120,MAX_EDGE=1280,MAX_FPS=30,MAX_MEDIA=24;
function unsupportedReason(c,p,solid,spatial,has3D){
 if(!["image","video","text","audio","compression","light","camera","particle","model","psd"].includes(c.kind))return "素材種別 "+c.kind;
 if(c.portrait&&!["image","psd"].includes(c.kind))return "立ち絵素材種別";
 if(c.kind==="model"&&!solid)return "GLB描画面";
 if(c.kind==="text"&&c.ymType==="VoiceItem")return "YMM音声字幕";
 if(c.material&&!solid&&!["text","image","video","psd"].includes(c.kind))return "材質";
 if((c.material?.captionForest||c.material?.captionTerrain||c.material?.captionEarth)&&!solid)return "字幕の3D森林（WebGL）";
 if(c.material?.captionProcedural&&!solid)return "プロシージャル字幕（WebGL）";
 if(c.material&&!solid&&c.material.reflectionStrength)return "材質の鏡面反射";
 if(has3D&&!solid&&!spatial)return "3D変形";
 if(c.kind==="text"&&p.text3D&&!solid)return "旧3D字幕";
 const glyph=!solid&&c.kind==="text"&&c.workspaceEffects?.meshShatter?.glyphMode===1;
 if(glyph){const why=glyph2DReason(c,p);if(why)return "2D文字物理: "+why;}
 const filters=["blur","color","shadow","glow","outline","visualChain"];
 const attached=["burn","attached"];
 const allowed=solid?["blink","meshShatter","minecraftGlint",...filters,...(c.kind==="model"?["shake"]:attached)]:c.kind==="text"?["shake","blink","captionStyle","subtitle","minecraftGlint",...filters,...attached,...(glyph?["meshShatter"]:[])]:["image","video","psd"].includes(c.kind)?["shake","blink","minecraftGlint",...filters,...attached]:c.kind==="particle"?["shake","blink","minecraftGlint",...filters]:[];
 if(!solid&&c.workspaceEffects?.visualChain!=null&&(!Array.isArray(c.workspaceEffects.visualChain)||c.workspaceEffects.visualChain.some(stage=>!filters.includes(stage?.type)||stage.type==="visualChain")))return "エフェクト: visualChain";
 if(solid&&c.workspaceEffects?.visualChain!=null){
  const chain=c.workspaceEffects.visualChain;
  if(!Array.isArray(chain))return "エフェクト: visualChain";
  const unsupported=chain.filter(stage=>stage?.type!=="meshShatter"&&(!filters.includes(stage?.type)||stage.type==="visualChain")).map(stage=>stage?.type||"不明");
  if(unsupported.length)return "エフェクト: visualChain ("+unsupported.join(", ")+")";
 }
 if(["audio","video"].includes(c.kind))allowed.push("audioEQ","audioCompressor");
 const effects=Object.keys(c.workspaceEffects||{}).filter(k=>c.workspaceEffects[k]!=null&&!allowed.includes(k));
 return effects.length?"エフェクト: "+effects.join(", "):null;
}
function supported(env=globalThis){return !!(env.HTMLCanvasElement?.prototype?.captureStream&&env.MediaRecorder?.isTypeSupported);}
function size(w,h){if(![w,h].every(v=>Number.isFinite(v)&&v>0))throw Error("出力サイズ不正");const s=Math.min(1,MAX_EDGE/Math.max(w,h));return [Math.max(2,Math.floor(w*s/2)*2),Math.max(2,Math.floor(h*s/2)*2)];}
// TimelineRenderer canvases already contain camera-space geometry. Copy
// each visible render pass exactly once, preserving its stacking and alpha.
function solidRows(host){
 return Array.from(host.children).filter(el=>el.tagName==="CANVAS"&&!el.hidden&&el.width>1&&el.height>1).map(el=>({surface:el,order:Number(el.style.zIndex),opacity:Number(el.style.opacity||1)*100,scale:100,...(Number(el.dataset?.dofBlur)>0?{dofBlur:Number(el.dataset.dofBlur)}:{}),...(el.dataset?.motionTrail?{motionTrail:JSON.parse(el.dataset.motionTrail)}:{})}));
}
// Keep the source alpha intact while applying the same RGB exposure map
// as the editor. The 32px map is interpolated over the output frame.
function modulatePixels(data,map,gain,material){
 for(let i=0;i<data.length;i+=4){
  if(!data[i+3])continue;
  for(let k=0;k<3;k++){const v=data[i+k]*(map?map[i+k]/127.5:gain?.[k]??1);data[i+k]=material?v*material.slope[k]+255*material.intercept[k]:v;}
 }
 return data;
}
// Apply local surface illumination to a copied screen texture, including
// cropped feeds. Preserve alpha and leave the cached source untouched.
function lightScreenSurface(canvas,local,crop=null){
 const ctx=canvas.getContext("2d",{willReadFrequently:true}),doc=canvas.ownerDocument||document;
 if(!ctx)throw Error("スクリーン照明Canvas未対応");
 const small=doc.createElement("canvas"),size=local.size;
 small.width=small.height=size;
 const s=small.getContext("2d"),map=s.createImageData(size,size);
 map.data.set(local.sample(local.pose,size));s.putImageData(map,0,0);
 const scaled=doc.createElement("canvas");scaled.width=canvas.width;scaled.height=canvas.height;
 const dest=scaled.getContext("2d");
 if(crop)dest.drawImage(small,crop.x/crop.fullWidth*size,crop.y/crop.fullHeight*size,
  crop.width/crop.fullWidth*size,crop.height/crop.fullHeight*size,0,0,scaled.width,scaled.height);
 else dest.drawImage(small,0,0,scaled.width,scaled.height);
 const pixels=ctx.getImageData(0,0,canvas.width,canvas.height);
 modulatePixels(pixels.data,dest.getImageData(0,0,scaled.width,scaled.height).data);
 ctx.putImageData(pixels,0,0);
}
let litCanvas,mapCanvas,mapSmall,localLightCanvas,localLightMap,dofCanvas,motionSource,motionAccum;
function localExposurePose(tex,pose){return {...pose,width:tex.width,height:tex.height,ax:tex.ax,ay:tex.ay};}
function lightTexture(ctx,w,h,row){
 const tex=cameraTexture(ctx,w,h,row),spec=row.light.local,doc=ctx.canvas.ownerDocument||document;
 const ratio=Math.min(1,1280/Math.max(tex.sw,tex.sh)),tw=Math.max(1,Math.round(tex.sw*ratio)),th=Math.max(1,Math.round(tex.sh*ratio));
 localLightCanvas??=doc.createElement("canvas");localLightMap??=doc.createElement("canvas");mapSmall??=doc.createElement("canvas");
 const target=scratch(localLightCanvas,tw,th),scaled=scratch(localLightMap,tw,th),size=spec.size,small=scratch(mapSmall,size,size);
 const pose=localExposurePose(tex,spec.pose),image=small.createImageData(size,size);image.data.set(spec.sample(pose,size));small.putImageData(image,0,0);
 target.drawImage(tex.source,0,0,tw,th);scaled.imageSmoothingEnabled=true;scaled.drawImage(mapSmall,0,0,tw,th);
 const pixels=target.getImageData(0,0,tw,th);modulatePixels(pixels.data,scaled.getImageData(0,0,tw,th).data,null,row.material);target.putImageData(pixels,0,0);
 return {...row,texture:{...tex,source:localLightCanvas,sw:tw,sh:th},light:null,material:null};
}
function scratch(canvas,w,h){
 if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h;}
 const c=canvas.getContext("2d",{willReadFrequently:true});
 c.setTransform(1,0,0,1,0,0);c.clearRect(0,0,w,h);return c;
}
function paintLit(ctx,w,h,row,crop=null){
 const cw=ctx.canvas.width,ch=ctx.canvas.height,doc=ctx.canvas.ownerDocument||document;
 litCanvas??=doc.createElement("canvas");const layer=scratch(litCanvas,cw,ch);
 const local=!!row.light?.local;
 paintRow(layer,w,h,{...(local?lightTexture(ctx,w,h,row):row),opacity:100,light:null,shadow:null},crop);
 if(!local){
 const pixels=layer.getImageData(0,0,cw,ch);let map=null;
 if(row.light?.map){
  mapCanvas??=doc.createElement("canvas");mapSmall??=doc.createElement("canvas");
  const small=scratch(mapSmall,row.light.width,row.light.height),image=small.createImageData(row.light.width,row.light.height);image.data.set(row.light.map);small.putImageData(image,0,0);
  const scaled=scratch(mapCanvas,cw,ch);scaled.imageSmoothingEnabled=true;scaled.drawImage(mapSmall,0,0,cw,ch);map=scaled.getImageData(0,0,cw,ch).data;
 }
 modulatePixels(pixels.data,map,row.light?.gain,row.material);layer.putImageData(pixels,0,0);
 }
 ctx.save();try{
  ctx.globalAlpha=Math.min(1,row.opacity/100);
  if(row.shadow){ctx.shadowColor="rgba(0,0,0,"+row.shadow.alpha+")";ctx.shadowOffsetX=row.shadow.x*(crop?.fullWidth??cw)/w;ctx.shadowOffsetY=row.shadow.y*(crop?.fullHeight??ch)/h;ctx.shadowBlur=row.shadow.blur*(crop?.fullWidth??cw)/w;}
  ctx.drawImage(litCanvas,0,0);
 }finally{ctx.restore();}
}
let effectSurface,filteredSurface;
function paint(ctx,w,h,rows,transparent=false){
 ctx.setTransform(1,0,0,1,0,0);
 if(transparent)ctx.clearRect(0,0,ctx.canvas.width,ctx.canvas.height);
 else{ctx.fillStyle="#000";ctx.fillRect(0,0,ctx.canvas.width,ctx.canvas.height);}
 for(const originalRow of rows){
  if(originalRow.opacity<=0||originalRow.scale<=0)continue;
  const row=originalRow.attached?attachedTexture(ctx,w,h,originalRow):originalRow;
  const cw=ctx.canvas.width,ch=ctx.canvas.height,filter=row.effects?(visualFilters||TokieVisualFilters).canvas(row.effects,cw/w):"none";
  const glint=row.glintEffect;
  if(row.mask!=null||filter!=="none"||glint){
   ctx.save();try{
    if(!renderEffects.clip(ctx,row.mask,cw,ch))continue;
    if(filter==="none"&&!glint){paintOne(ctx,w,h,row);continue;}
    const doc=ctx.canvas.ownerDocument||document;
    effectSurface??=doc.createElement("canvas");
    const layer=scratch(effectSurface,cw,ch);paintOne(layer,w,h,row);
    let output=effectSurface,outputCtx=layer;
    if(filter!=="none"){
     filteredSurface??=doc.createElement("canvas");
     output=filteredSurface;outputCtx=scratch(output,cw,ch);
     if(!("filter" in outputCtx))throw Error("このブラウザーはCanvasフィルターに非対応です。");
     outputCtx.save();try{outputCtx.filter=filter;if(outputCtx.filter==="none")throw Error("Canvasフィルターの適用に失敗しました。");outputCtx.drawImage(effectSurface,0,0);}finally{outputCtx.restore();}
    }
    if(glint){const bounds=alphaBounds(outputCtx);if(bounds)glintAPI().paintCanvas(outputCtx,glint.value,glint.time,bounds);}
    ctx.drawImage(output,0,0);
   }finally{ctx.restore();}
  }else paintOne(ctx,w,h,row);
 }
}
function paintOne(ctx,w,h,row){
  if(row.motionTrail){
   const cw=ctx.canvas.width,ch=ctx.canvas.height,doc=ctx.canvas.ownerDocument||document,trail=row.motionTrail;
   motionSource??=doc.createElement("canvas");motionAccum??=doc.createElement("canvas");
   const layer=scratch(motionSource,cw,ch),mix=scratch(motionAccum,cw,ch);
   paintBase(layer,w,h,row);
   mix.save();try{mix.globalCompositeOperation="lighter";mix.globalAlpha=1/trail.offsets.length;for(const [x,y] of trail.offsets)mix.drawImage(motionSource,x*cw/w,y*ch/h);}finally{mix.restore();}
   ctx.save();try{
    ctx.globalAlpha=1;
    if(trail.spread>0){if(!("filter" in ctx))throw Error("このブラウザーのCanvasは回転モーションブラー書き出しに未対応です。");ctx.filter="blur("+trail.spread*cw/w+"px)";if(ctx.filter==="none")throw Error("Canvasのぼかし機能が利用できません。");}
    ctx.drawImage(motionAccum,0,0);
   }finally{ctx.restore();}
  }else paintBase(ctx,w,h,row);
}
function paintBase(ctx,w,h,row){
  if(row.dofBlur>0){
   const cw=ctx.canvas.width,ch=ctx.canvas.height,doc=ctx.canvas.ownerDocument||document,radius=row.dofBlur*cw/w;
   if(!("filter" in ctx))throw Error("このブラウザーのCanvasは被写界深度書き出しに未対応です。ローカルChromiumのフレーム確定描画をご利用ください。");
   dofCanvas??=doc.createElement("canvas");const layer=scratch(dofCanvas,cw,ch),plain={...row,dofBlur:0};
   if(plain.light||plain.material)paintLit(layer,w,h,plain);else paintRow(layer,w,h,plain);
   ctx.save();try{ctx.globalAlpha=1;ctx.filter="blur("+radius+"px)";if(ctx.filter==="none")throw Error("Canvasのぼかし機能が利用できません。");ctx.drawImage(dofCanvas,0,0);}finally{ctx.restore();}
  }else if(row.light||row.material)paintLit(ctx,w,h,row);else paintRow(ctx,w,h,row);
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
function graphemes(text){
 if(typeof Intl.Segmenter==="function")return Array.from(new Intl.Segmenter(undefined,{granularity:"grapheme"}).segment(text),v=>v.segment);
 return Array.from(text);
}
function captionLayout(text,p,measure){
 const spacing=p.letterSpacing||0,lines=[],widthOf=units=>Math.max(0,measure(units.join(""))+Math.max(0,units.length-1)*spacing);
 for(const line of String(text).split("\n")){
  let units=[];
  for(const ch of graphemes(line)){
   if(p.wrap&&units.length&&widthOf([...units,ch])>Math.max(1,p.maxWidth||1920)){lines.push(units);units=[];}
   units.push(ch);
  }
  lines.push(units);
 }
 const widths=lines.map(widthOf);
 return {lines,widths,width:Math.max(0,...widths),height:lines.length*p.fontSize*(p.lineHeight||100)/100};
}

/* Phase 4B2: plain 2D captions share the same texture renderer between
   the DOM preview and Canvas export. Coordinates are local project pixels. */
function glyph2DReason(c,p){
 if(c.kind!=="text"||c.ymType==="VoiceItem"||c.material)return "通常2D字幕専用";
 if(p.wrap||p.underline||p.strike||(p.letterSpacing||0)!==0)return "折り返し・下線・取消線・字間変更は未対応";
 if(c.workspaceAnimation?.fontSize||c.animation?.fontSize||c.ymAnim?.fontSize)return "文字サイズアニメーションは未対応";
 if(Object.keys(c.workspaceEffects||c.effects||{}).some(k=>!["meshShatter","shake","blink"].includes(k)))return "他の字幕装飾・演出との併用は未対応";
 const chars=Array.from(String(c.text));
 if(chars.length>64||chars.filter(ch=>!/^[ \u3000]$/.test(ch)).length<2||!/^[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{P}A-Za-z0-9 \u3000]+$/u.test(c.text)||/\p{Mark}/u.test(c.text))return "対応文字の単一行・2〜64文字専用";
 return null;
}
function glyph2DLayout(text,p,measure){
 const chars=Array.from(text),fs=p.fontSize,lh=fs*(p.lineHeight||100)/100,full=measure(text),width=full.width;
 if(chars.length>64||!Number.isFinite(width)||width<=0||!Number.isFinite(lh)||lh<=0||!Number.isFinite(fs)||fs<=0)return null;
 const units=[];let prefix="",prev=0,prevWidth=0;
 for(let i=0;i<chars.length;i++){
  const ch=chars[i],g=measure(ch);prefix+=ch;const next=measure(prefix).width;
  if(![g.width,g.actualBoundingBoxLeft,g.actualBoundingBoxRight,g.actualBoundingBoxAscent,g.actualBoundingBoxDescent,next].every(Number.isFinite)||g.width<=0||next<=prev)return null;
  const kern=next-prev-g.width;
  if(Math.abs(kern)>Math.min(g.width,prevWidth||g.width)*.25+.15||i&&Math.abs(measure(chars[i-1]+ch).width-prevWidth-g.width-kern)>.2)return null;
  if(!/^[ \u3000]$/.test(ch)){
   const left=next-g.width,inkWidth=g.actualBoundingBoxLeft+g.actualBoundingBoxRight,inkHeight=g.actualBoundingBoxAscent+g.actualBoundingBoxDescent;
   if(inkWidth<=0||inkHeight<=0)return null;
   units.push({char:ch,left,center:left+g.width/2,radius:Math.max(.01,Math.min(inkWidth,inkHeight)/2),extent:Math.hypot(Math.max(Math.abs(-g.actualBoundingBoxLeft-g.width/2),Math.abs(g.actualBoundingBoxRight-g.width/2)),Math.max(Math.abs(g.actualBoundingBoxAscent),Math.abs(g.actualBoundingBoxDescent)))});
  }
  prev=next;prevWidth=g.width;
 }
 return units.length>=2?{width,height:lh,units}:null;
}
function glyph2DPlan(layout,p,physics,model,anchor=[50,50]){
 const duration=p.duration*(1-p.hold/100),{units,width}=layout;
 const bodies=units.map((u,i)=>{
  const direction=[(u.center-width/2)/Math.max(1,width),0,0],pose=model.meshShatterPose({...p,gravity:0,floorBounce:-1},p.duration,direction,i);
  return {center:[u.center,0,0],velocity:[pose.translation[0]/duration,pose.translation[1]/duration,0],radius:u.radius*(p.fragmentRadiusScale??.85),direction};
 });
 // Disabled fragment contacts retain the old seeded translation; optional
 // floor bounce and independent spin still use the analytic shatter pose.
 const cache=p.fragmentBounce>=0?physics.bakeFragments({duration,gravity:p.gravity,bounce:p.fragmentBounce,friction:p.fragmentFriction??.2,floorBounce:p.floorBounce??-1,floorDistance:p.floorDistance??300,bodies,planar:true,obstacle:physics.fragmentObstacle(p,[layout.width*anchor[0]/100,layout.height*(.5-anchor[1]/100),0])}):null;
 return {layout,p,bodies,cache};
}
function glyph2DFrame(plan,time,physics,model){
 const {layout,p,bodies,cache}=plan,localTime=Math.max(0,time-p.duration*p.hold/100);
 return layout.units.map((u,i)=>{
  const pose=model.meshShatterPose(p,time,bodies[i].direction,i),d=cache?physics.sampleFragments(cache,localTime,i):pose.translation;
  return {...u,x:u.center+d[0],y:layout.height/2-d[1],rotation:-pose.rotation[2],opacity:pose.opacity,active:pose.active};
 });
}
const glyph2DCache=new Map();
function glyph2DTexture(ctx,row,canvas=null){
 const p=row.style,{settings,time}=p.glyphPhysics,physics=typeof module!=="undefined"&&module.exports?require("./tokie-physics.js"):globalThis.TokiePhysics,model=typeof module!=="undefined"&&module.exports?require("./tokie-model-preview.js"):globalThis.TokieModelPreview;
 const font=(p.italic?"italic ":"normal ")+(p.bold?"700 ":"400 ")+p.fontSize+"px "+p.fontFamily;
 ctx.save();let layout;try{ctx.font=font;ctx.textAlign="left";ctx.textBaseline="middle";layout=glyph2DLayout(String(row.text),p,s=>ctx.measureText(s));}finally{ctx.restore();}
 if(!layout)throw Error("2D文字物理: フォントの文字境界を分離できません。");
 const key=JSON.stringify([font,layout,settings,p.anchor]);let plan=glyph2DCache.get(key);
 if(!plan)plan=glyph2DPlan(layout,settings,physics,model,p.anchor);
 glyph2DCache.delete(key);glyph2DCache.set(key,plan);while(glyph2DCache.size>8)glyph2DCache.delete(glyph2DCache.keys().next().value);
 const frames=glyph2DFrame(plan,time,physics,model),pad=Math.max(2,(p.strokeWidth||0)+2);
 let left=-pad,top=-pad,right=layout.width+pad,bottom=layout.height+pad;
 for(let i=0;i<frames.length;i++){const f=frames[i],fire=settings.fragmentFire&&f.active?model.fragmentFirePose(plan.bodies[i].radius,i,time,settings):null,r=Math.max(f.extent+pad,fire?fire.size*2+pad:0);left=Math.min(left,f.x-r);right=Math.max(right,f.x+r);top=Math.min(top,f.y-r);bottom=Math.max(bottom,f.y+r);}
 const width=Math.max(1,right-left),height=Math.max(1,bottom-top),ratio=Math.min(1,MAX_EDGE/Math.max(width,height)),sw=Math.max(1,Math.ceil(width*ratio)),sh=Math.max(1,Math.ceil(height*ratio));
 if(!canvas){textPlane??=(ctx.canvas.ownerDocument||document).createElement("canvas");canvas=textPlane;}
 const c=scratch(canvas,sw,sh);c.save();try{
  c.scale(sw/width,sh/height);c.translate(-left,-top);c.font=font;c.textBaseline="middle";c.textAlign="left";c.lineJoin="round";c.fillStyle=p.color;c.strokeStyle=p.strokeColor;c.lineWidth=p.strokeWidth||1;
  function paint(value,x,y){if(p.strokeWidth>0)c.strokeText(value,x,y);c.fillText(value,x,y);}
  if(!frames[0].active)paint(String(row.text),0,layout.height/2);
  else for(const f of frames){if(f.opacity<=0)continue;c.save();try{c.globalAlpha=f.opacity;c.translate(f.x,f.y);c.rotate(f.rotation);paint(f.char,f.left-f.center,0);}finally{c.restore();}}
  if(settings.fragmentFire)for(let i=0;i<frames.length;i++){
   const f=frames[i];if(!f.active)continue;const fire=model.fragmentFirePose(plan.bodies[i].radius,i,time,settings);if(!fire.size||!fire.opacity)continue;
   c.save();try{c.translate(f.x,f.y-fire.size*.48);c.scale(fire.size*.85,fire.size*1.8);c.globalAlpha=fire.opacity*f.opacity;
    const g=c.createRadialGradient(0,.15,0,0,0,.5);g.addColorStop(0,"rgba(255,235,155,1)");g.addColorStop(.4,"rgba(255,120,35,.7)");g.addColorStop(1,"rgba(255,60,10,0)");c.fillStyle=g;c.fillRect(-.5,-.5,1,1);
   }finally{c.restore();}
  }
 }finally{c.restore();}
 return {source:canvas,sw,sh,width,height,ax:(layout.width*p.anchor[0]/100-left)/width,ay:(layout.height*p.anchor[1]/100-top)/height,left,top,layoutWidth:layout.width,layoutHeight:layout.height};
}

function captionTexture(ctx,row,place=null){
 if(row.style?.glyphPhysics){if(place)throw Error("グリフ物理は直接描画未対応");return glyph2DTexture(ctx,row);}
 const p={...row.style},d=p.decoration||{},font=()=> (p.italic?"italic ":"normal ")+(p.bold?"700 ":"400 ")+p.fontSize+"px "+p.fontFamily;
 ctx.font=font();
 if(d.autoFit){const avail=Math.max(1,(p.maxWidth||1920)-(d.captionBackground?2*d.paddingX:0)-p.strokeWidth-2*(d.outerWidth||0));let low=Math.min(8,p.fontSize),high=p.fontSize;
  for(let i=0;i<16;i++){const mid=(low+high)/2;p.fontSize=mid;ctx.font=font();if(captionLayout(row.text,{...p,wrap:false},s=>ctx.measureText(s).width).width<=avail)low=mid;else high=mid;}p.fontSize=low;ctx.font=font();
 }
 const layout=captionLayout(row.text,p,s=>ctx.measureText(s).width),fs=p.fontSize,lh=fs*(p.lineHeight||100)/100,tw=layout.width,th=layout.height,bx=d.captionBackground?d.paddingX:0,by=d.captionBackground?d.paddingY:0,
 pad=Math.max(2,(p.strokeWidth||0)+(d.outerWidth||0)*2+2,fs*(p.motion?5:.25)),width=Math.max(1,tw+2*(pad+bx)),height=Math.max(1,th+2*(pad+by)),ratio=Math.min(1,MAX_EDGE/Math.max(width,height)),sw=Math.max(1,Math.ceil(width*ratio)),sh=Math.max(1,Math.ceil(height*ratio));
 const ax=(pad+(tw+2*bx)*p.anchor[0]/100)/width,ay=(pad+(th+2*by)*p.anchor[1]/100)/height;
 let c;
 if(place){
  c=ctx;if(!place({width,height,ax,ay}))return null;
  c.beginPath();c.rect(0,0,width,height);c.clip();
 }else{
  textPlane??=(ctx.canvas.ownerDocument||document).createElement("canvas");
  c=scratch(textPlane,sw,sh);c.scale(sw/width,sh/height);
 }
 c.font=font();c.textBaseline="middle";c.textAlign="left";c.lineJoin="round";
 if(d.captionBackground){c.fillStyle=d.backgroundColor;c.globalAlpha=d.backgroundOpacity/100;c.fillRect(pad,pad,tw+2*bx,th+2*by);c.globalAlpha=1;}
 let fill=p.color;
 if(d.gradient){const a=(d.gradientAngle-90)*Math.PI/180,dx=Math.cos(a)*tw/2,dy=Math.sin(a)*th/2;const g=c.createLinearGradient(width/2-dx,height/2-dy,width/2+dx,height/2+dy);g.addColorStop(0,p.color);g.addColorStop(1,d.gradientEnd);fill=g;}
 const motion=p.motion,perChar=motion&&motion.activeParts(motion.effect,String(row.text))&&graphemes(row.text).length<=600;
 const total=perChar?layout.lines.reduce((n,l)=>n+l.length,0):layout.lines.length;
 let unitIndex=0;
 function glyph(value,x,y,unitWidth,lineIndex){
  const i=unitIndex++,v=motion?motion.sample(motion.effect,motion.time,motion.duration,motion.effect.unit==="line"&&perChar?lineIndex:i,total,value,String(row.text)):null;
  c.save();try{
   if(v){if(motion.effect.unit==="line"&&perChar)v.opacity=motion.sample(motion.effect,motion.time,motion.duration,i,total,value,String(row.text)).opacity;c.globalAlpha=v.opacity;c.translate(x+unitWidth/2+v.x*fs,y+v.y*fs);c.rotate(v.rotation*Math.PI/180);c.transform(v.sx*Math.cos(v.ry*Math.PI/180),0,Math.tan(v.skew*Math.PI/180),v.sy,0,0);c.translate(-x-unitWidth/2,-y);if(v.bold)c.font=font().replace(/(400|700) /,"900 ");if("filter" in c)c.filter="blur("+Math.max(0,v.blur*fs)+"px) grayscale("+v.gray+")";}
   if(d.outerWidth){c.strokeStyle=d.outerColor;c.lineWidth=(p.strokeWidth||0)+2*d.outerWidth;c.strokeText(value,x,y);}
   if(p.strokeWidth>0){c.strokeStyle=p.strokeColor;c.lineWidth=p.strokeWidth;c.strokeText(value,x,y);}
   c.fillStyle=v?.hue!=null?"hsl("+v.hue+" 85% 68%)":fill;c.fillText(value,x,y);
  }finally{c.restore();}
 }
 layout.lines.forEach((units,i)=>{
  const lw=layout.widths[i],align=p.align==="left"?0:p.align==="right"?1:.5,x=pad+bx+(tw-lw)*align,y=pad+by+(i+.5)*lh,spacing=p.letterSpacing||0;
  if(spacing||perChar){let prefix="";for(const [j,ch] of units.entries()){const start=c.measureText(prefix).width+j*spacing;prefix+=ch;glyph(ch,x+start,y,c.measureText(ch).width,i);}}
  else glyph(units.join(""),x,y,lw,i);
  c.fillStyle=p.color;const weight=Math.max(1,fs/16);
  if(p.underline)c.fillRect(x,y+fs*.37,lw,weight);
  if(p.strike)c.fillRect(x,y-fs*.05,lw,weight);
 });
 if(motion)for(const v of motion.confetti(motion.effect,motion.time)){c.save();c.globalAlpha=v.opacity;c.fillStyle=v.color;c.translate(width/2+v.x*fs,height/2+v.y*fs);c.rotate(v.rotation*Math.PI/180);c.fillRect(-fs*.07,-fs*.045,fs*.14,fs*.09);c.restore();}
 return place?null:{source:textPlane,sw,sh,width,height,ax,ay};
}
function cameraTexture(ctx,w,h,row){
 if(row.texture)return row.texture;
 if(row.source){
  const sw=row.source.videoWidth||row.source.naturalWidth||row.source.width,sh=row.source.videoHeight||row.source.naturalHeight||row.source.height;
  if(!sw||!sh)throw Error("素材の描画準備ができていません。");
  const fit=Math.min(w/sw,h/sh);
  return {source:row.source,sw,sh,width:row.sourceWidth??sw*fit,height:row.sourceHeight??sh*fit,ax:.5,ay:.5};
 }
 return captionTexture(ctx,row);

}
// Reuse the preview's alpha-mask particle painter in the material-local
// plane before applying camera projection and the scene-level burn mask.
let attachedSource,attachedMask,attachedPass,attachedResult;
function attachedTexture(ctx,w,h,row){
 const a=row.attached,tex=cameraTexture(ctx,w,h,row),doc=ctx.canvas.ownerDocument||document;
 const pad=Math.ceil(Math.max(24,...a.entries.map(e=>e.clip.expansion+e.clip.feather+8),Math.min(420,Math.max(tex.width,tex.height)*.6)));
 const width=tex.width+2*pad,height=tex.height+2*pad,ratio=Math.min(1,960/Math.max(width,height)),pw=Math.max(1,Math.round(width*ratio)),ph=Math.max(1,Math.round(height*ratio));
 attachedSource??=doc.createElement("canvas");attachedMask??=doc.createElement("canvas");attachedPass??=doc.createElement("canvas");attachedResult??=doc.createElement("canvas");
 const out=scratch(attachedSource,pw,ph),mc=scratch(attachedMask,pw,ph),pc=scratch(attachedPass,pw,ph),result=scratch(attachedResult,pw,ph);
 const r={x:pad*ratio,y:pad*ratio,w:tex.width*ratio,h:tex.height*ratio};
 mc.drawImage(tex.source,r.x,r.y,r.w,r.h);
 const original=mc.getImageData(0,0,pw,ph);
 const mask=renderEffects.burnMask(a.burn,a.burnConfig,a.time,a.api);
 result.save();try{
  result.translate(r.x,r.y);
  if(renderEffects.clip(result,mask,r.w,r.h))result.drawImage(tex.source,0,0,r.w,r.h);
 }finally{result.restore();}
 renderEffects.drawAttached({ctx:out,mc,pc,maskCanvas:attachedMask,passCanvas:attachedPass,original,r,pw,ph,px:ratio,t:a.time,entries:a.entries,wind:a.wind,api:a.api});
 result.drawImage(attachedSource,0,0);
 return {...row,texture:{source:attachedResult,sw:pw,sh:ph,width,height,ax:(pad+tex.width*tex.ax)/width,ay:(pad+tex.height*tex.ay)/height}};
}
// Bounds of the rendered silhouette, not the DOM fallback text or mesh box.
function alphaBounds(ctx){
 const w=ctx.canvas.width,h=ctx.canvas.height,data=ctx.getImageData(0,0,w,h).data;
 let left=w,top=h,right=-1,bottom=-1;
 for(let y=0;y<h;y++)for(let x=0;x<w;x++)if(data[(y*w+x)*4+3]>0){
  left=Math.min(left,x);right=Math.max(right,x);top=Math.min(top,y);bottom=Math.max(bottom,y);
 }
 return right<left?null:{x:left,y:top,w:right-left+1,h:bottom-top+1};
}
// Called on each isolated V6 pass by both preview and fixed-frame renderer.
// The cached WebGL source remains untouched; a separate output canvas is used.
let solidCrop,solidBloomMask;
// Constant-time sliding box per pixel, with zero outside the image.
// Two separable passes give a soft, bounded approximation, not HDR extraction.
function bloomBlur(input,w,h,r){
 const a=new Float32Array(w*h),b=new Float32Array(w*h),div=2*r+1;
 for(let y=0;y<h;y++){
  let sum=0;for(let x=0;x<=Math.min(r,w-1);x++)sum+=input[y*w+x];
  for(let x=0;x<w;x++){a[y*w+x]=sum/div;if(x-r>=0)sum-=input[y*w+x-r];if(x+r+1<w)sum+=input[y*w+x+r+1];}
 }
 for(let x=0;x<w;x++){
  let sum=0;for(let y=0;y<=Math.min(r,h-1);y++)sum+=a[y*w+x];
  for(let y=0;y<h;y++){b[y*w+x]=sum/div;if(y-r>=0)sum-=a[(y-r)*w+x];if(y+r+1<h)sum+=a[(y+r+1)*w+x];}
 }
 return b;
}
function paintCaptionBloom(ctx,w,h,plan){
 const source=ctx.canvas,sw=source.width,sh=source.height,doc=source.ownerDocument||document;
 const scale=Math.min(1,256/Math.max(sw,sh)),mw=Math.max(1,Math.round(sw*scale)),mh=Math.max(1,Math.round(sh*scale));
 solidBloomMask??=doc.createElement("canvas");
 const mask=scratch(solidBloomMask,mw,mh);mask.drawImage(source,0,0,mw,mh);
 const img=mask.getImageData(0,0,mw,mh),alpha=new Float32Array(mw*mh);
 for(let i=0;i<alpha.length;i++)alpha[i]=img.data[i*4+3]/255*(plan.radiance??1);
 const radius=Math.max(1,plan.radius*Math.min(mw/w,mh/h));
 const blur=r=>{r=Math.max(1,Math.round(r));return bloomBlur(bloomBlur(alpha,mw,mh,r),mw,mh,r);};
 const inner=blur(radius*.2),outer=blur(radius*.5),color=[1,3,5].map(i=>parseInt(plan.color.slice(i,i+2),16));
 for(let i=0;i<alpha.length;i++){
  const k=i*4;img.data[k]=color[0];img.data[k+1]=color[1];img.data[k+2]=color[2];
  img.data[k+3]=Math.round(255*(1-Math.exp(-plan.gain*(inner[i]+outer[i]*.65))));
 }
 mask.putImageData(img,0,0);
 ctx.save();try{ctx.globalCompositeOperation="destination-over";ctx.drawImage(solidBloomMask,0,0,sw,sh);}finally{ctx.restore();}
}
// Linear, premultiplied RGB emission accumulation. Sources must already
// have the same frame-space dimensions and compatible camera/layer scope.
// Threshold each source before summing, then blur and display-map only once.
const bloomLinear=Array.from({length:256},(_,i)=>{const x=i/255;return x<=.04045?x/12.92:Math.pow((x+.055)/1.055,2.4);});
const bloomSRGB=x=>x<=.0031308?12.92*x:1.055*Math.pow(x,1/2.4)-.055;
function bloomChannel(src,w,h,radius){
 const blur=r=>{r=Math.max(1,Math.round(r));return bloomBlur(bloomBlur(src,w,h,r),w,h,r);};
 const inner=blur(radius*.2),outer=blur(radius*.5);
 for(let i=0;i<inner.length;i++)inner[i]+=outer[i]*.65;
 return inner;
}
function accumulateBloomSources(sources,w,h){
 if(!Number.isInteger(w)||!Number.isInteger(h)||w<1||h<1||w>256||h>256||
    !Array.isArray(sources)||sources.length>32)throw Error("Invalid bloom mask dimensions or source count");
 const count=w*h,channels=[new Float32Array(count),new Float32Array(count),new Float32Array(count)];
 for(const source of sources){
  const {data,threshold=0,linearInput=false,exposure=1,weight:sourceWeight=1}=source;
  if(!data||data.length!==count*4||!Number.isFinite(threshold)||threshold<0||threshold>1||
     !Number.isFinite(sourceWeight)||sourceWeight<0||sourceWeight>4)throw Error("Invalid bloom source");
  if(threshold===1||sourceWeight===0)continue;
  const multiplier=Number.isFinite(exposure)?Math.max(1,Math.min(16,exposure)):1;
  for(let i=0;i<count;i++){
   const k=i*4,alpha=linearInput?data[k+3]:data[k+3]/255;
   if(!Number.isFinite(alpha)||alpha<=0)continue;
   const a=Math.min(1,alpha);
   // Cap finite energy per source before summing to avoid overflow.
   const value=c=>{const v=(linearInput?data[k+c]:bloomLinear[data[k+c]])*multiplier;return Number.isFinite(v)?Math.max(0,Math.min(65504,v)):0;};
   const peak=Math.max(value(0),value(1),value(2));
   const weight=peak>threshold?(peak-threshold)/(1-threshold)/peak*a*sourceWeight:0;
   for(let c=0;c<3;c++)channels[c][i]+=value(c)*weight;
  }
 }
 return channels;
}
function bloomEmissionPixels(sources,w,h,radius,gain){
 const sums=accumulateBloomSources(sources,w,h).map(src=>bloomChannel(src,w,h,radius));
 return bloomDisplayPixels(sums,w,h,gain);
}
function bloomDisplayPixels(sums,w,h,gain=1){
 const out=new Uint8ClampedArray(w*h*4);
 for(let i=0;i<w*h;i++){
  const k=i*4,peak=Math.max(sums[0][i],sums[1][i],sums[2][i]);
  if(!(peak>0))continue;
  for(let c=0;c<3;c++)out[k+c]=Math.round(255*bloomSRGB(sums[c][i]/peak));
  out[k+3]=Math.round(255*(1-Math.exp(-gain*peak)));
 }
 return out;
}
// Analytic light halos are already spatially filtered. Accumulate optical
// density in linear RGB, then use the same display mapping (no second blur).
function analyticBloomPixels(samples,width,height,w,h,kernel){
 if(!Array.isArray(samples)||samples.length<1||samples.length>128||
    ![width,height,w,h].every(v=>Number.isFinite(v)&&v>0)||!Number.isInteger(w)||!Number.isInteger(h)||w>256||h>256)return null;
 const sums=[new Float32Array(w*h),new Float32Array(w*h),new Float32Array(w*h)];
 for(const s of samples){
  if(![s.x,s.y,s.radius,s.energy].every(Number.isFinite)||s.radius<=0||s.energy<0||s.energy>65504||!/^#[0-9a-f]{6}$/i.test(s.color))return null;
  if(!s.energy)continue;
  const rgb=[1,3,5].map(i=>bloomLinear[parseInt(s.color.slice(i,i+2),16)]);
  const x0=Math.max(0,Math.floor((s.x-s.radius)*w/width)),x1=Math.min(w-1,Math.ceil((s.x+s.radius)*w/width));
  const y0=Math.max(0,Math.floor((s.y-s.radius)*h/height)),y1=Math.min(h-1,Math.ceil((s.y+s.radius)*h/height));
  for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++){
   const u=Math.hypot(((x+.5)*width/w-s.x)/s.radius,((y+.5)*height/h-s.y)/s.radius);
   if(u>=1)continue;
   const alpha=kernel(u);
   if(!Number.isFinite(alpha)||alpha<0||alpha>=1)return null;
   const density=-Math.log1p(-alpha)*s.energy,k=y*w+x;
   for(let c=0;c<3;c++)sums[c][k]+=rgb[c]*density;
  }
 }
 return bloomDisplayPixels(sums,w,h);
}
function paintAnalyticBloom(ctx,width,height,samples,kernel){
 const scale=Math.min(1,256/Math.max(width,height)),w=Math.max(1,Math.round(width*scale)),h=Math.max(1,Math.round(height*scale));
 const pixels=analyticBloomPixels(samples,width,height,w,h,kernel);
 if(!pixels)return false;
 const doc=ctx.canvas.ownerDocument||document;
 solidBloomMask??=doc.createElement("canvas");
 const mask=scratch(solidBloomMask,w,h),img=mask.createImageData(w,h);
 img.data.set(pixels);mask.putImageData(img,0,0);
 ctx.save();try{ctx.globalAlpha=1;ctx.globalCompositeOperation="lighter";ctx.drawImage(solidBloomMask,0,0,ctx.canvas.width,ctx.canvas.height);}finally{ctx.restore();}
 return true;
}
// Existing GLB and particle paths use the same accumulator with one source.
// Do not combine independent layer/depth passes until their scope is resolved.
function glbBloomPixels(data,w,h,radius,gain,threshold,linearInput=false,exposure=1){
 return bloomEmissionPixels([{data,threshold,linearInput,exposure}],w,h,radius,gain);
}
// Convert already projected uniform silhouettes to linear RGB. Foreground
// coverage attenuates lower emission in timeline order before the blur.
function uniformBloomSources(entries,w,h){
 if(!Array.isArray(entries)||entries.length<2||entries.length>4)throw Error("Invalid shared bloom group");
 const count=w*h,remaining=new Float32Array(count).fill(1),sources=[];
 for(let j=entries.length-1;j>=0;j--){
  const {alpha,plan,emission,ldr}=entries[j];
  if(alpha.length!==count)throw Error("Invalid shared emission coverage");
  if(emission){
   if(emission.width!==w||emission.height!==h||!(emission.data instanceof Float32Array)||emission.data.length!==count*4||
      !Number.isFinite(plan.threshold)||plan.threshold<0||plan.threshold>1||!(plan.exposure>1))throw Error("Invalid shared GLB emission mask");
  }else if(ldr){
   if(!(ldr instanceof Uint8ClampedArray)||ldr.length!==count*4||!Number.isFinite(plan.threshold)||plan.threshold<0||plan.threshold>1||!(plan.exposure>1))throw Error("Invalid shared particle mask");
  }else if(!Number.isFinite(plan.radiance)||plan.radiance<=0||!/^#[0-9a-f]{6}$/i.test(plan.color))throw Error("Invalid uniform emission mask");
  const rgb=emission||ldr?null:[1,3,5].map(i=>bloomLinear[parseInt(plan.color.slice(i,i+2),16)]*plan.radiance);
  const data=new Float32Array(count*4);
  for(let i=0;i<count;i++){
   const a=Number.isFinite(alpha[i])?Math.max(0,Math.min(1,alpha[i])):0,k=i*4;
   if(emission){
    // Capture alpha already includes the model's own coverage and self-depth.
    // Do not multiply it by beauty alpha a second time.
    for(let c=0;c<3;c++)data[k+c]=emission.data[k+c];
    const ma=emission.data[k+3];
    data[k+3]=(Number.isFinite(ma)?Math.max(0,Math.min(1,ma)):0)*remaining[i];
   }else if(ldr){
    for(let c=0;c<3;c++)data[k+c]=bloomLinear[ldr[k+c]];
    data[k+3]=a*remaining[i];
   }else{
    data[k]=rgb[0];data[k+1]=rgb[1];data[k+2]=rgb[2];data[k+3]=a*remaining[i];
   }
   // Even black, non-emissive geometry occludes lower-layer emission.
   remaining[i]*=1-a;
  }
  sources.push({data,linearInput:true,...(emission||ldr?{threshold:plan.threshold,exposure:plan.exposure}:{})});
 }
 return sources.reverse();
}
function paintSharedUniformBloom(target,entries,w,h){
 if(entries.length<2||entries.length>4)return false;
 const sw=entries[0].source.width,sh=entries[0].source.height,plan=entries[0].plan;
 if(sw<2||sh<2||entries.some(e=>e.source===target||e.source.width!==sw||e.source.height!==sh||
    e.plan.radius!==plan.radius||e.plan.gain!==plan.gain))return false;
 const doc=target.ownerDocument||document,scale=Math.min(1,256/Math.max(sw,sh)),mw=Math.max(1,Math.round(sw*scale)),mh=Math.max(1,Math.round(sh*scale));
 // A mismatched capture is not resampled or silently discarded.
 if(entries.some(e=>e.emission&&(e.emission.width!==mw||e.emission.height!==mh||!(e.emission.data instanceof Float32Array)||e.emission.data.length!==mw*mh*4)))return false;
 solidBloomMask??=doc.createElement("canvas");
 const masks=entries.map(e=>{
  const mask=scratch(solidBloomMask,mw,mh);mask.drawImage(e.source,0,0,mw,mh);
  const pixels=mask.getImageData(0,0,mw,mh).data,alpha=new Float32Array(mw*mh);
  for(let i=0;i<alpha.length;i++)alpha[i]=pixels[i*4+3]/255;
  return {alpha,plan:e.plan,emission:e.emission,...(e.particle?{ldr:pixels}:{})};
 });
 const pixels=bloomEmissionPixels(uniformBloomSources(masks,mw,mh),mw,mh,Math.max(1,plan.radius*Math.min(mw/w,mh/h)),plan.gain);
 const mask=scratch(solidBloomMask,mw,mh),img=mask.createImageData(mw,mh);
 img.data.set(pixels);mask.putImageData(img,0,0);
 const ctx=scratch(target,sw,sh);
 ctx.save();try{
  ctx.globalCompositeOperation="source-over";ctx.globalAlpha=1;
  ctx.drawImage(solidBloomMask,0,0,sw,sh);
  for(const e of entries)ctx.drawImage(e.source,0,0);
 }finally{ctx.restore();}
 return true;
}
// Only already projected billboard canvases with an explicit camera are
// eligible. Local 2D particle textures still use the original path.
function particleSharedScope(p,rig,scope,opacity,blocked){
 return !blocked&&scope!=null&&opacity===100&&p?.type==="minecraftBillboard"&&
  ["flame","spark","portal"].includes(p.motion)&&rig?.bloomExposure>100&&
  !rig.motionShutter&&!rig.dofBlur?scope:null;
}
function sharedParticleGroups(entries){
 const groups=[];let run=[],key=null;
 const flush=()=>{if(run.length>1)groups.push(run);run=[];key=null;};
 for(const e of [...entries].sort((a,b)=>a.order-b.order)){
  const p=e.plan,s=e.source;
  if(e.scope==null||!Number.isInteger(e.order)||e.order<1||!(p?.exposure>1)||!(p.gain>0)||!s||s.width<2||s.height<2){flush();continue;}
  const next=JSON.stringify([e.scope,p.radius,p.gain,s.width,s.height]);
  if(run.length&&(key!==next||e.order!==run.at(-1).order+1||run.length===4))flush();
  key=next;run.push(e);
 }
 flush();return groups;
}
// Inputs are unbloomed, full-frame particle canvases owned by this frame.
// Compose into a distinct scratch canvas before committing the first plane.
function paintSharedParticleGroups(entries,w,h){
 const hidden=new Set(),merged=new Set();
 for(const group of sharedParticleGroups(entries)){
  const first=group[0],target=first.source.ownerDocument.createElement("canvas");
  try{
   if(!paintSharedUniformBloom(target,group.map(e=>({...e,particle:true})),w,h))continue;
   const ctx=scratch(first.source,target.width,target.height);
   ctx.drawImage(target,0,0);
   first.source.dataset.sharedParticleBloom=group.map(e=>e.id).join(",");
   for(const e of group){merged.add(e.id);if(e!==first)hidden.add(e.id);}
  }finally{target.width=target.height=1;}
 }
 for(const e of entries)if(!merged.has(e.id))paintParticleBloom(e.source.getContext("2d"),w,h,e.plan);
 return hidden;
}
// Canvas fallback: rasterize the projected tube into a continuous mask.
let tubeSurfaceMask=null;
function paintTubeSurfaceBloom(ctx,width,height,ends,diameter,plan){
 if(!plan||!Array.isArray(ends)||ends.length!==2||!ends.every(v=>v&&[v.x,v.y,v.scale].every(Number.isFinite)&&v.scale>0)||
    ![width,height,diameter].every(v=>Number.isFinite(v)&&v>0)||!/^#[0-9a-f]{6}$/i.test(plan.color))return false;
 const scale=Math.min(1,256/Math.max(width,height)),w=Math.max(1,Math.round(width*scale)),h=Math.max(1,Math.round(height*scale));
 const doc=ctx.canvas.ownerDocument||document;
 tubeSurfaceMask??=doc.createElement("canvas");
 const mask=scratch(tubeSurfaceMask,w,h),[a,b]=ends;
 const lineWidth=diameter*(a.scale+b.scale)*.5*scale;
 mask.fillStyle=mask.strokeStyle="#fff";mask.lineWidth=lineWidth;mask.lineCap="butt";mask.beginPath();
 if(Math.hypot(a.x-b.x,a.y-b.y)*scale<.01){mask.arc(a.x*scale,a.y*scale,lineWidth/2,0,Math.PI*2);mask.fill();}
 else{mask.moveTo(a.x*scale,a.y*scale);mask.lineTo(b.x*scale,b.y*scale);mask.stroke();}
 const rgba=mask.getImageData(0,0,w,h).data,data=new Float32Array(rgba.length);
 const rgb=[1,3,5].map(i=>bloomLinear[parseInt(plan.color.slice(i,i+2),16)]*plan.radiance);
 for(let i=0;i<rgba.length;i+=4){if(!rgba[i+3])continue;data[i]=rgb[0];data[i+1]=rgb[1];data[i+2]=rgb[2];data[i+3]=rgba[i+3]/255;}
 paintLinearEmissionBloom(ctx,width,height,plan,{width:w,height:h,data});
 return true;
}
function paintLinearEmissionBloom(ctx,w,h,plan,source){
 const sw=ctx.canvas.width,sh=ctx.canvas.height,doc=ctx.canvas.ownerDocument||document,mw=source.width,mh=source.height;
 solidBloomMask??=doc.createElement("canvas");
 const mask=scratch(solidBloomMask,mw,mh),img=mask.getImageData(0,0,mw,mh);
 img.data.set(glbBloomPixels(source.data,mw,mh,Math.max(1,plan.radius*Math.min(mw/w,mh/h)),plan.gain,plan.threshold,true,plan.exposure));
 mask.putImageData(img,0,0);
 ctx.save();try{ctx.globalCompositeOperation="screen";ctx.drawImage(solidBloomMask,0,0,sw,sh);}finally{ctx.restore();}
}
function paintGlbBloom(ctx,w,h,plan,emissionSource){
 const sw=ctx.canvas.width,sh=ctx.canvas.height,doc=ctx.canvas.ownerDocument||document;
 const scale=Math.min(1,256/Math.max(emissionSource.width,emissionSource.height)),mw=Math.max(1,Math.round(emissionSource.width*scale)),mh=Math.max(1,Math.round(emissionSource.height*scale));
 solidBloomMask??=doc.createElement("canvas");
 const mask=scratch(solidBloomMask,mw,mh);mask.drawImage(emissionSource,0,0,mw,mh);
 const img=mask.getImageData(0,0,mw,mh);
 img.data.set(glbBloomPixels(img.data,mw,mh,Math.max(1,plan.radius*Math.min(mw/w,mh/h)),plan.gain,plan.threshold,false,plan.exposure));
 mask.putImageData(img,0,0);
 ctx.save();try{ctx.globalCompositeOperation="screen";ctx.drawImage(solidBloomMask,0,0,sw,sh);}finally{ctx.restore();}
}
// Same bounded RGB blur as GLB; the existing luminous particle canvas is
// sampled once before compositing into itself. No new particles or RNG calls.
function paintParticleBloom(ctx,w,h,plan){
 if(!plan)return;
 paintGlbBloom(ctx,w,h,plan,ctx.canvas);
}
function paintSolidEffects(target,source,w,h,post){
 const sw=source.width,sh=source.height,ctx=scratch(target,sw,sh);
 ctx.drawImage(source,0,0);
 const bounds=alphaBounds(ctx);if(!bounds)return;
 if(post.attached){
  const {x,y,w:bw,h:bh}=bounds,doc=target.ownerDocument||document;
  solidCrop??=doc.createElement("canvas");
  const crop=scratch(solidCrop,bw,bh);crop.drawImage(source,x,y,bw,bh,0,0,bw,bh);
  const scaleX=sw/w,scaleY=sh/h,tw=bw/scaleX,th=bh/scaleY;
  const row=attachedTexture(ctx,w,h,{source:solidCrop,sourceWidth:tw,sourceHeight:th,attached:post.attached});
  const tex=row.texture,padX=(tex.width-tw)*scaleX/2,padY=(tex.height-th)*scaleY/2;
  ctx.clearRect(0,0,sw,sh);ctx.drawImage(tex.source,x-padX,y-padY,tex.width*scaleX,tex.height*scaleY);
 }
 if(post.glint)glintAPI().paintCanvas(ctx,post.glint.value,post.glint.time,bounds);
 if(post.mask!=null){
  ctx.save();try{
   if(!post.mask.length)ctx.clearRect(0,0,sw,sh);
   else{ctx.globalCompositeOperation="destination-in";
    // Draw a full-frame alpha mask so pixels outside the path are removed.
    const doc=target.ownerDocument||document;solidMask??=doc.createElement("canvas");const mc=scratch(solidMask,sw,sh);mc.fillStyle="#fff";mc.beginPath();post.mask.forEach(([x,y],i)=>i?mc.lineTo(x*sw,y*sh):mc.moveTo(x*sw,y*sh));mc.closePath();mc.fill();ctx.drawImage(solidMask,0,0);}
  }finally{ctx.restore();}
 }
 if(post.bloom)paintCaptionBloom(ctx,w,h,post.bloom);
 if(post.modelBloom&&post.linearEmission)paintLinearEmissionBloom(ctx,w,h,post.modelBloom,post.linearEmission);
 else if(post.modelBloom&&post.emissionSource)paintGlbBloom(ctx,w,h,post.modelBloom,post.emissionSource);
}
let solidMask;
let projectedPlane;
// In Y-down camera projection, the outward-facing globe triangles
// have positive signed area. Reject back faces and degenerate poles.
function screenFrontFacing(a,b,c){
 return (b.x-a.x)*(c.y-a.y)-(b.y-a.y)*(c.x-a.x)>1e-9;
}
// Bilinear equirectangular lookup: wrap longitude, clamp latitude,
// interpolate premultiplied alpha so transparent mask edges do not fringe.
function globeSamplePixel(src,sw,sh,u,v,dst,i,wrapX=true){
 const x=wrapX?u*sw-.5:Math.max(0,Math.min(sw-1,u*sw-.5)),y=Math.max(0,Math.min(sh-1,v*sh-.5)),ix=Math.floor(x),iy=Math.floor(y),fx=x-ix,fy=y-iy;
 const x0=(ix%sw+sw)%sw,x1=wrapX?(x0+1)%sw:Math.min(sw-1,x0+1),y1=Math.min(sh-1,iy+1);
 let a=0,r=0,g=0,b=0;
 for(let j=0;j<4;j++){
  const q=((j>=2?y1:iy)*sw+(j%2?x1:x0))*4,k=(j%2?fx:1-fx)*(j>=2?fy:1-fy)*src[q+3];
  a+=k;r+=k*src[q];g+=k*src[q+1];b+=k*src[q+2];
 }
 dst[i]=a?r/a:0;dst[i+1]=a?g/a:0;dst[i+2]=a?b/a:0;dst[i+3]=a;
}
function paintGlobeInteriorPixels(src,sw,sh,dst,cw,ch,w,h,rig,basis,uv,crop=null){
 const fw=crop?.fullWidth??cw,fh=crop?.fullHeight??ch,ox=crop?.x??0,oy=crop?.y??0;
 const focal=h/(2*Math.tan(rig.fov*Math.PI/360))*rig.zoom/100;
 for(let j=0;j<ch;j++)for(let i=0;i<cw;i++){
  const x=((i+ox+.5)*w/fw-w/2)/focal,y=((j+oy+.5)*h/fh-h/2)/focal,q=uv(basis,x,y,rig.near,rig.far),at=(j*cw+i)*4;
  if(q)globeSamplePixel(src,sw,sh,q.u,q.v,dst,at);else{dst[at]=dst[at+1]=dst[at+2]=dst[at+3]=0;}
 }
}
function paintGlobeInterior(ctx,w,h,row,crop){
 const {rig,pose,viewPoint}=row.camera,tex=cameraTexture(ctx,w,h,row),cw=ctx.canvas.width,ch=ctx.canvas.height;
 if(cw*ch>16777216||tex.sw*tex.sh>16777216)throw Error("全球内面画素予算上限");
 const basis=row.curve.basis({...pose,width:tex.width,height:tex.height},rig,viewPoint);
 const source=tex.source.getContext("2d");if(!source)throw Error("全球内面の参照Canvasがありません。");
 const input=source.getImageData(0,0,tex.sw,tex.sh),doc=ctx.canvas.ownerDocument||document;
 const surface=doc.createElement("canvas");surface.width=cw;surface.height=ch;
 try{
  const out=surface.getContext("2d"),image=out.createImageData(cw,ch);
  paintGlobeInteriorPixels(input.data,tex.sw,tex.sh,image.data,cw,ch,w,h,rig,basis,row.curve.uv,crop);
  out.putImageData(image,0,0);ctx.globalAlpha=Math.min(1,row.opacity/100);ctx.drawImage(surface,0,0);
 }finally{surface.width=surface.height=1;}
}
function paintCameraRow(ctx,w,h,row,crop=null){
 if(row.curve?.mode==="globeInside"){paintGlobeInterior(ctx,w,h,row,crop);return;}
 const {rig,pose,viewPoint,surfacePoint}=row.camera,center=viewPoint(pose,rig);
 // Match the preview's center visibility rule, then clip partial polygons.
 if(center.distance<rig.near||center.distance>rig.far)return;
 const tex=cameraTexture(ctx,w,h,row),cw=ctx.canvas.width,ch=ctx.canvas.height,doc=ctx.canvas.ownerDocument||document;
 const transform=out=>{if(crop)out.translate(-crop.x,-crop.y);out.scale((crop?.fullWidth??cw)/w,(crop?.fullHeight??ch)/h);};
 const plane={...pose,width:tex.width,height:tex.height,ax:tex.ax,ay:tex.ay};
 const point=(u,v)=>{
  const p=row.curve?row.curve.point(plane,u,v,row.curve.angle):surfacePoint(plane,u,v),planes=row.camera.portalPlanes;
  return {...viewPoint(p,rig),u:u*tex.sw,v:v*tex.sh,...(planes?.length?{wx:p.x,wy:p.y,wz:p.z}:{})};
 };
 const corners=[point(0,0),point(1,0),point(1,1),point(0,1)];
 const project=p=>projectCameraPoint(p,rig,w,h);
 const side=(q,p)=>q[0]*p.wx-q[1]*p.wy+q[2]*p.wz+q[3];
 const planes=row.camera.portalPlanes||[];
 const fullyVisible=corners.every(p=>planes.every(q=>side(q,p)>=0)&&p.distance>=rig.near&&p.distance<=rig.far);
 const flat=rig.projection==="orthographic"||corners.every(p=>Math.abs(p.distance-center.distance)<=Math.abs(center.distance)*1e-8);
 if(!row.curve&&fullyVisible&&flat){
  const [a,b,,d]=corners,M=triangleTransform(a,b,d,project(a),project(b),project(d));if(!M)return;
  transform(ctx);ctx.transform(...M);ctx.globalAlpha=Math.min(1,row.opacity/100);ctx.drawImage(tex.source,0,0,tex.sw,tex.sh);return;
 }
 projectedPlane??=doc.createElement("canvas");const layer=scratch(projectedPlane,cw,ch),steps=row.curve?.rows??(rig.projection==="perspective"?8:1);
 transform(layer);
 const columns=row.curve?row.curve.steps:steps;
 const grid=Array.from({length:steps+1},(_,y)=>Array.from({length:columns+1},(_,x)=>point(x/columns,y/steps)));
 function drawTriangle(a,b,c){
  const A=project(a),B=project(b),C=project(c),M=triangleTransform(a,b,c,A,B,C);
  if(!M||![A.x,A.y,B.x,B.y,C.x,C.y].every(Number.isFinite)||row.curve?.mode==="globe"&&!screenFrontFacing(A,B,C))return;
  layer.save();try{layer.beginPath();layer.moveTo(A.x,A.y);layer.lineTo(B.x,B.y);layer.lineTo(C.x,C.y);layer.closePath();layer.clip();layer.transform(...M);layer.drawImage(tex.source,0,0,tex.sw,tex.sh);}finally{layer.restore();}
 }
 function drawPoly(poly){
  for(const q of planes)poly=TokiePortal.clip(poly,p=>side(q,p));
  const v=clipDepth(clipDepth(poly,rig.near,true),rig.far,false);
  for(let i=1;i<v.length-1;i++)drawTriangle(v[0],v[i],v[i+1]);
 }
 const polygons=[];
 for(let y=0;y<steps;y++)for(let x=0;x<columns;x++){
  const a=grid[y][x],b=grid[y][x+1],c=grid[y+1][x+1],d=grid[y+1][x],poly=[a,b,c,d];
  if(row.curve?.mode==="sphere"||row.curve?.mode==="globe")polygons.push([a,b,c],[a,c,d]);else if(row.curve)polygons.push(poly);else drawPoly(poly);
 }
 // Curved strips may overlap at oblique angles. Painter order is an
 // approximation; do not advertise a shared per-pixel scene depth buffer.
 if(row.curve){
  const depth=p=>p.reduce((s,q)=>s+q.distance,0)/p.length;
  polygons.sort((a,b)=>depth(b)-depth(a));
  for(const poly of polygons)drawPoly(poly);
 }
 ctx.globalAlpha=Math.min(1,row.opacity/100);ctx.drawImage(projectedPlane,0,0);
}
// Affine planar passes use the same camera/anchor convention as paintCameraRow.
// No feed-sized texture is needed. Source glyphs are rasterized by Canvas
// at the destination transform; raster media retain their original pixels.
function directAffineRow(row){
 if(row.curve)return false;
 const cam=row.camera;
 if(!cam)return true;
 const {rig,pose}=cam;
 return rig.projection==="orthographic"&&[rig.rotationX,rig.rotationY,pose.rx,pose.ry].every(v=>Number.isFinite(v)&&Math.abs(v%360)<1e-8)&&
  !rig.telescope&&!rig.dofBlur&&!rig.motionShutter&&!rig.bloomStrength;
}
function directPlaneTransform(ctx,w,h,row,tex){
 const {width,height,ax=.5,ay=.5}=tex;
 if(!directAffineRow(row))throw Error("直接描画の非アフィン投影");
 if(row.camera){
  const {rig,pose,viewPoint,surfacePoint}=row.camera,center=viewPoint(pose,rig);
  if(center.distance<rig.near||center.distance>rig.far)return false;
  const plane={...pose,width,height,ax,ay};
  const project=(u,v)=>projectCameraPoint(viewPoint(surfacePoint(plane,u,v),rig),rig,w,h);
  const M=triangleTransform({u:0,v:0},{u:width,v:0},{u:0,v:height},project(0,0),project(1,0),project(0,1));
  if(!M)return false;ctx.transform(...M);
 }else{
  ctx.translate(w/2+row.x,h/2+row.y);ctx.rotate((row.rotation%360)*Math.PI/180);
  ctx.scale(row.scale/100,row.scale/100);ctx.translate(-width*ax,-height*ay);
 }
 return true;
}
function directFeedEligible(rows){
 return Array.isArray(rows)&&rows.every(row=>row&&directAffineRow(row)&&row.opacity===100&&
  Number.isFinite(row.scale)&&row.scale>0&&!row.surface&&!row.texture&&!row.directScreen&&
  !row.fill&&!row.effects&&row.mask==null&&!row.attached&&!row.glintEffect&&!row.motionTrail&&!row.dofBlur&&!row.light&&!row.material&&
  (row.source||typeof row.text==="string"&&row.style&&!row.style.motion&&!row.style.glyphPhysics));
}
function paintDirectFeedContent(ctx,w,h,rows){
 if(!directFeedEligible(rows))throw Error("直接描画に未対応の素材");
 ctx.save();try{
  ctx.beginPath();ctx.rect(0,0,w,h);ctx.clip();
  ctx.globalAlpha=1;ctx.fillStyle="#000";ctx.fillRect(0,0,w,h);
  for(const row of rows){
   ctx.save();try{
    if(row.source){
     const tex=cameraTexture(ctx,w,h,row);
     if(directPlaneTransform(ctx,w,h,row,tex))ctx.drawImage(tex.source,0,0,tex.width,tex.height);
    }else captionTexture(ctx,row,tex=>directPlaneTransform(ctx,w,h,row,tex));
   }finally{ctx.restore();}
  }
 }finally{ctx.restore();}
}
// Remap vertical strips in screen-local UV space. Shared by preview and
// fixed export; integer destination edges tile the full plane without gaps.
function paintScreenWarp(ctx,source,strength,mapU,axis="x"){
 const w=source.width,h=source.height;
 if(source===ctx.canvas||!Number.isInteger(w)||!Number.isInteger(h)||w<1||h<1||ctx.canvas.width!==w||ctx.canvas.height!==h)throw Error("スクリーン歪曲の描画面が不正です。");
 if(axis!=="x"&&axis!=="y")throw Error("スクリーン歪曲の軸が不正です。");
 const length=axis==="x"?w:h,steps=Math.min(length,256);
 ctx.save();try{
  ctx.setTransform(1,0,0,1,0,0);ctx.clearRect(0,0,w,h);ctx.globalAlpha=1;ctx.globalCompositeOperation="source-over";
  let a=0,x=0;
  for(let i=1;i<=steps;i++){
   const b=Math.round(i*length/steps),next=i===steps?length:Math.round(mapU(b/length,strength)*length);
   if(next>x){
    if(axis==="x")ctx.drawImage(source,a,0,b-a,h,x,0,next-x,h);
    else ctx.drawImage(source,0,a,w,b-a,0,x,w,next-x);
   }
   a=b;x=next;
  }
 }finally{ctx.restore();}
}
// A full-frame destination-in mask preserves the feed's internal alpha
// and reveals the lower scene outside the ellipse.
function screenRadialPixels(src,dst,w,h,map){
 if(src===dst||src.length!==w*h*4||dst.length!==src.length)throw Error("スクリーン歪曲画素の寸法が不正です。");
 for(let j=0;j<h;j++)for(let i=0;i<w;i++){
  const at=(j*w+i)*4,u=(i+.5)/w,v=(j+.5)/h,q=map(u,v);
  if(q.u===u&&q.v===v){dst[at]=src[at];dst[at+1]=src[at+1];dst[at+2]=src[at+2];dst[at+3]=src[at+3];}
  else globeSamplePixel(src,w,h,q.u,q.v,dst,at,false);
 }
}
function paintScreenRadial(ctx,source,map){
 const w=source.width,h=source.height;
 if(ctx.canvas===source||ctx.canvas.width!==w||ctx.canvas.height!==h)throw Error("スクリーン歪曲Canvas寸法不一致");
 const src=source.getContext("2d").getImageData(0,0,w,h),out=ctx.createImageData(w,h);
 screenRadialPixels(src.data,out.data,w,h,map);ctx.putImageData(out,0,0);
}
function maskScreenEllipse(ctx){
 const {width:w,height:h}=ctx.canvas;
 if(!Number.isInteger(w)||!Number.isInteger(h)||w<1||h<1)throw Error("スクリーン形状の描画面が不正です。");
 ctx.save();try{
  ctx.setTransform(1,0,0,1,0,0);ctx.globalAlpha=1;
  ctx.globalCompositeOperation="destination-in";ctx.fillStyle="#fff";
  ctx.beginPath();ctx.ellipse(w/2,h/2,w/2,h/2,0,0,Math.PI*2);ctx.fill();
 }finally{ctx.restore();}
}
function paintDirectFeed(ctx,w,h,rows,crop=null){
 ctx.save();try{
  ctx.setTransform(1,0,0,1,0,0);ctx.clearRect(0,0,ctx.canvas.width,ctx.canvas.height);
  if(crop)ctx.translate(-crop.x,-crop.y);
  ctx.scale((crop?.fullWidth??ctx.canvas.width)/w,(crop?.fullHeight??ctx.canvas.height)/h);
  paintDirectFeedContent(ctx,w,h,rows);
 }finally{ctx.restore();}
}
function paintDirectScreen(ctx,w,h,row,crop=null){
 const {width,height,rows}=row.directScreen;
 if(row.opacity!==100)throw Error("透明スクリーンはバッファ描画専用");
 if(crop)ctx.translate(-crop.x,-crop.y);
 ctx.scale((crop?.fullWidth??ctx.canvas.width)/w,(crop?.fullHeight??ctx.canvas.height)/h);
 if(!directPlaneTransform(ctx,w,h,row,{width,height}))return;
 ctx.scale(width/w,height/h);
 paintDirectFeedContent(ctx,w,h,rows);
}
function paintCurvedScreen(ctx,w,h,row){
 if(!row.curve||!row.camera)throw Error("曲面スクリーンのカメラがありません。");
 ctx.save();try{
  ctx.setTransform(1,0,0,1,0,0);ctx.clearRect(0,0,ctx.canvas.width,ctx.canvas.height);
  if(row.opacity>0&&row.scale>0)paintCameraRow(ctx,w,h,row);
 }finally{ctx.restore();}
}
function paintRow(ctx,w,h,row,crop=null){
  ctx.save();try{
   if(row.directScreen){paintDirectScreen(ctx,w,h,row,crop);return;}
   if(row.fill){ctx.globalAlpha=Math.min(1,row.opacity/100);ctx.fillStyle=row.fill;ctx.fillRect(0,0,ctx.canvas.width,ctx.canvas.height);return;}
   if(row.portalCrop){
    ctx.globalAlpha=Math.min(1,row.opacity/100);
    ctx.drawImage(row.surface,row.portalCrop.x-(crop?.x??0),row.portalCrop.y-(crop?.y??0));return;
   }
   if(row.surface){ctx.globalAlpha=Math.min(1,row.opacity/100);ctx.drawImage(row.surface,0,0,ctx.canvas.width,ctx.canvas.height);return;}
   if(row.camera){paintCameraRow(ctx,w,h,row,crop);return;}
   if(crop)ctx.translate(-crop.x,-crop.y);
   ctx.scale((crop?.fullWidth??ctx.canvas.width)/w,(crop?.fullHeight??ctx.canvas.height)/h);ctx.translate(w/2+row.x,h/2+row.y);ctx.rotate((row.rotation%360)*Math.PI/180);ctx.scale(row.scale/100,row.scale/100);ctx.globalAlpha=Math.min(1,row.opacity/100);
   if(row.texture){const tex=row.texture;ctx.drawImage(tex.source,-tex.width*tex.ax,-tex.height*tex.ay,tex.width,tex.height);}
   else if(row.source){
    const sw=row.source.videoWidth||row.source.naturalWidth||row.source.width,sh=row.source.videoHeight||row.source.naturalHeight||row.source.height;if(!sw||!sh)throw Error("素材の描画準備ができていません。");
    const fit=Math.min(w/sw,h/sh),dw=row.sourceWidth??sw*fit,dh=row.sourceHeight??sh*fit;ctx.drawImage(row.source,-dw/2,-dh/2,dw,dh);
   }else if(row.text!==undefined){
    const tex=captionTexture(ctx,row);ctx.drawImage(tex.source,-tex.width*tex.ax,-tex.height*tex.ay,tex.width,tex.height);
   }
  }finally{ctx.restore();}
}
// A captured solid already uses the same cropped projection, so its
// surface is drawn one-to-one. Planar rows use virtual full-frame coordinates.
function paintScreenRows(ctx,w,h,rows,crop=null){
 if(!crop)return paint(ctx,w,h,rows);
 if(crop.width!==ctx.canvas.width||crop.height!==ctx.canvas.height)throw Error("スクリーンクロップ寸法不一致");
 ctx.setTransform(1,0,0,1,0,0);ctx.fillStyle="#000";ctx.fillRect(0,0,ctx.canvas.width,ctx.canvas.height);
 for(const row of rows){
  if(row.opacity<=0||row.scale<=0)continue;
  if(row.effects||row.mask!=null||row.attached||row.glintEffect||row.motionTrail)throw Error("スクリーンクロップの未対応描画行");
  if(row.dofBlur>0){
   const doc=ctx.canvas.ownerDocument||document;
   dofCanvas??=doc.createElement("canvas");
   const layer=scratch(dofCanvas,crop.width,crop.height),plain={...row,dofBlur:0};
   if(row.light||row.material)paintLit(layer,w,h,plain,crop);else paintRow(layer,w,h,plain,crop);
   ctx.save();try{
    if(!("filter" in ctx))throw Error("Canvasのぼかし機能が利用できません。");
    ctx.filter="blur("+(row.dofBlur*crop.fullWidth/w)+"px)";ctx.drawImage(dofCanvas,0,0);
   }finally{ctx.restore();}
  }else if(row.light||row.material)paintLit(ctx,w,h,row,crop);else paintRow(ctx,w,h,row,crop);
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
    const t=Math.max(0,Math.min(el.duration-.001,item.offset+(item.hold?0:Math.max(0,start-item.start))));if(!Number.isFinite(t))throw Error("素材の時間が不正です。");
    if(Math.abs(el.currentTime-t)>.01){el.currentTime=t;await waitMedia(el,"seeked",signal,()=>!el.seeking);}
    await waitMedia(el,"loadeddata",signal,()=>el.readyState>=2);
   }
  }
  return entries;
 }catch(e){dispose(entries);throw e;}
}
function dispose(entries){for(const {el,source,gain,pan} of entries?.values()||[]){if(el.tagName!=="IMG"){el.pause();for(const node of [source,gain,pan])try{node?.disconnect();}catch{}el.removeAttribute("src");el.load();}else el.removeAttribute("src");}}
async function seekVideos(entries,at,levels,signal){
 await Promise.all(Array.from(entries).filter(([id,e])=>e.item.kind==="video"&&levels.has(id)).map(async ([id,{el,item}])=>{
  if(signal?.aborted)throw signal.reason;
  el.pause();el.muted=true;
  const target=Math.max(0,Math.min(el.duration-.000001,item.offset+(item.hold?0:at-item.start)));
  if(!Number.isFinite(target))throw Error("動画素材の時間が不正です。");
  if(el.seeking||Math.abs(el.currentTime-target)>.000001){
   el.currentTime=target;await waitMedia(el,"seeked",signal,()=>!el.seeking);
  }
  await waitMedia(el,"loadeddata",signal,()=>el.readyState>=2);
  if(signal?.aborted)throw signal.reason;
 }));
}
function sync(entries,at,levels,onError){
 for(const [id,e] of entries){if(e.item.kind==="image")continue;const active=levels.has(id);
  if(!active){if(e.gain)e.gain.gain.value=0;if(e.playing)e.el.pause();e.playing=false;continue;}
  const {level,pan}=levels.get(id);if(e.gain)e.gain.gain.value=level;if(e.pan)e.pan.pan.value=pan;
  const time=e.item.offset+at-e.item.start;if(!e.el.seeking&&Math.abs(e.el.currentTime-time)>.25)e.el.currentTime=Math.max(0,Math.min(e.el.duration-.001,time));
  if(!e.playing){e.playing=true;try{e.pending=Promise.resolve(e.el.play()).catch(error=>onError(Error("素材再生失敗: "+(error.message||error))));}catch(error){onError(error);}}
 }
}
return Object.freeze({supported,size,solidRows,modulatePixels,localExposurePose,unsupportedReason,lightScreenSurface,captionLayout,glyph2DReason,glyph2DLayout,glyph2DPlan,glyph2DFrame,glyph2DTexture,projectCameraPoint,clipDepth,triangleTransform,paint,alphaBounds,bloomBlur,accumulateBloomSources,bloomEmissionPixels,analyticBloomPixels,paintAnalyticBloom,paintTubeSurfaceBloom,uniformBloomSources,paintSharedUniformBloom,particleSharedScope,sharedParticleGroups,paintSharedParticleGroups,glbBloomPixels,paintParticleBloom,paintSolidEffects,prepare,dispose,sync,seekVideos,MAX_SECONDS,MAX_EDGE,MAX_FPS,MAX_MEDIA,paintScreenRows,paintCurvedScreen,screenFrontFacing,globeSamplePixel,paintGlobeInteriorPixels,directAffineRow,directFeedEligible,paintScreenWarp,screenRadialPixels,paintScreenRadial,maskScreenEllipse,paintDirectFeed});})();
if(typeof module!=="undefined"&&module.exports)module.exports=TokieMobileExport;
