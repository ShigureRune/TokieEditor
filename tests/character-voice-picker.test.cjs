const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path"),S=require("../engine/speech-engine.js");
test("group discovered VOICEVOX speakers and styles without inventing IDs",()=>{
 const data=S.talkStyles([{name:"A / B",styles:[{id:0,name:"normal"},{id:11,name:"soft"},{id:7,name:"song",type:"sing"}]},{name:"C",styles:[{id:19,name:"normal"}]}]);
 assert.deepEqual(S.characterVoiceGroups("voicevox",data,"0"),[{name:"A / B",styles:[{id:"0",name:"normal"},{id:"11",name:"soft"}]},{name:"C",styles:[{id:"19",name:"normal"}]}]);
});
test("saved disconnected style is preserved and yukkuri uses provider IDs",()=>{
 assert.deepEqual(S.characterVoiceGroups("voicevox",[],"19"),[{name:"保存済みの話者（未取得）",unavailable:true,styles:[{id:"19",name:"保存済みスタイル"}]}]);
 const rows=S.characterVoiceGroups("yukkuri",[{id:"reimu",name:"霊夢"},{id:"marisa",name:"魔理沙"},{id:"0",name:"wrong"}],"marisa");
 assert.deepEqual(rows,[{name:"霊夢",styles:[{id:"reimu",name:"標準"}]},{name:"魔理沙",styles:[{id:"marisa",name:"標準"}]}]);
 assert.deepEqual(S.characterVoiceGroups("voicevox",[]),[]);
});
test("character settings keep hidden ID, explicit fetch and stale response guard",()=>{
 const html=fs.readFileSync(path.join(__dirname,"../index.html"),"utf8");
 for(const part of ['stored.type="hidden"','speaker.id="characterSpeaker"','style.id="characterStyle"','load.id="characterVoiceLoad"','TokieSpeech.speakers(fetch.bind(window),provider,location.origin)','if(token!==voiceRequest)return','inputs.provider.onchange=()=>{resetVoiceRequest();inputs.voiceId.value=""','p=>connected===p?voices:[]','inputs.voiceId.value=voice;drawVoices()'])assert.ok(html.includes(part),part);
 assert.ok(!html.includes("話者ID: VOICEVOXは取得したスタイルID"));
});
