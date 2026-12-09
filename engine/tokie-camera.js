/* Static camera bake for compatible planar scenes; no independent camera object. */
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
return Object.freeze({limits,normalize,transform,plan,frameLimits,defaultFrame,frame,frameActive,frameTransform});
})();
if(typeof module!=="undefined"&&module.exports)module.exports=TokieCamera;
