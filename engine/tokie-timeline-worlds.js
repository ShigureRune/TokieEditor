/* Timeline world sections and per-item persistence. Scene evaluation stays unchanged. */
const TokieTimelineWorlds=(()=>{
"use strict";
const MAX_WORLDS=4;
function normalize(starts=[0],count){
 if(!Number.isInteger(count)||count<1||count>512||!Array.isArray(starts)||!starts.length||starts.length>count||starts[0]!==0||starts.some((n,i)=>!Number.isInteger(n)||n<0||n>=count||(i>0&&n<=starts[i-1])))throw Error("次元境界は0から始まる昇順のレイヤー番号で指定してください。");
 if(starts.length>MAX_WORLDS)throw Error("次元は最大4つ（W1〜W4）です。");
 return starts.slice();
}
function sections(starts,count){return normalize(starts,count).map((start,i,a)=>({world:i+1,start,end:a[i+1]??count}));}
function sectionFor(starts,count,layer){return sections(starts,count).find(s=>layer>=s.start&&layer<s.end);}
// Layer placement is authoritative until world-aware editing/rendering is introduced.
function itemWorldId(starts,count,layer){
 if(!Number.isInteger(layer)||layer<0||layer>=count)throw Error("アイテムのレイヤー番号が不正です。");
 return sectionFor(starts,count,layer).world;
}
function validateItemWorld(item,starts,count){
 const expected=itemWorldId(starts,count,item.layer);
 if(Object.hasOwn(item,"worldId")&&(!Number.isInteger(item.worldId)||item.worldId<1||item.worldId>MAX_WORLDS||item.worldId!==expected))throw Error("アイテムの次元ID (worldId) がレイヤーの所属次元と一致しません。");
 return expected;
}
function append(starts,count,tracks){
 if(!Number.isInteger(tracks)||tracks<1||count+tracks>512)throw Error("追加後のレイヤー数は512以下にしてください。");
 const current=normalize(starts,count);
 if(current.length>=MAX_WORLDS)throw Error("次元は最大4つ（W1〜W4）です。");
 return {starts:[...current,count],layerCount:count+tracks};
}
function command(value,count){
 if(!value||typeof value!=="object"||Array.isArray(value)||Object.keys(value).some(k=>!["starts","layerCount"].includes(k))||!Object.hasOwn(value,"starts"))throw Error("次元設定が不正です。");
 const next=value.layerCount===undefined?count:value.layerCount;
 if(!Number.isInteger(next)||next<count||next>512)throw Error("既存のレイヤー数は減らせません（最大512）。");
 return {starts:normalize(value.starts,next),layerCount:next};
}
function closestLayer(rows,origin,delta){
 const start=rows.find(r=>r.layer===origin);
 if(!start||!Number.isFinite(delta))return origin;
 const target=start.center+delta;
 return rows.reduce((best,r)=>Math.abs(r.center-target)<Math.abs(best.center-target)?r:best,start).layer;
}
return Object.freeze({MAX_WORLDS,normalize,sections,sectionFor,itemWorldId,validateItemWorld,append,command,closestLayer});
})();
if(typeof module!=="undefined"&&module.exports)module.exports=TokieTimelineWorlds;
