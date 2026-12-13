/* Non-destructive layer-scoped spatial compression: pure CPU evaluator. */
const TokieCompression=(function createCompressionCore(){
 "use strict";
 const MAX_RATE=1e30, MAX_TOTAL=1e300;
 function rate(v){if(typeof v!=="number"||!Number.isFinite(v)||v<1||v>MAX_RATE)throw new RangeError("compression rate must be 1..1e30");return v;}
 function normalize(value){if(!value||typeof value!=="object"||Array.isArray(value)||Object.keys(value).some(k=>!["rate","keys"].includes(k)))throw new TypeError("invalid compression settings");
 const base=rate(value.rate),keys=value.keys??[];if(!Array.isArray(keys)||keys.length>128)throw new RangeError("compression keys: max 128");
 let last=-1;return {rate:base,keys:keys.map(k=>{if(!k||typeof k!=="object"||Array.isArray(k)||Object.keys(k).some(s=>!["time","rate","ease"].includes(s))||!Number.isFinite(k.time)||k.time<0||k.time>1e7||k.time<=last||!["linear","smooth","hold","exponential"].includes(k.ease))throw new RangeError("invalid compression key");last=k.time;return {time:k.time,rate:rate(k.rate),ease:k.ease};})};}
 function sample(settings,time){const s=normalize(settings);if(!Number.isFinite(time))throw new RangeError("invalid time");const k=s.keys;if(!k.length)return s.rate;if(time<=k[0].time)return k[0].rate;if(time>=k[k.length-1].time)return k[k.length-1].rate;
 let i=1;while(k[i].time<time)i++;const a=k[i-1],b=k[i];if(time===b.time)return b.rate;let u=(time-a.time)/(b.time-a.time);if(a.ease==="hold")return a.rate;if(a.ease==="smooth")u=u*u*(3-2*u);if(a.ease==="exponential")return Math.min(MAX_RATE,Math.max(1,a.rate*Math.pow(b.rate/a.rate,u)));return a.rate+(b.rate-a.rate)*u;}
 function compile(items,time,hidden=()=>false){if(!Number.isFinite(time))throw new RangeError("invalid time");const entries=new Map();
 for(const c of items){if(c.kind!=="compression"||c.props?.visible===false||hidden(c.layer)||time<c.start||time>=c.start+c.length)continue;
 if(!Number.isInteger(c.layer)||c.layer<0)throw new RangeError("invalid compression layer");
 const r=sample(c.compression,(time-c.start)*(c.playbackRate??100)/100+(c.offset||0));const old=entries.get(c.layer)||1,next=old*r;if(!Number.isFinite(next)||next>MAX_TOTAL)throw new RangeError("combined compression exceeds 1e300");entries.set(c.layer,next);}
 const rows=[...entries].sort((a,b)=>b[0]-a[0]);let total=1;const cumulative=rows.map(([layer,r])=>{total*=r;if(!Number.isFinite(total)||total>MAX_TOTAL)throw new RangeError("combined compression exceeds 1e300");return {layer,rate:total};});
 return Object.freeze({factorFor(layer){let result=1;for(const row of cumulative){if(row.layer<=layer)break;result=row.rate;}return result;}});}
 function checkFactor(f){if(!Number.isFinite(f)||f<1||f>MAX_TOTAL)throw new RangeError("invalid effective compression");}
 function lengths(value,f,fields){checkFactor(f);const result={...value};for(const key of fields)if(Object.hasOwn(result,key)&&typeof result[key]==="number"){if(!Number.isFinite(result[key]))throw new RangeError("non-finite spatial value");const v=result[key]/f;if(result[key]!==0&&v===0)throw new RangeError("compressed spatial value underflow");result[key]=v;}return result;}
 function pose(p,f){return lengths(p,f,["x","y","z","scale"]);}
 function light(p,f){return lengths(p,f,["x","y","z","range","emitterSize","dotSize","width","height","shadowSoftness","shadowDistance"]);}
 function camera(p,f){const out=lengths(p,f,["x","y","z","near","far"]);if(p.projection==="orthographic"&&Object.hasOwn(p,"zoom")){out.zoom=p.zoom*f;if(!Number.isFinite(out.zoom))throw new RangeError("compressed orthographic zoom overflow");}return out;}
 function inversePose(p,f){checkFactor(f);const result={...p};for(const key of ["x","y","z","scale"])if(Object.hasOwn(result,key)&&typeof result[key]==="number"){const v=result[key]*f;if(!Number.isFinite(v))throw new RangeError("inverse pose overflow");result[key]=v;}return result;}
 return Object.freeze({MAX_RATE,MAX_TOTAL,normalize,sample,compile,pose,light,camera,lengths,inversePose});
})();
if(typeof module!=="undefined"&&module.exports)module.exports=TokieCompression;
