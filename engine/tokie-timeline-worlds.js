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
// Portal placement events reference the original item, never duplicate it.
function segments(item){
 const out=[];let at=0,layer=item.layer;
 for(const m of item.worldMoves||[]){out.push({id:item.id,start:item.start+at,length:m.at-at,layer});at=m.at;layer=m.layer;}
 out.push({id:item.id,start:item.start+at,length:item.length-at,layer});return out;
}
function validateMoves(item,starts,count){
 if(item.worldMoves===undefined)return [];
 const moves=item.worldMoves;if(!Array.isArray(moves)||!moves.length||moves.length>128||item.groupPath?.length)throw Error("次元分割情報が不正です。");
 let at=0,world=itemWorldId(starts,count,item.layer);
 return moves.map(m=>{
  if(!m||typeof m!=="object"||Array.isArray(m)||Object.keys(m).sort().join(",")!=="at,layer,worldId"||typeof m.at!=="number"||!Number.isFinite(m.at)||m.at<=at+1e-8||m.at>=item.length-1e-8)throw Error("次元分割時刻が不正です。");
  const next=itemWorldId(starts,count,m.layer);
  if(m.worldId!==next||next===world)throw Error("次元分割の移動先が不正です。");
  at=m.at;world=next;return {at:m.at,layer:m.layer,worldId:next};
 });
}
function overlap(a,b){return a.layer===b.layer&&Math.min(a.start+a.length,b.start+b.length)-Math.max(a.start,b.start)>1e-7;}
function validateProjectMoves(items,starts,count){
 const tracks=new Map();
 for(const c of items){validateMoves(c,starts,count);for(const p of segments(c)){if(!tracks.has(p.layer))tracks.set(p.layer,[]);tracks.get(p.layer).push({...p,portal:!!c.worldMoves?.length});}}
 for(const track of tracks.values()){let end=-Infinity,portalEnd=-Infinity;track.sort((a,b)=>a.start-b.start);for(const p of track){if((p.portal?end:portalEnd)>p.start+1e-7)throw Error("次元分割区間が他のアイテムと重なっています。");end=Math.max(end,p.start+p.length);if(p.portal)portalEnd=Math.max(portalEnd,p.start+p.length);}}
}
function planMove(items,item,starts,count,time,targetWorld,locked=()=>false){
 const bounds=sections(starts,count),target=bounds.find(s=>s.world===targetWorld),moves=validateMoves(item,starts,count),last=moves.at(-1),at=time-item.start;
 if(!target||target.world===(last?.worldId??itemWorldId(starts,count,item.layer)))throw Error("別の既存次元を選択してください。");
 if(!Number.isFinite(at)||at<=(last?.at??0)+1e-8||at>=item.length-1e-8||moves.length>=128)throw Error("最後の次元区間の内部で分割してください。");
 const others=items.filter(c=>c.id!==item.id).flatMap(segments),end=item.start+item.length;let layer=target.start;
 for(;layer<target.end;layer++){if(!locked(layer)&&!others.some(b=>overlap({layer,start:time,length:end-time},b)))break;}
 let nextCount=count;if(layer===target.end){if(target.end!==count||count>=512)throw Error("移動先次元に空きレイヤーがありません。時間は変更しません。");nextCount++;}
 const next=[...moves,{at,layer,worldId:targetWorld}];
 validateMoves({...item,worldMoves:next},starts,nextCount);validateProjectMoves(items.map(c=>c.id===item.id?{...c,worldMoves:next}:c),starts,nextCount);
 return {worldMoves:next,layer,layerCount:nextCount,time};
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
// Extruded half-disc: two semicircular caps at Z=0 and Z=depth,
 // connected by curved wall quads and the flat diameter wall. Fixed oblique
 // orthographic camera, mirrored for the two UI directions; no scroll-dependent distortion.
function portalMesh(radius,direction){
 if(!Number.isFinite(radius)||radius<=0||![-1,1].includes(direction))throw Error("ポータル形状の設定が不正です。");
 const depth=Math.min(12,radius*.5),c=Math.cos(Math.PI/5),sn=Math.sin(Math.PI/5),steps=24;
 const project=([x,y,z])=>[direction*(x*c-z*sn),y];
 const cap=z=>Array.from({length:steps+1},(_,i)=>{
  if(i===0)return [0,-radius,z];if(i===steps)return [0,radius,z];
  const a=Math.PI*i/steps;return [radius*Math.sin(a),-radius*Math.cos(a),z];
 });
 const back3=cap(0),front3=cap(depth),back=back3.map(project),front=front3.map(project);
 const walls=Array.from({length:steps},(_,i)=>{
  const a=Math.PI*(i+.5)/steps,normal=[Math.sin(a),-Math.cos(a),0];
  const light=.30+.56*Math.max(0,normal[0]*.65-normal[1]*.75);
  return {vertices:[back3[i],back3[i+1],front3[i+1],front3[i]],points:[back[i],back[i+1],front[i+1],front[i]],light};
 });
 const diameter=[back3[0],back3[steps],front3[steps],front3[0]];
 const particles=[[-.48,.35],[.18,.68],[.53,.29],[-.08,.82]].map(([v,u])=>project([u*radius,v*radius,depth]));
 return {depth,back3,front3,back,front,walls,diameter,particles};
}
function closestLayer(rows,origin,delta){
 const start=rows.find(r=>r.layer===origin);
 if(!start||!Number.isFinite(delta))return origin;
 const target=start.center+delta;
 return rows.reduce((best,r)=>Math.abs(r.center-target)<Math.abs(best.center-target)?r:best,start).layer;
}
return Object.freeze({MAX_WORLDS,normalize,sections,sectionFor,itemWorldId,validateItemWorld,segments,validateMoves,validateProjectMoves,planMove,append,command,portalMesh,closestLayer});
})();
if(typeof module!=="undefined"&&module.exports)module.exports=TokieTimelineWorlds;
