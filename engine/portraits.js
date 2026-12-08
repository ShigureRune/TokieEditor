/* Deterministic portrait state; time-based blink and amplitude lip sync. */
const TokiePortrait=(()=>{
"use strict";
const roles=["body","mouthClosed","mouthHalf","mouthOpen","eyesOpen","eyesClosed"];
function validate(raw,kind,meta){
 if(!raw||typeof raw!=="object"||Array.isArray(raw))throw Error("立ち絵設定不正");
 const keys=raw.mode==="atlas"?["mode","width","height","expressions","expression"]:raw.mode==="psd"?["mode","eyesOpen","eyesClosed","mouthClosed","mouthHalf","mouthOpen"]:["mode"];
 if(Object.keys(raw).some(k=>!keys.includes(k)))throw Error("立ち絵設定項目不正");
 if(raw.mode==="simple"&&["image","psd"].includes(kind))return {mode:"simple"};
 if(raw.mode==="atlas"&&kind==="image"){
  const {width:w,height:h,expressions:e,expression}=raw;
  if(!Number.isInteger(w)||!Number.isInteger(h)||w<1||h<1||w*6>8192||!Array.isArray(e)||!e.length||e.length>32||h*e.length>8192||w*6*h*e.length>32000000||e.some(x=>typeof x!=="string"||!x||x.length>200||/[\x00-\x1f]/.test(x))||new Set(e).size!==e.length||!Number.isInteger(expression)||expression<0||expression>=e.length)throw Error("立ち絵アトラス不正");
  return {mode:"atlas",width:w,height:h,expressions:[...e],expression};
 }
 if(raw.mode==="psd"&&kind==="psd"){
  const ids=new Set(meta?.layers?.map(l=>l.id)||[]),used=new Set(),out={mode:"psd"};
  for(const k of keys.slice(1)){const v=raw[k]??"";if(typeof v!=="string"||v&&(!ids.has(v)||used.has(v)))throw Error("PSD差分レイヤー不正・重複");if(v)used.add(v);out[k]=v;}
  if(!!out.eyesOpen!==!!out.eyesClosed||!!out.mouthClosed!==!!out.mouthOpen||out.mouthHalf&&!out.mouthClosed)throw Error("目・口は開閉の両方を選択");
  return out;
 }
 throw Error("立ち絵形式不正");
}
function validateDimensions(p,width,height){
 if(!Number.isInteger(width)||!Number.isInteger(height)||width<1||height<1)throw Error("画像寸法不正");
 if(p?.mode==="atlas"&&(width!==p.width*6||height!==p.height*p.expressions.length))throw Error("立ち絵アトラス寸法が一致しません");
 return true;
}
function folder(entries){
 const maps={体:new Map(),目:new Map(),口:new Map()};
 for(const item of entries){
  const path=String(item.webkitRelativePath||item.path||"").replaceAll("\\","/").split("/"),name=path.pop(),part=path.pop();
  if(!Object.hasOwn(maps,part)||!name?.endsWith(".png"))continue;
  if(maps[part].has(name))throw Error("同じパーツ名が重複: "+name);
  maps[part].set(name,item);
 }
 const out=[];
 for(const [name,body] of maps.体){
  const stem=name.slice(0,-4);if(stem.includes(".")||!stem||stem.length>200)continue;
  const m=maps.口,e=maps.目,closed=m.get(stem+".0.png"),opened=m.get(name),eyes=e.get(name),blink=e.get(stem+".0.png");
  if(closed&&opened&&eyes&&blink)out.push({name:stem,files:[body,closed,m.get(stem+".1.png")||closed,opened,eyes,blink]});
 }
 if(!out.length||out.length>32)throw Error("同名の体・目・口（開閉）PNGが1〜32表情必要");
 return out.sort((a,b)=>a.name.localeCompare(b.name,"ja"));
}
function size(w,h,n){
 if(!Number.isInteger(w)||!Number.isInteger(h)||w<1||h<1||w*h>16000000||n<1||n>32)throw Error("素材寸法上限");
 const scale=Math.min(1,1280/Math.max(w,h),8192/(w*6),8192/(h*n),Math.sqrt(32000000/(w*h*6*n)));
 return [Math.max(1,Math.floor(w*scale)),Math.max(1,Math.floor(h*scale))];
}
function envelope(buffer){
 if(!Number.isFinite(buffer.duration)||buffer.duration<=0||buffer.duration>600||!Number.isInteger(buffer.length)||buffer.length<1||!Number.isInteger(buffer.numberOfChannels)||buffer.numberOfChannels<1||buffer.numberOfChannels>32||buffer.length*buffer.numberOfChannels>32000000)throw Error("口パク解析上限");
 const count=Math.min(15000,Math.ceil(buffer.duration*25)),out=[];
 for(let i=0;i<count;i++){let sum=0,n=0;const lo=Math.floor(i*buffer.length/count),hi=Math.floor((i+1)*buffer.length/count);
  for(let c=0;c<buffer.numberOfChannels;c++){const data=buffer.getChannelData(c);for(let j=lo;j<hi;j++){const v=data[j];if(Number.isFinite(v)){sum+=v*v;n++;}}}
  out.push(Math.min(255,Math.round(Math.sqrt(sum/Math.max(1,n))*255)));
 }return out;
}
function validateEnvelope(raw){if(!Array.isArray(raw)||!raw.length||raw.length>15000||raw.some(v=>!Number.isInteger(v)||v<0||v>255))throw Error("口パク波形不正");return [...raw];}
function pose(at,id,voices){
 const phase=(at+(id%17)*.17)%4.1,blink=phase>=3.96;
 let mouth=0;
 for(const v of voices){
  if(v.muted||v.volume<=0||at<v.start||at>=v.start+v.length)continue;
  const t=at-v.start+v.offset;
  let value=0;
  if(v.envelope?.length&&v.duration>0){const i=Math.max(0,Math.min(v.envelope.length-1,Math.floor(t/v.duration*v.envelope.length)));value=v.envelope[i]*v.volume/100;}
  else{value=[8,45,85,40,0][Math.floor((at-v.start)*12)%5]*v.volume/100;}
  mouth=Math.max(mouth,value<5?0:value<35?1:2);
 }
 return {blink,mouth};
}
function psdVisibility(p,pose){const out={};for(const k of ["eyesOpen","eyesClosed","mouthClosed","mouthHalf","mouthOpen"])if(p[k])out[p[k]]=k==="eyesOpen"?!pose.blink:k==="eyesClosed"?pose.blink:k==="mouthClosed"?pose.mouth===0:k==="mouthHalf"?pose.mouth===1:pose.mouth===2||pose.mouth===1&&!p.mouthHalf;return out;}
return Object.freeze({roles,validate,validateDimensions,folder,size,envelope,validateEnvelope,pose,psdVisibility});
})();
if(typeof module!=="undefined"&&module.exports)module.exports=TokiePortrait;
