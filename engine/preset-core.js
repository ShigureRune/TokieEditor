/* Portable timeline presets; pure validation and insertion planning. */
const PresetCore=(()=>{
"use strict";
const schema="ai-workspace-preset/1",copy=v=>JSON.parse(JSON.stringify(v));
const duration=p=>p.items.reduce((n,c)=>Math.max(n,c.start+c.length),0);
function manifest(id,name,category,project,target="timeline"){
 return {schema,id,name,category,target,project:copy(project),files:Object.fromEntries(project.assets.map(a=>[String(a.id),"assets/"+a.id+"_"+a.name.replace(/[\\/:*?"<>|\x00-\x1f]/g,"_").slice(0,200)]))};
}
function validate(m,validateProject){
 if(!m||typeof m!=="object"||m.schema!==schema||typeof m.id!=="string"||!/^[a-zA-Z0-9_-]{1,80}$/.test(m.id)||typeof m.name!=="string"||!m.name.trim()||m.name.length>200||typeof m.category!=="string"||m.category.length>80||!["timeline","selection"].includes(m.target)||Object.keys(m).some(k=>!["schema","id","name","category","project","files","target"].includes(k)))throw Error("プリセット形式が不正です。");
 // Preserve existing preset records; standalone legacy project files are not accepted.
 const project=m.project?.schema==="ai-workspace-project/1"?{...m.project,schema:"tokie-project/1"}:m.project;
 const state=validateProject(project),seen=new Set();
 if(!m.files||typeof m.files!=="object"||Array.isArray(m.files)||Object.keys(m.files).length!==state.assets.length)throw Error("素材一覧が不正です。");
 for(const a of state.assets){const p=m.files[String(a.id)];if(typeof p!=="string"||!/^assets\/[0-9]+_[^/\\:\x00-\x1f]+$/.test(p)||p.length>300||seen.has(p))throw Error("素材相対パスが不正です。");seen.add(p);}
 return state;
}
function insertPlan(state,existing,{mode,position,layerCount,nextId,fps,maxTime}){
 if(state.items.some(c=>c.worldMoves?.length))throw Error("次元分割を解除してからプリセットを挿入してください。");
 const span=duration(state),end=duration({items:existing}),frame=x=>Math.round(x*fps)/fps;
 if(!["end","start","cursor"].includes(mode)||span<=0)throw Error("空のプリセットは挿入できません。");
 const at=mode==="end"?Math.ceil((end-1e-9)*fps)/fps:mode==="start"?0:frame(position),shift=mode==="start"?Math.ceil(span*fps-1e-9)/fps:0;
 if(at<0||Math.max(end+shift,at+span)>maxTime+1e-8)throw Error("最大時間超過");
 const overlaps=mode==="cursor"?existing.filter(c=>c.start<at+span&&c.start+c.length>at):[],base=overlaps.length?Math.max(...overlaps.map(c=>c.layer))+1:0;
 const count=Math.max(layerCount,base+state.layerCount);if(count>512)throw Error("レイヤー上限");
 let id=nextId;const map=new Map(),assets=state.assets.map(a=>{map.set(a.id,++id);return {...a,id};});
 const groupIds=new Map();const items=state.items.map(c=>{const start=frame(at+c.start),length=Math.max(1/fps,frame(at+c.start+c.length)-start);if(start+length>maxTime+1e-8)throw Error("時間超過");const x=copy(c);if(x.groupPath?.length)x.groupPath=x.groupPath.map(g=>{if(!groupIds.has(g.id))groupIds.set(g.id,"g_insert_"+(++id));return {...g,id:groupIds.get(g.id)};});return {...x,id:++id,asset:c.asset==null?null:map.get(c.asset),start,length,fadeIn:Math.min(length,c.fadeIn||0),fadeOut:Math.min(length,c.fadeOut||0),layer:base+c.layer};});
 if(id>Number.MAX_SAFE_INTEGER-100000)throw Error("ID上限");
 return {assets,items,shift,at,layerCount:count,maxId:id};
}
return Object.freeze({schema,copy,duration,manifest,validate,insertPlan});
})();
if(typeof module!=="undefined"&&module.exports)module.exports=PresetCore;
