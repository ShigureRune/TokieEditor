/* Camera helpers: static bake, independent framing, keyframes and planar perspective. */
const TokieCamera=(()=>{
"use strict";
const limits=Object.freeze({x:[-3840,3840],y:[-2160,2160],z:[-1000,1000],roll:[-180,180]});
const objectLimits={x:[-3840,3840],y:[-2160,2160],z:[-4000,1000],rotation:[-360,360]};
function checked(n,key,range){if(typeof n!=="number"||!Number.isFinite(n)||n<range[0]||n>range[1])throw Error(key+" は "+range.join("〜")+" の数値を指定してください。");return n;}
function normalize(camera){return Object.fromEntries(Object.entries(limits).map(([k,range])=>[k,checked(camera[k],k,range)]));}
const round=n=>Math.round(n*1000000)/1000000||0;
function transform(p,camera){
 const c=normalize(camera),a=-c.roll*Math.PI/180,cos=Math.cos(a),sin=Math.sin(a);
 const x=checked(p.x,"元のX",objectLimits.x)-c.x,y=checked(p.y,"元のY",objectLimits.y)-c.y;
 const out={x:round(x*cos-y*sin),y:round(x*sin+y*cos),z:round(checked(p.z,"元のZ",objectLimits.z)-c.z),rotation:checked(p.rotation,"元の回転",objectLimits.rotation)};
 if(c.roll)out.rotation=round(((out.rotation-c.roll+180)%360+360)%360-180);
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
const frameLimits=Object.freeze({x:[-3840,3840],y:[-2160,2160],zoom:[10,400],roll:[-180,180]});
function defaultFrame(){return {x:0,y:0,zoom:100,roll:0};}
function frame(v){if(!v||typeof v!=="object"||Array.isArray(v)||Object.keys(v).length!==4||Object.keys(v).some(k=>!Object.hasOwn(frameLimits,k)))throw Error("カメラ設定が不正です。");return Object.fromEntries(Object.entries(frameLimits).map(([k,a])=>[k,checked(v[k],k,a)]));}
function frameActive(value){const v=frame(value);return v.x!==0||v.y!==0||v.zoom!==100||v.roll!==0;}
function frameTransform(value,w,h){const v=frame(value);if(!Number.isFinite(w)||w<=0||!Number.isFinite(h)||h<=0)throw Error("画面サイズが不正です。");return frameActive(v)?"scale("+(v.zoom/100)+") rotate("+(-v.roll)+"deg) translate("+(-v.x/w*100)+"%,"+(-v.y/h*100)+"%)":"none";}
const keyEasings=Object.freeze(["linear","smooth","hold"]);
function keyframes(rows){
 if(!Array.isArray(rows)||rows.length>128)throw Error("カメラキーフレームは128件以内です。");
 let prev=-1;return rows.map(k=>{if(!k||typeof k!=="object"||Array.isArray(k)||Object.keys(k).length!==3||Object.keys(k).some(x=>!["time","frame","ease"].includes(x))||!keyEasings.includes(k.ease))throw Error("キーフレーム形式が不正です。");const time=checked(k.time,"時間",[0,14400]);if(time<=prev)throw Error("時間は重複なしの昇順です。");prev=time;return {time,frame:frame(k.frame),ease:k.ease};});
}
function sample(base,keys,time){
 if(!Number.isFinite(time))throw Error("カメラ評価時刻が不正です。");
 if(!keys.length)return frame(base);
 if(time<=keys[0].time)return frame(keys[0].frame);
 if(time>=keys.at(-1).time)return frame(keys.at(-1).frame);
 let lo=0,hi=keys.length-1;
 while(hi-lo>1){const mid=(lo+hi)>>>1;if(keys[mid].time<=time)lo=mid;else hi=mid;}
 const a=keys[lo],b=keys[hi];if(time===a.time||a.ease==="hold")return frame(a.frame);
 let u=Math.max(0,Math.min(1,(time-a.time)/(b.time-a.time)));
 if(a.ease==="smooth")u=u*u*(3-2*u);
 return Object.fromEntries(Object.keys(frameLimits).map(k=>{const [min,max]=frameLimits[k];return [k,Math.max(min,Math.min(max,a.frame[k]+(b.frame[k]-a.frame[k])*u))];}));
}
function putKey(rows,key){const next=keyframes([key])[0];return keyframes([...keyframes(rows).filter(k=>k.time!==next.time),next].sort((a,b)=>a.time-b.time));}
function defaultView(){return {enabled:false,yaw:0,pitch:0,fov:30};}
function view(v){
 if(!v||typeof v!=="object"||Array.isArray(v)||Object.keys(v).length!==4||Object.keys(v).some(k=>!["enabled","yaw","pitch","fov"].includes(k))||typeof v.enabled!=="boolean")throw Error("3D視点の設定が不正です。");
 return {enabled:v.enabled,yaw:checked(v.yaw,"Yaw",[-30,30]),pitch:checked(v.pitch,"Pitch",[-30,30]),fov:checked(v.fov,"FOV",[15,90])};
}
function focal(width){if(!Number.isFinite(width)||width<=0)throw Error("画面幅が不正です。");return Math.max(2000,2*width);}
function viewPoint(point,rig,width){
 const v=view(rig),f=focal(width),z=Math.max(-4000,Math.min(1000,point.z)),x=point.x,y=point.y;
 if(![x,y,z,point.z].every(Number.isFinite))throw Error("3D座標が不正です。");
 if(!v.enabled)return {x,y,z,distance:f-z};
 const a=-v.yaw*Math.PI/180,d=-v.pitch*Math.PI/180,dx=x*Math.cos(a)+(z-f)*Math.sin(a),dz=-x*Math.sin(a)+(z-f)*Math.cos(a),dy=y*Math.cos(d)-dz*Math.sin(d),q=y*Math.sin(d)+dz*Math.cos(d);
 return {x:dx,y:dy,z:f+q,distance:-q};
}
function viewTransform(point,rig,ax,ay,width){
 const v=view(rig),f=focal(width),u=100/width,px=n=>(n*u)+"cqw";
 if(!v.enabled)throw Error("3D視点が無効です。");
 const gain=width/(2*Math.tan(v.fov*Math.PI/360))/f;
 return "translate("+(-ax)+"%,"+(-ay)+"%) perspective("+px(f)+") scale("+gain+") translateZ("+px(f)+") rotateX("+(-v.pitch)+"deg) rotateY("+(-v.yaw)+"deg) translateZ("+px(-f)+") translate3d("+px(point.x)+","+px(point.y)+","+px(Math.max(-4000,Math.min(1000,point.z)))+") rotateZ("+point.rz+"deg) rotateY("+point.ry+"deg) rotateX("+point.rx+"deg) scale("+point.scale+")";
}
return Object.freeze({limits,normalize,transform,plan,frameLimits,defaultFrame,frame,frameActive,frameTransform,keyEasings,keyframes,sample,putKey,defaultView,view,focal,viewPoint,viewTransform});
})();
if(typeof module!=="undefined"&&module.exports)module.exports=TokieCamera;
