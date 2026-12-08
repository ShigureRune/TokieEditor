/* Timeline keyframes use the existing normalized segments animation schema. */
const TokieKeyframes=(()=>{
"use strict";
const epsilon=0.00001;
function points(track,base){
 if(!track)return [{t:0,value:base},{t:1,value:base}];
 if(track.easing==="segments"&&track.segments.every(s=>s.control===undefined))return [{t:0,value:track.start},...track.segments.map(s=>({t:s.end,value:s.value}))];
 if((track.easing==="linear"||track.easing===undefined)&&Array.isArray(track.values))return track.values.map((value,i)=>({t:i/(track.values.length-1),value}));
 throw Error("曲線・数式などの既存アニメーションは詳細設定で編集してください。");
}
function normalized(seconds,length,fps){
 if(!Number.isFinite(seconds)||!Number.isFinite(length)||!Number.isFinite(fps)||fps<=0||length<2/fps)throw Error("2フレーム以上のアイテムが必要です。");
 const duration=Math.max(1/fps,length-1/fps);
 if(seconds<0||seconds>duration+1e-8)throw Error("時刻はアイテムの最終フレーム以内にしてください。");
 return Math.min(1,Math.max(0,Math.round(seconds*fps)/fps/duration));
}
function upsert(list,t,value,previous=null){
 if(!Number.isFinite(t)||t<0||t>1||!Number.isFinite(value))throw Error("時刻・値を確認してください。");
 const next=list.map(p=>({...p}));
 if(previous!==null){
  const i=next.findIndex(p=>Math.abs(p.t-previous)<1e-10);
  if(i<0)throw Error("対象の点がありません。");
  if(i===0||i===next.length-1){if(Math.abs(t-previous)>1e-10)throw Error("開始・終了点の時刻は固定です。");}
  else{if(next.some((p,j)=>j!==i&&Math.abs(p.t-t)<epsilon-1e-12))throw Error("別のキーフレームと重なります。");next.splice(i,1);}
 }
 const i=next.findIndex(p=>Math.abs(p.t-t)<1e-10);
 if(i>=0)next[i].value=value;else next.push({t,value});
 next.sort((a,b)=>a.t-b.t);return track(next);
}
function remove(list,t){
 const i=list.findIndex(p=>Math.abs(p.t-t)<1e-10);
 if(i<=0||i===list.length-1)throw Error("開始・終了点は削除できません。");
 return track(list.filter((_,j)=>i!==j));
}
function track(list){
 if(list.length<2||list.length>65||list[0].t!==0||list.at(-1).t!==1)throw Error("開始・終了点を含む2〜65点が必要です。");
 for(let i=0;i<list.length;i++){const p=list[i];if(!Number.isFinite(p.t)||!Number.isFinite(p.value)||(i&&p.t-list[i-1].t<epsilon-1e-12))throw Error("キーフレームの間隔が狭すぎます。");}
 return {easing:"segments",start:list[0].value,segments:list.slice(1).map(p=>({end:p.t,value:p.value}))};
}
return Object.freeze({points,normalized,upsert,remove,track});
})();
if(typeof module!=="undefined"&&module.exports)module.exports=TokieKeyframes;
