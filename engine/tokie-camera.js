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
const lensNames=Object.freeze({defocus:"レンズぼかし",vignette:"周辺減光",exposure:"露出",saturation:"彩度",motion:"速度連動ぼかし"});
const lensLimits=Object.freeze({start:[0,14400],duration:[.001,14400],strength:[-100,100],fadeIn:[0,14400],fadeOut:[0,14400]});
function lens(v){
 const fields=["type","enabled",...Object.keys(lensLimits)];
 if(!v||typeof v!=="object"||Array.isArray(v)||Object.keys(v).length!==fields.length||Object.keys(v).some(k=>!fields.includes(k))||!Object.hasOwn(lensNames,v.type)||typeof v.enabled!=="boolean")throw Error("レンズエフェクト形式が不正です。");
 const out={type:v.type,enabled:v.enabled,...Object.fromEntries(Object.entries(lensLimits).map(([k,range])=>[k,checked(v[k],k,range)]))};
 if(out.start+out.duration>14400+1e-8||out.fadeIn+out.fadeOut>out.duration+1e-8||(!["exposure","saturation"].includes(out.type)&&out.strength<0))throw Error("レンズエフェクトの時間または強度が不正です。");
 return out;
}
function lenses(rows){if(!Array.isArray(rows)||rows.length>64)throw Error("レンズエフェクトは64件以内です。");return rows.map(lens);}
function lensPreset(type,start=0){
 const strengths={defocus:30,vignette:50,exposure:25,saturation:-30,motion:65};
 if(!Object.hasOwn(strengths,type))throw Error("未対応のレンズエフェクト");
 const duration=Math.min(3,14400-start);
 return lens({type,enabled:true,start,duration,strength:strengths[type],fadeIn:Math.min(.2,duration/4),fadeOut:Math.min(.2,duration/4)});
}
function lensSample(rows,time,speed=0){
 if(!Number.isFinite(time)||!Number.isFinite(speed)||speed<0)throw Error("レンズ評価値が不正です。");
 let blur=0,vignette=0,exposure=0,saturation=0;
 for(const v of rows){const t=time-v.start;if(!v.enabled||t<0||t>=v.duration)continue;
  const a=v.strength/100*Math.max(0,Math.min(1,v.fadeIn?t/v.fadeIn:1,v.fadeOut?(v.duration-t)/v.fadeOut:1));
  if(v.type==="defocus")blur+=a*20;
  if(v.type==="motion")blur+=a*Math.min(24,speed/80);
  if(v.type==="vignette")vignette+=a;
  if(v.type==="exposure")exposure+=a;
  if(v.type==="saturation")saturation+=a;
 }
 return {blur:Math.min(32,blur),vignette:Math.min(1,vignette),brightness:2**Math.max(-2,Math.min(2,exposure)),saturation:Math.max(0,Math.min(3,1+saturation))};
}
function cameraSpeed(a,b,dt,width,height){
 a=frame(a);b=frame(b);
 if(!Number.isFinite(dt)||dt<=0||![width,height].every(n=>Number.isFinite(n)&&n>0))throw Error("速度評価値が不正です。");
 const radius=Math.hypot(width,height)/2;
 return Math.hypot(b.x-a.x,b.y-a.y,radius*(b.roll-a.roll)*Math.PI/180,radius*(b.zoom-a.zoom)/100)/dt;
}
function lensFilter(v,scale){
 if(!Number.isFinite(scale)||scale<=0)throw Error("画面倍率が不正です。");
 const parts=[];if(v.blur>0)parts.push("blur("+(v.blur*scale).toFixed(4)+"px)");if(v.brightness!==1)parts.push("brightness("+v.brightness.toFixed(6)+")");if(v.saturation!==1)parts.push("saturate("+v.saturation.toFixed(6)+")");
 return parts.join(" ")||"none";
}
function lensLanes(rows){
 const ordered=lenses(rows).map((v,index)=>({index,start:v.start,end:v.start+v.duration})).sort((a,b)=>a.start-b.start||a.index-b.index);
 const ends=[];return ordered.map(v=>{let lane=ends.findIndex(end=>end<=v.start);if(lane<0)lane=ends.length;ends[lane]=v.end;return {...v,lane};});
}
return Object.freeze({lensNames,lensLimits,lens,lenses,lensPreset,lensSample,cameraSpeed,lensFilter,lensLanes,effectLanes,limits,normalize,transform,plan,frameLimits,defaultFrame,frame,frameActive,frameTransform,keyEasings,keyframes,sample,putKey,defaultView,view,focal,viewPoint,viewTransform,effectNames,effectLimits,effect,effects,effectPreset,effectOffset,compositeEffects});
})();
if(typeof module!=="undefined"&&module.exports)module.exports=TokieCamera;
