/* Non-destructive dialogue replacement and reusable timeline captures. */
const TokieWorkflow=(()=>{
"use strict";
const copy=v=>JSON.parse(JSON.stringify(v));
const near=(a,b)=>Math.abs(a-b)<1e-7;
function captions(voice,items){
 return items.filter(c=>c.kind==="text"&&c.characterId===voice.characterId&&c.text===voice.text&&near(c.start,voice.start)&&near(c.length,voice.length));
}
function replacement(voice,subtitle,items,length,{fps,maxTime}){
 if(!voice||voice.kind!=="audio"||!voice.characterId||!Number.isFinite(length)||length<1/fps||voice.start+length>maxTime+1e-8||voice.offset!==0)throw Error("未トリムのキャラ音声と有効な音声長が必要");
 if(subtitle&&!captions(voice,[subtitle]).length)throw Error("対応字幕が一致しません");
 const targets=subtitle?[voice,subtitle]:[voice],ids=new Set(targets.map(c=>c.id));
 for(const c of targets)if(c.fadeIn>length||c.fadeOut>length)throw Error("新しい音声より長いフェードがあります");
 // Keep existing placements; flag any overlap created by extending a clip.
 const collisions=[];
 for(const c of targets)for(const other of items){
  if(ids.has(other.id)||other.layer!==c.layer)continue;
  const before=Math.max(0,Math.min(c.start+c.length,other.start+other.length)-Math.max(c.start,other.start));
  const after=Math.max(0,Math.min(c.start+length,other.start+other.length)-Math.max(c.start,other.start));
  if(after>before+1e-8)collisions.push(other.id);
 }
 return {length,collisions:[...new Set(collisions)]};
}
function capture(doc,ids,name){
 if(!doc||!Array.isArray(doc.items)||!Array.isArray(doc.assets)||typeof name!=="string"||!name.trim()||name.length>200)throw Error("テンプレート設定不正");
 const all=ids===null,chosen=new Set(ids||[]),items=doc.items.filter(c=>all||chosen.has(c.id));
 if(!items.length||!all&&items.length!==chosen.size)throw Error("保存するアイテムを選択してください");
 const groups=new Set(items.flatMap(c=>(c.groupPath||[]).map(g=>g.id)));
 if(doc.items.some(c=>!items.includes(c)&&(c.groupPath||[]).some(g=>groups.has(g.id))))throw Error("グループ全体を選択してください");
 const used=new Set(items.map(c=>c.asset).filter(a=>a!==null&&a!==undefined)),assets=doc.assets.filter(a=>used.has(a.id)),origin=all?0:Math.min(...items.map(c=>c.start));
 if(assets.length!==used.size)throw Error("素材参照が不正");
 const result={...copy(doc),name:name.trim(),position:0,assets:copy(assets),items:items.map(c=>({...copy(c),start:Math.max(0,c.start-origin)}))};if(!all){delete result.camera;delete result.cameraKeys;delete result.cameraView;delete result.cameraEffects;delete result.renderOrderMode;}return result;
}
return Object.freeze({captions,replacement,capture});
})();
if(typeof module!=="undefined"&&module.exports)module.exports=TokieWorkflow;
