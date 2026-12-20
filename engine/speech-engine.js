/* Local TTS adapters; no bundled voice libraries. */
const TokieSpeech=(()=>{
"use strict";
const vv="http://127.0.0.1:50021";
function talkStyles(data){
 if(!Array.isArray(data))throw Error("話者一覧が不正です。");
 const out=[],seen=new Set();
 for(const s of data){if(typeof s?.name!=="string"||!Array.isArray(s.styles))continue;for(const v of s.styles){if((v.type!==undefined&&v.type!=="talk"&&v.type!=="streaming_talk")||!Number.isSafeInteger(v.id)||v.id<0||typeof v.name!=="string"||seen.has(v.id))continue;seen.add(v.id);out.push({id:String(v.id),name:s.name+" / "+v.name,credit:"VOICEVOX:"+s.name});}}
 return out;
}
// Use the existing engine-discovered display names, never guess style IDs.
function characterVoiceGroups(provider,voices,current=""){
 const groups=[],byName=new Map(),seen=new Set();
 for(const v of voices||[]){
  if(typeof v?.id!=="string"||!v.id||typeof v.name!=="string"||seen.has(v.id))continue;
  if(provider==="voicevox"?(!/^\d+$/.test(v.id)||!Number.isSafeInteger(Number(v.id))):provider==="yukkuri"?!["reimu","marisa"].includes(v.id):true)continue;
  seen.add(v.id);
  const credit=provider==="voicevox"&&typeof v.credit==="string"&&v.credit.startsWith("VOICEVOX:")?v.credit.slice(9):"";
  const separator=v.name.lastIndexOf(" / "),name=provider==="voicevox"?(credit||(separator>=0?v.name.slice(0,separator):v.name)):v.name;
  const style=provider==="voicevox"?(v.name.startsWith(name+" / ")?v.name.slice(name.length+3):separator>=0?v.name.slice(separator+3):"標準"):"標準";
  let group=byName.get(name);
  if(!group){group={name,styles:[]};groups.push(group);byName.set(name,group);}
  group.styles.push({id:v.id,name:style});
 }
 if(current&&!seen.has(current))groups.unshift({name:"保存済みの話者（未取得）",unavailable:true,styles:[{id:current,name:"保存済みスタイル"}]});
 return groups;
}
function validateText(text){if(typeof text!=="string"||!text.trim()||text.length>5000||text.includes("\0"))throw Error("セリフは1〜5000文字で入力してください。");return text.trim();}
function isBridge(origin){const match=typeof origin==="string"&&origin.match(/^http:\/\/127\.0\.0\.1:(\d{1,5})$/);return !!match&&Number(match[1])>=1&&Number(match[1])<=65535;}
function bridgeOrigin(origin){if(!isBridge(origin))throw Error("ゆっくり音声は時描のローカル版で利用してください。");return origin;}
async function request(fetcher,url,opts={},read="json"){
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),120000);
 try{const res=await fetcher(url,{...opts,signal:controller.signal,credentials:"omit",redirect:"error",cache:"no-store"});if(!res.ok)throw Error("エンジン応答 HTTP "+res.status);return await res[read]();}
 finally{clearTimeout(timer);}
}
async function speakers(fetcher,provider,origin){
 if(provider==="voicevox"){try{return talkStyles(await request(fetcher,isBridge(origin)?origin+"/api/voicevox/speakers":vv+"/speakers"));}catch(e){throw Error("VOICEVOX Engineを起動して「起動・接続」を押してください。"+e.message);}}
 if(provider!=="yukkuri")throw Error("未対応エンジン");
 const data=await request(fetcher,bridgeOrigin(origin)+"/api/yukkuri/voices");
 if(!Array.isArray(data))throw Error("話者一覧が不正です。");
 return data.filter(s=>["reimu","marisa"].includes(s?.id)&&typeof s.name==="string").map(s=>({id:s.id,name:s.name,credit:"AquesTalkPlayer / "+s.name}));
}
function voiceOptions(raw={}){
 if(!raw||typeof raw!=="object"||Array.isArray(raw)||Object.keys(raw).some(k=>!["speedPercent","pitchPercent","intonationPercent"].includes(k)))throw Error("音声調整設定不正");
 const out={speedPercent:100,pitchPercent:100,intonationPercent:100,...raw};
 for(const [k,lo,hi] of [["speedPercent",50,200],["pitchPercent",90,110],["intonationPercent",0,200]])if(typeof out[k]!=="number"||!Number.isFinite(out[k])||out[k]<lo||out[k]>hi)throw Error("音声調整範囲外: "+k);
 return out;
}
function queryOptions(raw){const o=voiceOptions(raw);return {speedScale:o.speedPercent/100,pitchScale:Math.log2(o.pitchPercent/100),intonationScale:o.intonationPercent/100};}
function scriptRows(text,profiles){
 if(typeof text!=="string"||text.length>60000)throw Error("台本は6万文字以内");
 const rows=text.replace(/\r\n?/g,"\n").split("\n").filter(s=>s.trim());if(!rows.length||rows.length>30)throw Error("台本は1〜30行");
 return rows.map((line,i)=>{const m=line.match(/^([^:：]+)[:：](.*)$/);if(!m)throw Error((i+1)+"行目: キャラ名：セリフ");const name=m[1].trim(),hits=profiles.filter(p=>p.name===name);if(hits.length!==1)throw Error((i+1)+"行目: キャラ名が未登録または重複: "+name);return {profile:{...hits[0]},text:validateText(m[2])};});
}
async function synthesize(fetcher,provider,origin,voice,text,options){
 text=validateText(text);let blob;const adjustment=options===undefined?null:voiceOptions(options);
 if(provider==="voicevox"){
  if(!/^\d+$/.test(voice)||!Number.isSafeInteger(Number(voice)))throw Error("話者を選択してください。");
  if(isBridge(origin))blob=await request(fetcher,origin+"/api/voicevox/synthesis",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({voice,text,...(adjustment?{options:adjustment}:{})})},"blob");
  else{const q=await request(fetcher,vv+"/audio_query?text="+encodeURIComponent(text)+"&speaker="+voice,{method:"POST"});
  blob=await request(fetcher,vv+"/synthesis?speaker="+voice,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(adjustment?{...q,...queryOptions(adjustment)}:q)},"blob");}
 }else if(provider==="yukkuri"){
  if(adjustment&&Object.values(adjustment).some(v=>v!==100))throw Error("ゆっくりの話速・音高調整は未対応");
  if(!["reimu","marisa"].includes(voice))throw Error("話者を選択してください。");
  blob=await request(fetcher,bridgeOrigin(origin)+"/api/yukkuri/synthesis",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({voice,text})},"blob");
 }else throw Error("未対応エンジン");
 if(blob.size<44||blob.size>32*1024*1024)throw Error("WAVのサイズが不正です。");
 const a=new Uint8Array(await blob.slice(0,12).arrayBuffer());if(String.fromCharCode(...a.slice(0,4))!=="RIFF"||String.fromCharCode(...a.slice(8,12))!=="WAVE")throw Error("WAV応答ではありません。");
 return new Blob([blob],{type:"audio/wav"});
}
return Object.freeze({talkStyles,characterVoiceGroups,validateText,isBridge,bridgeOrigin,speakers,synthesize,voiceOptions,queryOptions,scriptRows});
})();
if(typeof module!=="undefined"&&module.exports)module.exports=TokieSpeech;
