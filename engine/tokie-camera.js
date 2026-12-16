/* Camera helpers: static bake, independent framing, keyframes and planar perspective. */
const TokieCamera=(()=>{
"use strict";
const limits=Object.freeze({x:[-1000000000000,1000000000000],y:[-1000000000000,1000000000000],z:[-1000000000000,1000000000000],roll:[-1000000000000,1000000000000]});
const objectLimits={x:[-1000000000000,1000000000000],y:[-1000000000000,1000000000000],z:[-1000000000000,1000000000000],rotation:[-1000000000000,1000000000000]};
function checked(n,key,range){if(typeof n!=="number"||!Number.isFinite(n)||n<range[0]||n>range[1])throw Error(key+" は "+range.join("〜")+" の数値を指定してください。");return n;}
function normalize(camera){return Object.fromEntries(Object.entries(limits).map(([k,range])=>[k,checked(camera[k],k,range)]));}
const round=n=>Math.round(n*1000000)/1000000||0;
function transform(p,camera){
 const c=normalize(camera),a=-(c.roll%360)*Math.PI/180,cos=Math.cos(a),sin=Math.sin(a);
 const x=checked(p.x,"元のX",objectLimits.x)-c.x,y=checked(p.y,"元のY",objectLimits.y)-c.y;
 const out={x:round(x*cos-y*sin),y:round(x*sin+y*cos),z:round(checked(p.z,"元のZ",objectLimits.z)-c.z),rotation:checked(p.rotation,"元の回転",objectLimits.rotation)};
 if(c.roll)out.rotation=round(out.rotation-c.roll);
 for(const [k,v] of Object.entries(out))checked(v,k,objectLimits[k]);
 return out;
}
function plan(items,camera){
 const c=normalize(camera);
 if(!Object.values(c).some(Boolean))throw Error("カメラの移動・回転を指定してください。");
 const visual=items.filter(x=>x.kind!=="audio");
 if(!visual.length||visual.length>200)throw Error("対象は1〜200件の映像アイテムです。");
 const commands=[],seen=new Set();
 for(const item of visual){
  const id=item.id,p=item.props||{};
  if(!Number.isSafeInteger(id)||id<1||seen.has(id))throw Error("アイテムIDが不正です。");seen.add(id);
  if(!["text","image","video"].includes(item.kind)||item.voice||item.portrait||item.locked||item.grouped||item.animated||item.effects||(item.kind==="text"&&p.basePoint!=="CenterCenter"))throw Error("#"+id+" は静的カメラの対象外です（ロック・グループ・アニメーション・エフェクト・立ち絵・中心以外の字幕等）。");
  let next;try{next=transform(p,c);}catch(e){throw Error("#"+id+": "+e.message);}
  commands.push({match:{id},set:{props:next}});
 }
 return commands;
}
const frameLimits=Object.freeze({x:[-1000000000000,1000000000000],y:[-1000000000000,1000000000000],zoom:[10,400],roll:[-1000000000000,1000000000000]});
function defaultFrame(){return {x:0,y:0,zoom:100,roll:0};}
function frame(v){if(!v||typeof v!=="object"||Array.isArray(v)||Object.keys(v).length!==4||Object.keys(v).some(k=>!Object.hasOwn(frameLimits,k)))throw Error("カメラ設定が不正です。");return Object.fromEntries(Object.entries(frameLimits).map(([k,a])=>[k,checked(v[k],k,a)]));}
function frameActive(value){const v=frame(value);return v.x!==0||v.y!==0||v.zoom!==100||v.roll!==0;}
function frameTransform(value,w,h){const v=frame(value);if(!Number.isFinite(w)||w<=0||!Number.isFinite(h)||h<=0)throw Error("画面サイズが不正です。");return frameActive(v)?"scale("+(v.zoom/100)+") rotate("+(-(v.roll%360))+"deg) translate("+(-v.x/w*100)+"%,"+(-v.y/h*100)+"%)":"none";}
const keyEasings=Object.freeze(["linear","smooth","hold"]);
function readKeys(rows,readFrame){
 if(!Array.isArray(rows)||rows.length>128)throw Error("カメラキーフレームは128件以内です。");
 let prev=-1;return rows.map(k=>{if(!k||typeof k!=="object"||Array.isArray(k)||Object.keys(k).length!==3||Object.keys(k).some(x=>!["time","frame","ease"].includes(x))||!keyEasings.includes(k.ease))throw Error("キーフレーム形式が不正です。");const time=checked(k.time,"時間",[0,14400]);if(time<=prev)throw Error("時間は重複なしの昇順です。");prev=time;return {time,frame:readFrame(k.frame),ease:k.ease};});
}
function keyframes(rows){return readKeys(rows,frame);}
function sampleKeys(base,keys,time,readFrame,ranges){
 if(!Number.isFinite(time))throw Error("カメラ評価時刻が不正です。");
 if(!keys.length)return readFrame(base);
 if(time<=keys[0].time)return readFrame(keys[0].frame);
 if(time>=keys.at(-1).time)return readFrame(keys.at(-1).frame);
 let lo=0,hi=keys.length-1;
 while(hi-lo>1){const mid=(lo+hi)>>>1;if(keys[mid].time<=time)lo=mid;else hi=mid;}
 const a=keys[lo],b=keys[hi];if(time===a.time||a.ease==="hold")return readFrame(a.frame);
 let u=Math.max(0,Math.min(1,(time-a.time)/(b.time-a.time)));
 if(a.ease==="smooth")u=u*u*(3-2*u);
 const result=readFrame(a.frame);
 for(const [k,[min,max]] of Object.entries(ranges))result[k]=Math.max(min,Math.min(max,a.frame[k]+(b.frame[k]-a.frame[k])*u));
 return result;
}
function sample(base,keys,time){return sampleKeys(base,keys,time,frame,frameLimits);}
function putKey(rows,key){const next=keyframes([key])[0];return keyframes([...keyframes(rows).filter(k=>k.time!==next.time),next].sort((a,b)=>a.time-b.time));}
function defaultView(){return {enabled:false,yaw:0,pitch:0,fov:30};}
function view(v){
 if(!v||typeof v!=="object"||Array.isArray(v)||Object.keys(v).length!==4||Object.keys(v).some(k=>!["enabled","yaw","pitch","fov"].includes(k))||typeof v.enabled!=="boolean")throw Error("3D視点の設定が不正です。");
 return {enabled:v.enabled,yaw:checked(v.yaw,"Yaw",[-30,30]),pitch:checked(v.pitch,"Pitch",[-30,30]),fov:checked(v.fov,"FOV",[15,90])};
}
function focal(width){if(!Number.isFinite(width)||width<=0)throw Error("画面幅が不正です。");return Math.max(2000,2*width);}
function viewPoint(point,rig,width){
 const v=view(rig),f=focal(width),z=point.z,x=point.x,y=point.y;
 if(![x,y,z,point.z].every(Number.isFinite))throw Error("3D座標が不正です。");
 if(!v.enabled)return {x,y,z,distance:f-z};
 const a=-v.yaw*Math.PI/180,d=-v.pitch*Math.PI/180,dx=x*Math.cos(a)+(z-f)*Math.sin(a),dz=-x*Math.sin(a)+(z-f)*Math.cos(a),dy=y*Math.cos(d)-dz*Math.sin(d),q=y*Math.sin(d)+dz*Math.cos(d);
 return {x:dx,y:dy,z:f+q,distance:-q};
}
function viewTransform(point,rig,ax,ay,width){
 const v=view(rig),f=focal(width),u=100/width,px=n=>(n*u)+"cqw";
 if(!v.enabled)throw Error("3D視点が無効です。");
 const gain=width/(2*Math.tan(v.fov*Math.PI/360))/f;
 return "translate("+(-ax)+"%,"+(-ay)+"%) perspective("+px(f)+") scale("+gain+") translateZ("+px(f)+") rotateX("+(-v.pitch)+"deg) rotateY("+(-v.yaw)+"deg) translateZ("+px(-f)+") translate3d("+px(point.x)+","+px(point.y)+","+px(point.z)+") rotateZ("+(point.rz%360)+"deg) rotateY("+(point.ry%360)+"deg) rotateX("+(point.rx%360)+"deg) scale("+point.scale+")";
}
const effectNames=Object.freeze({shake:"カメラシェイク",quake:"地震",handheld:"手持ちカメラ",impact:"衝撃",pulse:"ズームパルス",sway:"スウェイ"});
const effectLimits=Object.freeze({start:[0,14400],duration:[.001,14400],x:[0,1000],y:[0,1000],roll:[0,45],zoom:[0,100],frequency:[.1,30],fadeIn:[0,14400],fadeOut:[0,14400],seed:[0,2147483647]});
function effect(v){
 const fields=["type","enabled",...Object.keys(effectLimits)];
 if(!v||typeof v!=="object"||Array.isArray(v)||Object.keys(v).length!==fields.length||Object.keys(v).some(k=>!fields.includes(k))||!Object.hasOwn(effectNames,v.type)||typeof v.enabled!=="boolean")throw Error("カメラエフェクト形式が不正です。");
 const out={type:v.type,enabled:v.enabled,...Object.fromEntries(Object.entries(effectLimits).map(([k,range])=>[k,checked(v[k],k,range)]))};
 if(!Number.isInteger(out.seed)||out.start+out.duration>14400+1e-8||out.fadeIn+out.fadeOut>out.duration+1e-8)throw Error("カメラエフェクトの時間またはシードが不正です。");
 return out;
}
function effects(rows){if(!Array.isArray(rows)||rows.length>64)throw Error("カメラエフェクトは64件以内です。");return rows.map(effect);}
function effectPreset(type,start=0){
 const values={shake:[40,30,2,3,8,2],quake:[80,100,4,5,6,3],handheld:[14,10,1.5,1,1.2,5],impact:[120,80,5,8,10,.6],pulse:[0,0,0,12,1.5,3],sway:[28,6,4,0,.6,4]};
 if(!Object.hasOwn(values,type))throw Error("未対応のカメラエフェクト");
 const [x,y,roll,zoom,frequency,duration]=values[type],d=Math.min(duration,14400-start);
 return effect({type,enabled:true,start,duration:d,x,y,roll,zoom,frequency,fadeIn:type==="impact"?0:Math.min(.2,d/4),fadeOut:Math.min(.3,d/4),seed:1});
}
function hash(seed,i,channel){
 let n=(seed^Math.imul(i,0x9e3779b1)^Math.imul(channel+1,0x85ebca6b))|0;
 n=Math.imul(n^(n>>>16),0x7feb352d);n=Math.imul(n^(n>>>15),0x846ca68b);return ((n^(n>>>16))>>>0)/4294967295*2-1;
}
function noise(seed,t,channel){const i=Math.floor(t),u=t-i,q=u*u*(3-2*u),a=hash(seed,i,channel);return a+(hash(seed,i+1,channel)-a)*q;}
function effectOffset(v,time){
 const zero={x:0,y:0,roll:0,zoom:0},t=time-v.start;
 if(!v.enabled||t<0||t>=v.duration)return zero;
 let gain=Math.min(1,v.fadeIn?t/v.fadeIn:1,v.fadeOut?(v.duration-t)/v.fadeOut:1);
 if(v.type==="impact")gain*=Math.exp(-5*t/v.duration);
 const phase=t*v.frequency,angle=phase*2*Math.PI;
 let x=noise(v.seed,phase,0),y=noise(v.seed,phase,1),roll=noise(v.seed,phase,2),zoom=noise(v.seed,phase,3);
 if(v.type==="quake"){x=.65*x+.35*Math.sin(angle);y=.65*y+.35*Math.cos(angle);}
 if(v.type==="pulse"){x=y=roll=0;zoom=(1-Math.cos(angle))/2;}
 if(v.type==="sway"){x=Math.sin(angle);y=Math.sin(angle*.5);roll=Math.sin(angle);zoom=0;}
 return {x:x*v.x*gain||0,y:y*v.y*gain||0,roll:roll*v.roll*gain||0,zoom:zoom*v.zoom*gain||0};
}
function compositeEffects(base,rows,time){
 const v=frame(base);if(!Number.isFinite(time))throw Error("カメラ評価時刻が不正です。");
 for(const row of rows){const delta=effectOffset(row,time);for(const k of Object.keys(frameLimits))v[k]+=delta[k];}
 for(const [k,[min,max]] of Object.entries(frameLimits))v[k]=Math.max(min,Math.min(max,v[k]));
 return v;
}
// Assign overlapping intervals to separate rows without changing effect order or data.
function effectLanes(rows){
 const ordered=effects(rows).map((v,index)=>({index,start:v.start,end:v.start+v.duration})).sort((a,b)=>a.start-b.start||a.index-b.index);
 const ends=[],out=[];
 for(const v of ordered){let lane=ends.findIndex(end=>end<=v.start);if(lane<0)lane=ends.length;ends[lane]=v.end;out.push({...v,lane});}
 return out;
}
// Unified camera foundation. Unified world coordinates: +X right, +Y up, +Z towards viewer.
// The existing renderer remains unchanged until normal camera items and legacy migration are integrated.
function fixedCamera(width,height){
 if(![width,height].every(n=>Number.isFinite(n)&&n>0))throw Error("画面サイズが不正です。");
 return {projection:"orthographic",x:0,y:0,z:2000,rotationX:0,rotationY:0,rotationZ:0,
  left:-width/2,right:width/2,top:height/2,bottom:-height/2,near:1,far:10000};
}
function finitePoint(p){
 if(!p||![p.x,p.y,p.z].every(Number.isFinite))throw Error("3D座標が不正です。");
 return p;
}
function fixedProjectPoint(point,width,height){
 const c=fixedCamera(width,height),p=finitePoint(point),distance=c.z-p.z;
 return {x:width/2+p.x,y:height/2-p.y,distance,visible:distance>=c.near&&distance<=c.far&&Math.abs(p.x)<=width/2&&Math.abs(p.y)<=height/2};
}
// Legacy Y-down / CSS boundary only. Unified world and Three.js both use Y-up.
function reflectY(point){const p=finitePoint(point);return {x:p.x,y:-p.y||0,z:p.z};}
// For the same Euler multiplication order, reflection reverses X and Z axial rotations.
function reflectYRotation(rotation){
 const r=finitePoint(rotation);return {x:-r.x||0,y:r.y,z:-r.z||0};
}
// Return eligible cameras only; overlapping-camera priority is intentionally not chosen yet.
function scopedCameraCandidates(items,targetLayer,time,isHidden=()=>false){
 if(!Number.isInteger(targetLayer)||!Number.isFinite(time))throw Error("カメラ評価条件が不正です。");
 return items.filter(c=>c.kind==="camera"&&Number.isInteger(c.layer)&&c.layer>targetLayer&&
  Number.isFinite(c.start)&&Number.isFinite(c.length)&&c.length>0&&time>=c.start&&time<c.start+c.length&&
  c.props?.visible!==false&&!isHidden(c.layer));
}
const itemLimits=Object.freeze({x:[-1000000000000,1000000000000],y:[-1000000000000,1000000000000],z:[-1000000000000,1000000000000],rotationX:[-1000000000000,1000000000000],rotationY:[-1000000000000,1000000000000],rotationZ:[-1000000000000,1000000000000],zoom:[10,400],fov:[15,90],near:[0.01,1000000000000],far:[0.02,1000000000000],focusDistance:[0,1000000000000],focusRange:[0,1000000000000],dofBlur:[0,50],motionShutter:[0,360],motionSamples:[2,8],motionMax:[0,100],bloomStrength:[0,400],bloomRadius:[4,400],bloomThreshold:[0,100],bloomExposure:[100,1600]});
function defaultItem(){return {projection:"orthographic",x:0,y:0,z:2000,rotationX:0,rotationY:0,rotationZ:0,zoom:100,fov:45,near:1,far:10000,focusDistance:2000,focusRange:500,dofBlur:0,motionShutter:0,motionSamples:5,motionMax:80,bloomStrength:0,bloomRadius:96,bloomThreshold:25,bloomExposure:100};}
// Project-height calibration: at world Z=0, one world unit is one output pixel.
function projectItem(height,projection="perspective"){
 if(!Number.isFinite(height)||height<=0||!["orthographic","perspective"].includes(projection))throw Error("画面サイズまたは投影方式が不正です。");
 const item=defaultItem();
 if(projection==="orthographic")return item;
 const z=height/(2*Math.tan(item.fov*Math.PI/360));
 return {...item,projection,z,focusDistance:z,near:Math.min(item.near,z/2),far:Math.max(item.far,z+8000)};
}
const compressedRenderItems=new WeakSet();
const telescopeTargets=Object.freeze({sun:"太陽",mercury:"水星",venus:"金星",earth:"地球（月付近から）",moon:"月",mars:"火星",jupiter:"木星",saturn:"土星",uranus:"天王星",neptune:"海王星"});
function telescopeSettings(v){
 if(!v||typeof v!=="object"||Array.isArray(v)||Object.keys(v).some(k=>!["target","mode","fov"].includes(k))||!Object.hasOwn(telescopeTargets,v.target)||!["ground","space"].includes(v.mode))throw Error("望遠鏡設定が不正です。");
 // Zero is auto-fit; manual angles remain independent of normal camera FOV.
 const fov=checked(v.fov,"望遠鏡FOV",[0,10]);
 if(fov!==0&&fov<.001)throw Error("望遠鏡FOVは0（自動）または0.001〜10°です。");
 if(v.target==="earth"&&v.mode!=="space")throw Error("地球は宇宙観察で選択してください。");
 return {target:v.target,mode:v.mode,fov};
}
function itemPose(v){
 if(v&&compressedRenderItems.has(v))return v;
 if(!v||typeof v!=="object"||Array.isArray(v)||!["orthographic","perspective"].includes(v.projection)||Object.keys(v).some(k=>k!=="projection"&&k!=="telescope"&&!Object.hasOwn(itemLimits,k)))throw Error("カメラアイテム設定が不正です。");
 const result={projection:v.projection};
 const defaults={near:1,far:10000,focusDistance:2000,focusRange:500,dofBlur:0,motionShutter:0,motionSamples:5,motionMax:80,bloomStrength:0,bloomRadius:96,bloomThreshold:25,bloomExposure:100};
 for(const [key,range] of Object.entries(itemLimits)){
  const value=Object.hasOwn(v,key)?v[key]:defaults[key];
  result[key]=checked(value,key,range);
 }
 if(result.near>=result.far)throw Error("Near は Far より小さくしてください。");
 if(v.telescope!==undefined)result.telescope=telescopeSettings(v.telescope);
 return result;
}
function compressedRenderItem(raw,factor){
 const p=itemPose(raw);
 if(!Number.isFinite(factor)||factor<1)throw Error("圧縮率不正");
 const next={...p,x:p.x/factor,y:p.y/factor,z:p.z/factor,near:p.near/factor,far:p.far/factor,focusDistance:p.focusDistance/factor,focusRange:p.focusRange/factor,zoom:p.projection==="orthographic"?p.zoom*factor:p.zoom};
 if(!Object.keys(itemLimits).every(k=>Number.isFinite(next[k]))||next.near<=0||next.far<=next.near||next.zoom<=0)throw Error("圧縮カメラの描画範囲が不正です。");
 Object.freeze(next);compressedRenderItems.add(next);return next;
}
function isCompressedRenderItem(v){return !!v&&compressedRenderItems.has(v);}
function cameraItem(v){
 if(!v||!Object.hasOwn(v,"keys"))return itemPose(v);
 const {keys,...pose}=v;
 return {...itemPose(pose),keys:readKeys(keys,itemPose)};
}
function sampleItem(settings,time){
 const {keys=[],...pose}=settings;
 return sampleKeys(pose,keys,time,itemPose,itemLimits);
}
// Temporary deterministic overlap rule: closest eligible layer, then largest item ID.
function itemFor(items,targetLayer,time,isHidden){
 return scopedCameraCandidates(items,targetLayer,time,isHidden).sort((a,b)=>a.layer-b.layer||b.id-a.id)[0]||null;
}
// Convert camera pose into legacy CSS screen coordinates. Input visual points are still legacy Y-down.
function itemViewPoint(point,value){
 const p=finitePoint(point),c=itemPose(value),r=reflectYRotation({x:c.rotationX,y:c.rotationY,z:c.rotationZ}),rad=Math.PI/180;
 const x=p.x-c.x,y=p.y+c.y,z=p.z-c.z;
 const a=-(r.z%360)*rad,b=-(r.y%360)*rad,d=-(r.x%360)*rad;
 const x1=x*Math.cos(a)-y*Math.sin(a),y1=x*Math.sin(a)+y*Math.cos(a);
 const x2=x1*Math.cos(b)+z*Math.sin(b),z2=-x1*Math.sin(b)+z*Math.cos(b);
 return {x:x2,y:y1*Math.cos(d)-z2*Math.sin(d),distance:-(y1*Math.sin(d)+z2*Math.cos(d))};
}
function itemTransform(point,value,ax,ay,width,height){
 const c=itemPose(value);fixedCamera(width,height);finitePoint(point);
 if(![point.rx,point.ry,point.rz,point.scale,ax,ay].every(Number.isFinite))throw Error("素材変形が不正です。");
 const px=n=>n*100/width+"cqw",r=reflectYRotation({x:c.rotationX,y:c.rotationY,z:c.rotationZ}),f=height/(2*Math.tan(c.fov*Math.PI/360));
 return "translate("+(-ax)+"%,"+(-ay)+"%) scale("+c.zoom/100+") "+
 (c.projection==="perspective"?"perspective("+px(f)+") translateZ("+px(f)+") ":"")+
 "rotateX("+(-(r.x%360))+"deg) rotateY("+(-(r.y%360))+"deg) rotateZ("+(-(r.z%360))+"deg) translate3d("+px(-c.x)+","+px(c.y)+","+px(-c.z)+") "+
 "translate3d("+px(point.x)+","+px(point.y)+","+px(point.z)+") rotateZ("+(point.rz%360)+"deg) rotateY("+(point.ry%360)+"deg) rotateX("+(point.rx%360)+"deg) scale("+point.scale+")";
}
// Unified-world pose boundary: CSS still consumes legacy Y-down planar transforms.
function reflectPose(p){
 const pos=reflectY(p),rot=reflectYRotation({x:p.rx,y:p.ry,z:p.rz});
 if(!Number.isFinite(p.scale))throw Error("素材変形が不正です。");
 return {...pos,rx:rot.x,ry:rot.y,rz:rot.z,scale:p.scale};
}
function depthOfField(distance,rig){
 const strength=rig.dofBlur??0;if(!Number.isFinite(distance)||distance<=0||!Number.isFinite(strength)||strength<=0)return 0;
 const focus=rig.focusDistance??2000,range=rig.focusRange??500,half=range/2;
 const u=Math.min(1,Math.max(0,(Math.abs(distance-focus)-half)/Math.max(1e-12,half)));
 return strength*u*u*(3-2*u);
}
// Screen-space temporal approximation: sample translations, and estimate
// rotational / zoom blur from projected reference axes, not previous frames.
function motionTrail(samples,max){
 if(!Array.isArray(samples)||samples.length<2||!Number.isFinite(max)||max<=0)return null;
 const valid=s=>s&&[s.center,...s.axes].every(p=>Array.isArray(p)&&p.length===2&&p.every(Number.isFinite));
 const current=samples[0];if(!valid(current))return null;
 const limit=(x,y)=>{const l=Math.hypot(x,y),k=l>max?max/l:1;return [x*k,y*k];};
 let spread=0;
 const offsets=samples.filter(valid).map(s=>{
  const dx=s.center[0]-current.center[0],dy=s.center[1]-current.center[1];
  for(let i=0;i<current.axes.length;i++)spread=Math.max(spread,Math.hypot(s.axes[i][0]-current.axes[i][0]-dx,s.axes[i][1]-current.axes[i][1]-dy)*.35);
  return limit(dx,dy);
 });
 spread=Math.min(max,spread);
 if(offsets.length<2||Math.max(spread,...offsets.map(p=>Math.hypot(...p)))<.1)return null;
 return {offsets,spread};
}
function localMotionTrail(trail,sample,radius,max=200){
 if(!trail||!sample||!(radius>0))return null;
 const [cx,cy]=sample.center,[u,v]=sample.axes;
 const a=(u[0]-cx)/radius,b=(v[0]-cx)/radius,c=(u[1]-cy)/radius,d=(v[1]-cy)/radius,det=a*d-b*c,gain=Math.max(.01,Math.hypot(a,c),Math.hypot(b,d));
 const bound=x=>Math.min(max,Math.max(-max,x));
 if(!Number.isFinite(det)||Math.abs(det)<1e-6)return {offsets:[[0,0]],spread:Math.min(max,Math.max(trail.spread,...trail.offsets.map(p=>Math.hypot(...p)))/gain)};
 return {offsets:trail.offsets.map(([x,y])=>[bound((d*x-b*y)/det),bound((-c*x+a*y)/det)]),spread:Math.min(max,trail.spread/gain)};
}
function worldItemViewPoint(point,value){return reflectYView(itemViewPoint(reflectY(point),value));}
function reflectYView(p){return {x:p.x,y:-p.y||0,distance:p.distance};}
function worldItemTransform(p,value,ax,ay,width,height){return itemTransform(reflectPose(p),value,ax,ay,width,height);}
// Inspector values use the same reversible reflection as world poses.
function inspectorValue(key,value,world){return world&&["y","rotationX","rotation"].includes(key)?(value===0?0:-value):value;}
// Explicit coordinate tag for external edit commands. Untagged commands remain legacy.
function worldEditCommand(command){
 if(!command||typeof command!=="object"||Array.isArray(command)||!Object.hasOwn(command,"coordinateSystem"))return command;
 if(!["y-up","legacy"].includes(command.coordinateSystem))throw Error("coordinateSystem は y-up / legacy です。");
 const {coordinateSystem,...next}=command;
 if(coordinateSystem==="legacy")return next;
 const object=v=>v&&typeof v==="object"&&!Array.isArray(v);
 if(!object(next.set)||Object.keys(next).some(k=>!["match","set"].includes(k)))throw Error("y-up は match/set 編集専用です。");
 const set={...next.set};
 if(Object.keys(set).some(k=>!["props","animation"].includes(k)))throw Error("y-up は props / animation の変更専用です。");
 const fields=["y","rotationX","rotation"],flip=v=>{
  if(typeof v!=="number"||!Number.isFinite(v))throw Error("座標は有限の数値にしてください。");
  return v===0?0:-v;
 };
 if(object(set.props)){set.props={...set.props};for(const k of fields)if(Object.hasOwn(set.props,k))set.props[k]=flip(set.props[k]);}
 if(object(set.animation)){
  set.animation={...set.animation};
  for(const k of fields){
   if(!Object.hasOwn(set.animation,k)||set.animation[k]===null)continue;
   const t=set.animation[k];if(!object(t))throw Error("animation の形式が不正です。");
   if(["wave","random","formula"].includes(t.easing)){
    const sign=t.polarity===undefined?1:t.polarity;
    if(sign!==1&&sign!==-1)throw Error("polarity は 1 / -1 です。");
    set.animation[k]={...t,polarity:-sign,...(t.easing==="formula"?{start:flip(t.start)}:{base:flip(t.base)})};
   }else if(t.easing==="segments"||t.easing==="velocityBezier"){
    if(!Array.isArray(t.segments))throw Error("segments は配列にしてください。");
    set.animation[k]={...t,start:flip(t.start),segments:t.segments.map(s=>{
     if(!object(s))throw Error("segment が不正です。");
     if(t.easing==="segments")return {...s,value:flip(s.value)};
     if(!Array.isArray(s.speed))throw Error("speed は配列にしてください。");
     return {...s,speed:s.speed.map(flip)};
    })};
   }else{
    if(!Array.isArray(t.values))throw Error("values は配列にしてください。");
    set.animation[k]={...t,values:t.values.map(flip)};
   }
  }
 }
 return {...next,set};
}
// File boundary only. Camera/light/material-specific fields keep their own coordinate conventions.
function reflectPlanarProject(doc){
 if(!doc||!Array.isArray(doc.items))throw Error("アイテム配列が不正です。");
 const object=v=>v&&typeof v==="object"&&!Array.isArray(v);
 const reflect=(props,animation)=>worldEditCommand({coordinateSystem:"y-up",set:{props,animation}}).set;
 return {...doc,items:doc.items.map(item=>{
  if(!object(item))throw Error("アイテムが不正です。");
  const next={...item,...reflect(item.props,item.animation)};
  if(item.groupPath!==undefined){
   if(!Array.isArray(item.groupPath))throw Error("グループ形式が不正です。");
   next.groupPath=item.groupPath.map(g=>{
    if(!object(g))throw Error("グループ形式が不正です。");
    return reflect(g,undefined).props;
   });
  }
  return next;
 })};
}
function encodePlanarProject(doc){
 if(doc.planarCoordinates!==undefined)throw Error("座標形式は変換済みです。");
 return {...reflectPlanarProject(doc),planarCoordinates:"y-up"};
}
function decodePlanarProject(doc){
 if(!Object.hasOwn(doc,"planarCoordinates"))return doc;
 if(doc.planarCoordinates!=="y-up"||!["orthographic","perspective"].includes(doc.initialProjection))throw Error("保存座標形式が不正です。");
 const {planarCoordinates,...rest}=doc;
 return reflectPlanarProject(rest);
}
return Object.freeze({motionTrail,localMotionTrail,depthOfField,encodePlanarProject,decodePlanarProject,worldEditCommand,inspectorValue,legacyPoseToWorld:reflectPose,worldPoseToLegacy:reflectPose,worldItemViewPoint,worldItemTransform,compressedRenderItem,isCompressedRenderItem,telescopeTargets,telescopeSettings,itemLimits,defaultItem,projectItem,cameraItem,sampleItem,itemFor,itemViewPoint,itemTransform,fixedCamera,fixedProjectPoint,legacyToWorld:reflectY,worldToLegacy:reflectY,legacyRotationToWorld:reflectYRotation,worldRotationToLegacy:reflectYRotation,scopedCameraCandidates,effectLanes,limits,normalize,transform,plan,frameLimits,defaultFrame,frame,frameActive,frameTransform,keyEasings,keyframes,sample,putKey,defaultView,view,focal,viewPoint,viewTransform,effectNames,effectLimits,effect,effects,effectPreset,effectOffset,compositeEffects});
})();
if(typeof module!=="undefined"&&module.exports)module.exports=TokieCamera;
