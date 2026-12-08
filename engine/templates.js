/* Standalone project template container: magic, LE JSON length, JSON, raw media. */
const TokieTemplates=(()=>{
"use strict";
const schema="tokie-template/1",magic="TKTMPL1\n",maxMedia=512*1024*1024,maxHeader=32*1024*1024,copy=v=>JSON.parse(JSON.stringify(v));
function manifest(id,name,project,characters,media){return {schema,id,name,project:{...copy(project),position:0},characters:copy(characters),media:copy(media)};}
function validate(m,validateProject,decodeCharacters){
 if(!m||typeof m!=="object"||Array.isArray(m)||Object.keys(m).some(k=>!["schema","id","name","project","characters","media"].includes(k))||m.schema!==schema||typeof m.id!=="string"||!/^template_[a-z0-9_]{1,60}$/.test(m.id)||typeof m.name!=="string"||!m.name.trim()||m.name.length>200)throw Error("テンプレート形式不正");
 const state=validateProject(m.project),characters=decodeCharacters(m.characters);
 if(!Array.isArray(m.media)||m.media.length!==state.assets.length)throw Error("素材一覧不正");
 let total=0;const seen=new Set();
 for(let i=0;i<m.media.length;i++){
  const e=m.media[i],a=state.assets[i];
  if(!e||Object.keys(e).some(k=>!["id","size","type"].includes(k))||e.id!==a.id||seen.has(e.id)||!Number.isSafeInteger(e.size)||e.size<1||typeof e.type!=="string"||e.type.length>200||/[\x00-\x1f\x7f]/.test(e.type))throw Error("素材情報不正");
  seen.add(e.id);total+=e.size;if(total>maxMedia)throw Error("素材合計512MiB上限");
 }
 return {state,characters,total};
}
function merge(current,incoming,decodeCharacters){
 const old=new Map(current.map(c=>[c.id,c])),changed=incoming.filter(c=>old.has(c.id)&&JSON.stringify(old.get(c.id))!==JSON.stringify(c));
 return {merged:decodeCharacters({schema:"tokie-characters/1",characters:[...current.filter(c=>!incoming.some(x=>x.id===c.id)),...incoming]}),changed};
}
function checkBlobs(m,blobs){
 if(!blobs||Object.keys(blobs).length!==m.media.length)throw Error("素材本体一覧不正");
 for(const e of m.media)if(!(blobs[String(e.id)] instanceof Blob)||blobs[String(e.id)].size!==e.size)throw Error("素材本体のサイズ不一致");
}
function pack(m,blobs){
 checkBlobs(m,blobs);const json=new TextEncoder().encode(JSON.stringify(m));if(json.length>maxHeader)throw Error("テンプレート情報32MiB上限");
 const prefix=new Uint8Array(12);prefix.set(new TextEncoder().encode(magic));new DataView(prefix.buffer).setUint32(8,json.length,true);
 return new Blob([prefix,json,...m.media.map(e=>blobs[String(e.id)])],{type:"application/octet-stream"});
}
async function unpack(file,validateProject,decodeCharacters){
 if(!(file instanceof Blob)||file.size<12||file.size>12+maxHeader+maxMedia)throw Error("テンプレートファイルサイズ不正");
 const prefix=await file.slice(0,12).arrayBuffer(),b=new Uint8Array(prefix);
 if(new TextDecoder().decode(b.slice(0,8))!==magic)throw Error("テンプレート識別子不正");
 const n=new DataView(prefix).getUint32(8,true);if(!n||n>maxHeader||12+n>file.size)throw Error("テンプレートヘッダー不正");
 const m=JSON.parse(await file.slice(12,12+n).text()),{total}=validate(m,validateProject,decodeCharacters);
 if(file.size!==12+n+total)throw Error("素材データ長不一致");
 let pos=12+n;const blobs={};for(const e of m.media){blobs[String(e.id)]=file.slice(pos,pos+e.size,e.type);pos+=e.size;}
 return {manifest:m,blobs};
}
return Object.freeze({schema,maxMedia,manifest,validate,merge,checkBlobs,pack,unpack});
})();
if(typeof module!=="undefined"&&module.exports)module.exports=TokieTemplates;
