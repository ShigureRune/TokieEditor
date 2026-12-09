/* Character profiles are reusable presets, not live references to clip styling. */
const TokieCharacters=(()=>{
"use strict";
const schema="tokie-characters/1",storageKey="tokie.characters.v1";
const captionFields=Object.freeze([
 ["outerWidth","外側縁取り幅","number",0,0,100],["outerColor","外側縁取り色","color","#ffffff"],
 ["gradient","文字グラデーション","checkbox",false],["gradientEnd","グラデーション終点色","color","#ffe18a"],["gradientAngle","グラデーション角度","number",180,0,360],
 ["captionBackground","字幕背景","checkbox",false],["backgroundColor","背景色","color","#000000"],["backgroundOpacity","背景不透明度 %","number",70,0,100],
 ["paddingX","背景左右余白 px","number",16,0,200],["paddingY","背景上下余白 px","number",8,0,200],["autoFit","指定幅に文字サイズを調整","checkbox",false]
].map(Object.freeze));
function captionStyle(raw={}){
 if(!raw||typeof raw!=="object"||Array.isArray(raw)||Object.keys(raw).some(k=>!captionFields.some(f=>f[0]===k)))throw Error("字幕装飾設定不正");
 const out={};
 for(const [k,label,type,d,min,max] of captionFields){
  const v=Object.hasOwn(raw,k)?raw[k]:d;
  if(type==="number"&&(typeof v!=="number"||!Number.isFinite(v)||v<min||v>max)||type==="checkbox"&&typeof v!=="boolean"||type==="color"&&(typeof v!=="string"||!/^#[0-9a-f]{6}$/i.test(v)))throw Error(label+" が不正");
  out[k]=v;
 }return out;
}
function decoration(p){
 const style=captionStyle(Object.fromEntries(captionFields.map(([k])=>[k,p[k]]).filter(([,v])=>v!==undefined)));
 return style.outerWidth||style.gradient||style.captionBackground||style.autoFit?style:null;
}
const captionPresets=Object.freeze({
 double:{label:"白黒二重縁",style:{outerWidth:4,outerColor:"#ffffff"}},
 gold:{label:"金色グラデーション",style:{gradient:true,gradientEnd:"#e89b31",outerWidth:3,outerColor:"#ffffff"}},
 dark:{label:"半透明背景",style:{captionBackground:true,backgroundOpacity:70,paddingX:20,paddingY:10}},
 fit:{label:"横幅に自動調整",style:{autoFit:true}}
});
function presetStyle(name){if(!Object.hasOwn(captionPresets,name))throw Error("字幕プリセット不正");return captionStyle(captionPresets[name].style);}
function fitSize(size,width,measure,minimum=8){
 if(!Number.isFinite(size)||!Number.isFinite(width)||width<=0||size<=0||typeof measure!=="function")return size;
 if(measure(size)<=width)return size;
 let lo=Math.min(minimum,size),hi=size;
 if(measure(lo)>width)return lo;
 for(let i=0;i<16;i++){const mid=(lo+hi)/2;if(measure(mid)<=width)lo=mid;else hi=mid;}
 return lo;
}

const fields=Object.freeze([
 ["name","名前","text","新規キャラクター"],["group","グループ","text",""],["color","識別色","color","#a68cf4"],
 ["provider","音声エンジン","select","voicevox",["voicevox","yukkuri"]],["voiceId","話者ID","text",""],
 ["speedPercent","話速 %（VOICEVOX）","number",100,50,200],["pitchPercent","声の高さ %（VOICEVOX）","number",100,90,110],["intonationPercent","抑揚 %（VOICEVOX）","number",100,0,200],["volume","音量 %","number",100,0,100],["pan","パン","number",0,-100,100],
 ["audioLayer","音声レイヤー (-1: 現在)","number",-1,-1,511],["caption","字幕を追加","checkbox",true],
 ["captionLayer","字幕レイヤー (-1: 音声の次)","number",-1,-1,511],
 ["font","字幕フォント","text",""],["fontSize","文字サイズ","number",64,8,400],
 ["textColor","字幕色","color","#ffffff"],["strokeColor","縁取り色","color","#000000"],["strokeWidth","縁取り幅","number",3,0,100],
 ["bold","太字","checkbox",true],["x","字幕X","number",0,-3840,3840],["y","字幕Y","number",400,-2160,2160],
 ["wrap","自動折返し","checkbox",false],["maxWidth","最大字幕幅","number",1600,1,16384],
 ["lineHeight","行間 %","number",100,10,500],["letterSpacing","文字間 px","number",0,-1000,1000],...captionFields
].map(Object.freeze));
function searchProfiles(list,query){const q=String(query||"").trim().toLocaleLowerCase("ja");return [...list].filter(p=>!q||[p.name,p.group,p.provider,p.voiceId].some(v=>String(v).toLocaleLowerCase("ja").includes(q))).sort((a,b)=>a.group.localeCompare(b.group,"ja")||a.name.localeCompare(b.name,"ja"));}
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
function subtitle(p){return {font:p.font,fontSize:p.fontSize,color:p.textColor,strokeColor:p.strokeColor,strokeWidth:p.strokeWidth,bold:p.bold,x:p.x,y:p.y,wrap:p.wrap,maxWidth:p.maxWidth,lineHeight:p.lineHeight??100,letterSpacing:p.letterSpacing??0};}
return Object.freeze({schema,storageKey,fields,searchProfiles,validId,defaults,normalize,decode,encode,layers,subtitle,captionFields,captionStyle,decoration,captionPresets,presetStyle,fitSize});
})();
if(typeof module!=="undefined"&&module.exports)module.exports=TokieCharacters;
