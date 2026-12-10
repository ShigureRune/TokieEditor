/* Persistent local media cache for .tkie projects. Media stays on this device and origin. */
const TokieMediaStore=(()=>{
"use strict";
const databaseName="tokie-media-cache",storeName="files";
let databasePromise=null;
function open(){
 if(databasePromise)return databasePromise;
 databasePromise=new Promise((resolve,reject)=>{
  if(!globalThis.indexedDB){databasePromise=null;reject(Error("この環境では素材キャッシュを利用できません。"));return;}
  let blocked=false;const request=indexedDB.open(databaseName,1);
  request.onupgradeneeded=()=>{if(!request.result.objectStoreNames.contains(storeName))request.result.createObjectStore(storeName,{keyPath:"id"});};
  request.onsuccess=()=>{const db=request.result;if(blocked){db.close();return;}db.onversionchange=()=>{db.close();databasePromise=null;};resolve(db);};
  request.onerror=()=>{databasePromise=null;reject(request.error||Error("素材キャッシュを開けません。"));};
  request.onblocked=()=>{blocked=true;databasePromise=null;reject(Error("素材キャッシュが別の画面で使用中です。"));};
 });
 return databasePromise;
}
async function transact(mode,operation){
 const db=await open();
 return new Promise((resolve,reject)=>{
  let result,reason;
  let tx;
  try{tx=db.transaction(storeName,mode);operation(tx.objectStore(storeName),value=>{result=value;},error=>{reason=error;try{tx.abort();}catch{reject(error);}});}
  catch(error){reject(error);return;}
  tx.oncomplete=()=>resolve(result);
  tx.onabort=()=>reject(reason||tx.error||Error("素材キャッシュの保存に失敗しました。"));
  tx.onerror=()=>{};
 });
}
function freshId(){
 if(globalThis.crypto?.randomUUID)return crypto.randomUUID();
 const bytes=crypto.getRandomValues(new Uint8Array(16));
 return Array.from(bytes,value=>value.toString(16).padStart(2,"0")).join("");
}
async function put(file,id){
 if(!(file instanceof Blob)||!Number.isSafeInteger(file.size)||file.size<1)throw Error("空または無効な素材です。");
 const ref=id||freshId(),name=typeof file.name==="string"?file.name:"素材";
 await transact("readwrite",(store,done,fail)=>{
  const request=store.put({id:ref,name,type:file.type||"application/octet-stream",size:file.size,lastModified:Number(file.lastModified)||0,blob:file});
  request.onsuccess=()=>done(ref);request.onerror=()=>fail(request.error||Error("素材キャッシュを書き込めません。"));
 });
 return ref;
}
async function get(id){
 if(typeof id!=="string"||! /^[a-f0-9-]{16,64}$/i.test(id))return null;
 const record=await transact("readonly",(store,done,fail)=>{
  const request=store.get(id);request.onsuccess=()=>done(request.result||null);request.onerror=()=>fail(request.error||Error("素材キャッシュを読み取れません。"));
 });
 if(!record||!(record.blob instanceof Blob)||record.blob.size!==record.size||typeof record.name!=="string")return null;
 const file=new File([record.blob],record.name,{type:record.type||record.blob.type||"application/octet-stream",lastModified:record.lastModified||0});
 return {file,size:record.size,type:record.type||""};
}
return Object.freeze({put,get});
})();
