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

/* ZIP import reads only a bounded root manifest. Packaged scripts are never loaded. */
const maxZip=4*1024*1024,maxManifestBytes=maxSource*4,maxEntries=256,maxExpanded=64*1024*1024,maxEntry=16*1024*1024;
function zipCRC(bytes){let c=0xffffffff;for(const b of bytes){c^=b;for(let j=0;j<8;j++)c=(c>>>1)^((c&1)?0xedb88320:0);}return(c^0xffffffff)>>>0;}
async function zipManifest(buffer){
 const wanted=["manifest.json","plugin.json"];
 const v=new DataView(buffer),n=v.byteLength,fail=()=>{throw Error("ZIPの形式が不正、または未対応です。");};
 if(n<22||n>maxZip)fail();
 const u16=p=>v.getUint16(p,true),u32=p=>v.getUint32(p,true),bytes=(p,len)=>new Uint8Array(buffer,p,len),decoder=new TextDecoder("utf-8",{fatal:true});
 let end=-1;for(let p=n-22;p>=Math.max(0,n-65557);p--){if(u32(p)===0x06054b50&&p+22+u16(p+20)===n){end=p;break;}}
 if(end<0||u16(end+4)||u16(end+6)||u16(end+8)!==u16(end+10))fail();
 const count=u16(end+10),size=u32(end+12),start=u32(end+16);if(!count||count>maxEntries||start+size!==end)fail();
 let p=start,found=null,expanded=0;const names=new Set(),ranges=[];
 for(let i=0;i<count;i++){
  if(p+46>end||u32(p)!==0x02014b50)fail();
  const flags=u16(p+8),method=u16(p+10),crc=u32(p+16),packed=u32(p+20),length=u32(p+24),nl=u16(p+28),xl=u16(p+30),cl=u16(p+32),external=u32(p+38),offset=u32(p+42),next=p+46+nl+xl+cl;
  if(next>end||u16(p+34)||!nl)fail();
  const name=decoder.decode(bytes(p+46,nl)),directory=name.endsWith("/"),path=directory?name.slice(0,-1):name,parts=path.split("/");
  if(!path||name.includes("\\")||name.includes("\0")||name.startsWith("/")||/^[a-zA-Z]:/.test(name)||parts.some(part=>!part||part==="."||part==="..")||names.has(name))fail();
  names.add(name);p=next;
  const unixMode=external>>>16,fileType=unixMode&0xf000;if(fileType===0xa000||fileType!==0&&fileType!==(directory?0x4000:0x8000))fail();
  if(flags&~0x080e||![0,8].includes(method)||packed>maxZip||length>maxEntry||directory&&(packed||length)||method===0&&packed!==length||length&&packed===0||length>packed*500||expanded+length>maxExpanded)fail();
  expanded+=length;
  if(offset+30>start||u32(offset)!==0x04034b50)fail();
  const ln=u16(offset+26),lx=u16(offset+28),data=offset+30+ln+lx;
  if(data+packed>start||u16(offset+6)!==flags||u16(offset+8)!==method||decoder.decode(bytes(offset+30,ln))!==name)fail();
  if(!(flags&8)&&(u32(offset+14)!==crc||u32(offset+18)!==packed||u32(offset+22)!==length))fail();
  ranges.push([offset,data+packed]);
  if(!wanted.includes(name))continue;
  if(found||directory||!length||length>maxManifestBytes)fail();
  found={method,crc,packed,length,data};
 }
 if(p!==end)fail();ranges.sort((a,b)=>a[0]-b[0]);for(let i=1;i<ranges.length;i++)if(ranges[i][0]<ranges[i-1][1])fail();
 if(!found)throw Error("ZIP直下にmanifest.jsonまたはplugin.jsonがありません。配布用まとめZIPは先に展開してください。");
 const {method,crc,packed,length,data}=found;let out;
 if(method===0){if(packed!==length)fail();out=bytes(data,packed);}
 else{
  if(typeof DecompressionStream!=="function")throw Error("この環境ではZIP展開に未対応です。先にZIPを解凍してください。");
  const reader=new Blob([bytes(data,packed)]).stream().pipeThrough(new DecompressionStream("deflate-raw")).getReader();
  out=new Uint8Array(length);let pos=0;
  try{for(;;){const {done,value}=await reader.read();if(done)break;if(pos+value.length>length)fail();out.set(value,pos);pos+=value.length;}if(pos!==length)fail();}
  finally{try{await reader.cancel();}catch{}reader.releaseLock();}
 }
 if(zipCRC(out)!==crc)fail();return decoder.decode(out);
}
async function readFile(file,api){
 if(!file||typeof file.name!=="string"||!Number.isSafeInteger(file.size)||file.size<0)throw Error("ファイルを選択してください。");
 const isZip=/\.zip$/i.test(file.name);
 if(isZip){if(file.size>maxZip)throw Error("ZIPは4MiB以内です。");return parse(await zipManifest(await file.arrayBuffer()),api);}
 if(!/\.(json|tkplugin)$/i.test(file.name))throw Error("JSON・.tkplugin・ZIPのみ対応します。");
 if(file.size>maxManifestBytes)throw Error("定義ファイルが大きすぎます。");return parse(await file.text(),api);
}
function checkBuiltinVersion(p,supported){
 if(!p.builtin)return p;
 const a=p.version.split(".").map(Number),b=supported.version.split(".").map(Number);
 for(let i=0;i<3;i++){if(a[i]<b[i])return p;if(a[i]>b[i])throw Error("この本体の同梱Minecraftエンジンはv"+supported.version+"まで対応しています。v"+p.version+"の定義を読み込めません。対応する本体へ更新してください。");}
 return p;
}

const examples=()=>[
 {schema,id:"soft-opacity",name:"半透明",version:"1.0.0",description:"選択アイテムの不透明度を50%に変更",commands:["/set @s opacity 50"]},
 {schema,id:"center-image",name:"中央配置",version:"1.0.0",description:"選択アイテムのX・Yを0に変更",commands:["/set @s x 0","/set @s y 0"]},
 {schema,id:"caption-size",name:"字幕サイズ56",version:"1.0.0",description:"選択字幕の文字サイズを56に変更",commands:["/set @s fontSize 56"]}
];
return Object.freeze({schema,storageKey,parse,normalize,decode,registry,builtinEnabled,examples,readFile,checkBuiltinVersion,zipManifest});
})();
if(typeof module!=="undefined"&&module.exports)module.exports=TokiePlugins;
