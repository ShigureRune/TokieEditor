/* Character profiles are reusable presets, not live references to clip styling. */
const TokieCharacters=(()=>{
"use strict";
const schema="tokie-characters/1",storageKey="tokie.characters.v1";
const fields=Object.freeze([
 ["name","名前","text","新規キャラクター"],["group","グループ","text",""],["color","識別色","color","#a68cf4"],
 ["provider","音声エンジン","select","voicevox",["voicevox","yukkuri"]],["voiceId","話者ID","text",""],
 ["volume","音量 %","number",100,0,100],["pan","パン","number",0,-100,100],
 ["audioLayer","音声レイヤー (-1: 現在)","number",-1,-1,511],["caption","字幕を追加","checkbox",true],
 ["captionLayer","字幕レイヤー (-1: 音声の次)","number",-1,-1,511],
 ["font","字幕フォント","text",""],["fontSize","文字サイズ","number",64,8,400],
 ["textColor","字幕色","color","#ffffff"],["strokeColor","縁取り色","color","#000000"],["strokeWidth","縁取り幅","number",3,0,100],
 ["bold","太字","checkbox",true],["x","字幕X","number",0,-3840,3840],["y","字幕Y","number",400,-2160,2160],
 ["wrap","自動折返し","checkbox",false],["maxWidth","最大字幕幅","number",1600,1,16384]
].map(Object.freeze));
function validId(id){return typeof id==="string"&&/^char-[a-f0-9]{32}$/.test(id);}
function defaults(id){if(!validId(id))throw Error("キャラクターID不正");return {id,...Object.fromEntries(fields.map(([k,l,t,v])=>[k,v]))};}
function normalize(p){
 if(!p||typeof p!=="object"||Array.isArray(p)||!validId(p.id)||Object.keys(p).some(k=>k!=="id"&&!fields.some(f=>f[0]===k)))throw Error("キャラクター設定不正");
 const out=defaults(p.id);
 for(const [key,label,type,d,a,b] of fields){
  const v=Object.hasOwn(p,key)?p[key]:d;
  if(type==="number"&&(typeof v!=="number"||!Number.isFinite(v)||v<a||v>b||(/Layer$/.test(key)&&!Number.isInteger(v))))throw Error(label+" の値が不正");
  if(type==="checkbox"&&typeof v!=="boolean")throw Error(label+" の値が不正");
  if(type==="color"&&(typeof v!=="string"||!/^#[a-f0-9]{6}$/i.test(v)))throw Error(label+" の色が不正");
  if(type==="text"&&(typeof v!=="string"||v.length>200||/[\x00-\x1f]/.test(v)))throw Error(label+" の文字列が不正");
  if(type==="select"&&!a.includes(v))throw Error(label+" の選択が不正");
  out[key]=v;
 }
 out.name=out.name.trim();if(!out.name)throw Error("名前を入力してください");
 if(out.voiceId!==""&&(out.provider==="voicevox"?(!/^\d{1,16}$/.test(out.voiceId)||!Number.isSafeInteger(Number(out.voiceId))):!["reimu","marisa"].includes(out.voiceId)))throw Error("話者ID不正");
 return out;
}
function decode(doc){
 if(!doc||doc.schema!==schema||!Array.isArray(doc.characters)||doc.characters.length>100||Object.keys(doc).some(k=>!["schema","characters"].includes(k)))throw Error("キャラクターファイル不正");
 const seen=new Set();return doc.characters.map(p=>{const n=normalize(p);if(seen.has(n.id))throw Error("ID重複");seen.add(n.id);return n;});
}
function encode(list){return {schema,characters:decode({schema,characters:list})};}
function layers(p,current){const audio=p.audioLayer<0?current:p.audioLayer,caption=p.captionLayer<0?audio+1:p.captionLayer;if(!Number.isInteger(audio)||audio<0||audio>511||(p.caption&&(caption>511||caption===audio)))throw Error("音声・字幕レイヤーを確認してください");return {audio,caption};}
function subtitle(p){return {font:p.font,fontSize:p.fontSize,color:p.textColor,strokeColor:p.strokeColor,strokeWidth:p.strokeWidth,bold:p.bold,x:p.x,y:p.y,wrap:p.wrap,maxWidth:p.maxWidth};}
return Object.freeze({schema,storageKey,fields,validId,defaults,normalize,decode,encode,layers,subtitle});
})();
if(typeof module!=="undefined"&&module.exports)module.exports=TokieCharacters;
