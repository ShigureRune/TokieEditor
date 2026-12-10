/* Declarative, local-only extensions: no script evaluation, network, or automatic execution. */
const TokiePlugins=(()=>{
"use strict";
const storageKey="tokie-plugins/1",schema="tokie-plugin/1",limit=32,maxSource=65536;
function object(v,keys){if(!v||typeof v!=="object"||Array.isArray(v)||Object.keys(v).some(k=>!keys.includes(k)))throw Error("プラグインの形式・項目が不正です。");}
function normalize(v,api){
 object(v,["schema","id","name","version","description","commands","builtin"]);
 if(v.schema!==schema||typeof v.id!=="string"||!/^[a-z][a-z0-9-]{0,47}$/.test(v.id)||typeof v.name!=="string"||!v.name.trim()||v.name.length>80||typeof v.version!=="string"||!/^\d{1,4}\.\d{1,4}\.\d{1,4}$/.test(v.version)||typeof v.description!=="string"||v.description.length>500||!Array.isArray(v.commands)||(v.builtin===undefined&&v.commands.length<1)||v.commands.length>32)throw Error("プラグインの定義が不正です。");
 if(v.builtin!==undefined&&(v.builtin!=="minecraft-ui-importer"||v.id!=="minecraft-ui-importer"||v.commands.length!==0))throw Error("未対応の組み込みプラグインです。");
 const commands=v.commands.map(s=>{if(typeof s!=="string"||s.length>1000||/[\r\n]/.test(s))throw Error("コマンドは1行1000文字以内です。");const c=api.parse(s);if(!["set","move"].includes(c.name)||c.args[0]!=="@s")throw Error("プラグインは選択中のアイテムへのmove/setのみ対応します。");api.edit(c.name,c.args,1,14400);return s;});
 return {schema,id:v.id,name:v.name,version:v.version,description:v.description,commands,...(v.builtin?{builtin:v.builtin}:{})};
}
function parse(source,api){if(typeof source!=="string"||source.length>maxSource)throw Error("定義は65536文字以内です。");return normalize(JSON.parse(source),api);}
function decode(source,api){
 if(source===null)return [];
 if(typeof source!=="string"||source.length>limit*maxSource)throw Error("プラグイン保存データが大きすぎます。");
 const rows=JSON.parse(source);if(!Array.isArray(rows)||rows.length>limit)throw Error("プラグイン保存データが不正です。");
 const ids=new Set();return rows.map(r=>{object(r,["plugin","enabled"]);const p=normalize(r.plugin,api);if(typeof r.enabled!=="boolean"||ids.has(p.id))throw Error("プラグイン保存データが不正です。");ids.add(p.id);return {plugin:p,enabled:r.enabled};});
}
function registry(storage,api){
 const list=()=>decode(storage.getItem(storageKey),api);
 const write=rows=>storage.setItem(storageKey,JSON.stringify(rows));
 const get=id=>{const row=list().find(r=>r.plugin.id===id);if(!row)throw Error("プラグインが見つかりません: "+id);return row;};
 function install(p){p=normalize(p,api);const rows=list();if(rows.some(r=>r.plugin.id===p.id))throw Error("同じIDが登録済みです。削除してから登録してください。");if(rows.length>=limit)throw Error("登録上限は32件です。");rows.push({plugin:p,enabled:false});write(rows);}
 function enable(id,enabled){if(typeof enabled!=="boolean")throw Error("有効状態が不正です。");const rows=list(),row=rows.find(r=>r.plugin.id===id);if(!row)throw Error("プラグインが見つかりません。");row.enabled=enabled;write(rows);}
 function remove(id){const rows=list();if(!rows.some(r=>r.plugin.id===id))throw Error("プラグインが見つかりません。");write(rows.filter(r=>r.plugin.id!==id));}
 function compile(id,items,selected,maxTime){const row=get(id);if(!row.enabled)throw Error("プラグインを有効にしてください。");if(row.plugin.builtin)throw Error("組み込みツールは編集コマンドとして実行できません。");return api.batch(row.plugin.commands,items,selected,maxTime);}
 function replace(p){p=normalize(p,api);const rows=list(),i=rows.findIndex(r=>r.plugin.id===p.id);if(i<0)throw Error("更新対象がありません。");const old=rows[i].plugin.version.split(".").map(Number),next=p.version.split(".").map(Number),diff=next.findIndex((n,j)=>n!==old[j]);if(diff<0||next[diff]<old[diff])throw Error("現在より新しいバージョンを指定してください。");rows[i]={plugin:p,enabled:false};write(rows);}
 function serialize(id){return JSON.stringify(get(id).plugin,null,2);}
 return {list,get,install,enable,remove,compile,replace,serialize};
}
// Capabilities are derived from the validated, explicitly enabled local manifest.
function builtinEnabled(storage,api,id,minimum="0.0.0"){
 try{
  const row=registry(storage,api).get(id);
  if(!row.enabled||row.plugin.builtin!==id)return false;
  const have=row.plugin.version.split(".").map(Number),need=minimum.split(".").map(Number);
  for(let i=0;i<3;i++){if(have[i]!==need[i])return have[i]>need[i];}
  return true;
 }catch{return false;}
}
const examples=()=>[
 {schema,id:"soft-opacity",name:"半透明",version:"1.0.0",description:"選択アイテムの不透明度を50%に変更",commands:["/set @s opacity 50"]},
 {schema,id:"center-image",name:"中央配置",version:"1.0.0",description:"選択アイテムのX・Yを0に変更",commands:["/set @s x 0","/set @s y 0"]},
 {schema,id:"caption-size",name:"字幕サイズ56",version:"1.0.0",description:"選択字幕の文字サイズを56に変更",commands:["/set @s fontSize 56"]}
];
return Object.freeze({schema,storageKey,parse,normalize,decode,registry,builtinEnabled,examples});
})();
if(typeof module!=="undefined"&&module.exports)module.exports=TokiePlugins;
