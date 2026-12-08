/* Non-destructive commentary tools; generated tracks use ordinary segments. */
const TokieCommentary=(()=>{
"use strict";
function number(v,a,b){if(typeof v!=="number"||!Number.isFinite(v)||v<a||v>b)throw Error("数値が範囲外");return v;}
function duck(start,duration,base,voices,{level=30,attack=.15,release=.35}={}){
 number(start,0,14400);number(duration,.001,14400);number(base,0,100);number(level,0,100);number(attack,.01,10);number(release,.01,10);
 const end=start+duration,low=base*level/100;
 const sorted=voices.filter(v=>Number.isFinite(v.start)&&Number.isFinite(v.end)&&v.end>v.start&&v.end+release>start&&v.start-attack<end).map(v=>[v.start,v.end]).sort((a,b)=>a[0]-b[0]),merged=[];
 for(const v of sorted){const last=merged.at(-1);if(last&&v[0]-last[1]<=attack+release)last[1]=Math.max(last[1],v[1]);else merged.push([...v]);}
 if(!merged.length||low===base)return null;
 const value=t=>{for(const [a,b] of merged){if(t<a-attack)return base;if(t<a)return base+(low-base)*(t-a+attack)/attack;if(t<=b)return low;if(t<b+release)return low+(base-low)*(t-b)/release;}return base;};
 const times=[start,end];for(const [a,b] of merged)for(const t of [a-attack,a,b,b+release])if(t>start&&t<end)times.push(t);
 times.sort((a,b)=>a-b);
 const points=[];for(const t of times){if(points.length&&Math.abs(t-points.at(-1)[0])<1e-9)continue;points.push([t,value(t)]);}
 // Remove collinear middle points, retaining actual envelope shape.
 for(let i=1;i<points.length-1;){const [a,x]=points[i-1],[b,y]=points[i],[c,z]=points[i+1];if(Math.abs(y-(x+(z-x)*(b-a)/(c-a)))<1e-7)points.splice(i,1);else i++;}
 if(points.length-1>64)throw Error("音量キーフレームが64区間を超えます。BGMを分割してください");
 let prev=0;const segments=points.slice(1).map(([t,v],i)=>{const n=i===points.length-2?1:(t-start)/duration;if(n-prev<.00001-1e-12)throw Error("音量区間が短すぎます。調整時間を変更してください");prev=n;return {end:n,value:Math.max(0,Math.min(100,v))};});
 return {easing:"segments",start:Math.max(0,Math.min(100,points[0][1])),segments};
}
function punch(scale,rotation,kind){
 number(scale,1,1000);number(rotation,-360,360);
 const track=(start,peak)=>({easing:"segments",start,segments:[{end:.18,value:peak,control:[0,0,.58,1]},{end:1,value:start,control:[.42,0,.58,1]}]});
 if(kind==="zoom")return {scale:track(scale,Math.min(1000,scale*1.25))};
 if(kind==="pop")return {scale:track(scale,Math.min(1000,scale*1.12)),rotation:track(rotation,Math.max(-360,rotation-8))};
 throw Error("未知の演出");
}
function favorites(raw){
 if(!Array.isArray(raw)||raw.length>100)throw Error("お気に入り設定不正");
 const keys=new Set();return raw.map(a=>{if(!a||typeof a.name!=="string"||!a.name||a.name.length>1024||/[\x00-\x1f]/.test(a.name)||!Number.isSafeInteger(a.size)||a.size<1)throw Error("素材情報不正");const key=JSON.stringify([a.name,a.size]);if(keys.has(key))throw Error("お気に入り重複");keys.add(key);return {name:a.name,size:a.size};});
}
return Object.freeze({duck,punch,favorites});
})();
if(typeof module!=="undefined"&&module.exports)module.exports=TokieCommentary;
