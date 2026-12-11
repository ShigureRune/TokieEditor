/* Local Minecraft package host. Only the exact reviewed v0.15.1 archive is accepted.
   No arbitrary external scripts; this is a compatibility host, not a sandbox. */
(function(g){"use strict";
const KEY="tokie-minecraft-approved-zip/1",ID="minecraft-ui-importer",BASE={"schema":"tokie-plugin/1","id":"minecraft-ui-importer","name":"Minecraft UI / Audio / Particle / Item / Block / Entity Importer","version":"0.15.0","description":"ローカルJARのGUI・音源・3D粒子・アイテム・6面PNGブロック・3Dエンティティ・純正グリント。 エンティティ部位ポーズ編集。 部位別アニメーション・JAR/ZIP内モーションJSON。 ウォーデンJava定義の静的抽出。 ウォーデン動的モーション・発光。 複数エンティティ静的抽出・部位拡縮。","commands":[],"builtin":"minecraft-ui-importer"};
const APPROVED=Object.freeze({"0e17a8c6624579498b67a907a59bfcf4d7d1c7c16b980b3cf2b244753e3f232f":"0.15.1"});
const paths=["manifest.json","engine/minecraft-java-extractor.js","engine/minecraft-ui-importer.js","engine/tokie-minecraft-render-hooks.js"];
const limit=576*1024;
let active=BASE,status="同梱版 v"+BASE.version;
const storage=()=>g.localStorage;
function versionAtLeast(have,need){const a=have.split(".").map(Number),b=need.split(".").map(Number);for(let i=0;i<3;i++)if(a[i]!==b[i])return a[i]>b[i];return true;}
async function digest(buf){if(!g.crypto?.subtle)throw Error("ZIP更新にはHTTPSまたはlocalhostが必要です。");return Array.from(new Uint8Array(await g.crypto.subtle.digest("SHA-256",buf)),n=>n.toString(16).padStart(2,"0")).join("");}
async function inspect(buf,plugins,commands){
 if(!(buf instanceof ArrayBuffer)||buf.byteLength>limit||buf.byteLength<22)throw Error("独立ZIPのサイズが不正です。");
 const hash=await digest(buf),expected=APPROVED[hash];if(!expected)return null;
 const data=await Promise.all(["package.json",...paths].map(p=>plugins.zipManifest(buf,[p])));
 const [metaText,manifestText,...code]=data,meta=JSON.parse(metaText),manifest=plugins.parse(manifestText,commands);
 if(meta.schema!=="tokie-plugin-package/2"||meta.hostApi!=="tokie-minecraft-bridge/2"||meta.id!==ID||manifest.id!==ID||manifest.builtin!==ID||meta.version!==expected||manifest.version!==expected)throw Error("Minecraftパッケージの定義が不正です。");
 const encoder=new TextEncoder();
 for(let i=0;i<paths.length;i++)if(await digest(encoder.encode(data[i+1]))!==meta.sha256[paths[i]])throw Error("パッケージ内SHA-256不一致: "+paths[i]);
 return {manifest,code,hash};
}
function to64(buf){let s="",b=new Uint8Array(buf);for(let i=0;i<b.length;i+=8192)s+=String.fromCharCode(...b.subarray(i,i+8192));return btoa(s);}
function from64(s){if(typeof s!=="string"||s.length>Math.ceil(limit/3)*4)throw Error("保存ZIPが不正です。");return Uint8Array.from(atob(s),x=>x.charCodeAt(0)).buffer;}
function hasSaved(){try{return storage().getItem(KEY)!==null;}catch{return false;}}
function stage(buf){storage().setItem(KEY,to64(buf));}
function reset(){storage().removeItem(KEY);}
function sync(plugins,commands,manifest,install){
 const r=plugins.registry(storage(),commands),rows=r.list(),i=rows.findIndex(x=>x.plugin.id===ID);
 if(i<0){if(install)r.install(manifest);return;}
 const old=rows[i];if(old.plugin.builtin!==ID){if(install)throw Error("同じIDの別定義を先に削除してください。");return;}
 if(old.plugin.version===manifest.version||!install&&versionAtLeast(manifest.version,old.plugin.version))return;
 rows[i]={plugin:plugins.normalize(manifest,commands),enabled:false};storage().setItem(plugins.storageKey,JSON.stringify(rows));
}
function fallback(plugins,commands){active=BASE;try{sync(plugins,commands,BASE,false);}catch(e){status+=" / 登録同期: "+e.message;}}
function renderReady(h){return h?.api==="tokie-minecraft-render/1"&&["normalizeEntityPose","normalizeEntityMotion","newEntityMotion","motionTime","sampleEntityMotion","editEntityMotion","entityMotionForParts","isWardenParts","normalizeWarden","wardenFrame","combineWardenMotion","wardenLayers","applyWardenLayers","applyEntityPose"].every(k=>typeof h.entity?.[k]==="function")&&["parseSprite","billboardPose","billboardRows","drawBillboards"].every(k=>typeof h.particle?.[k]==="function")&&["defaults","normalize","validateTexture","supported","offset","tile","renderer"].every(k=>typeof h.glint?.[k]==="function");}
async function execute(pkg){
 const token={},prior={hooks:g.TokieMinecraftRenderHooks,glint:g.TokieMinecraftGlint,java:TokieMinecraftJava,ui:TokieMinecraftUI};g.__tokieApprovedMinecraft=token;
 const code="(()=>{\n"+pkg.code.join("\n;\n")+"\n;globalThis.__tokieApprovedMinecraft.result={java:TokieMinecraftJava,ui:TokieMinecraftUI};\n})();";
 const url=URL.createObjectURL(new Blob([code],{type:"text/javascript"})),script=document.createElement("script");
 try{
  await new Promise((ok,bad)=>{script.onload=ok;script.onerror=()=>bad(Error("独立コードの読み込み失敗"));script.src=url;document.head.append(script);});
  const r=token.result,h=g.TokieMinecraftRenderHooks;
  if(!r||typeof r.java?.readModel!=="function"||typeof r.ui?.open!=="function"||typeof r.ui?.loadEntity!=="function"||!renderReady(h)||h===prior.hooks||g.TokieMinecraftGlint!==h.glint)throw Error("独立コードの公開API不一致");
  TokieMinecraftJava=r.java;TokieMinecraftUI=r.ui;
  return ()=>{TokieMinecraftJava=prior.java;TokieMinecraftUI=prior.ui;g.TokieMinecraftRenderHooks=prior.hooks;g.TokieMinecraftGlint=prior.glint;};
 }catch(e){TokieMinecraftJava=prior.java;TokieMinecraftUI=prior.ui;g.TokieMinecraftRenderHooks=prior.hooks;g.TokieMinecraftGlint=prior.glint;throw e;}
 finally{script.remove();URL.revokeObjectURL(url);delete g.__tokieApprovedMinecraft;}
}
async function boot(plugins,commands){
 let restore=null;
 try{
  if(new URLSearchParams(g.location.search).get("tokieMcSafe")==="1"){status="セーフ起動：同梱版";fallback(plugins,commands);return;}
  const raw=storage().getItem(KEY);if(raw===null){fallback(plugins,commands);return;}
  const pkg=await inspect(from64(raw),plugins,commands);if(!pkg)throw Error("未承認のZIP");
  restore=await execute(pkg);sync(plugins,commands,pkg.manifest,true);active=pkg.manifest;status="独立版 v"+active.version+" 読み込み済み";
 }catch(e){if(restore)restore();status="独立ZIPの起動失敗："+e.message+" / 同梱版に復帰";fallback(plugins,commands);}
}
const api=Object.freeze({inspect,stage,reset,hasSaved,boot,fallback,manifest:()=>active,status:()=>status,supports:min=>versionAtLeast(active.version,min),digest,KEY});
g.TokieMinecraftHost=api;if(typeof module==="object"&&module.exports)module.exports=api;
})(globalThis);
