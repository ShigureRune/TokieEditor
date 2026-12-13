/* Bounded local audio analysis. Never substitute silence for missing samples. */
const TokieAnalysisAudio=(()=>{
"use strict";
const URL="https://cdn.jsdelivr.net/npm/mediabunny@1.65.2/dist/bundles/mediabunny.min.mjs";
const db=n=>20*Math.log10(Math.max(1e-6,n)), clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const statusLabels={measured:"解析済み",silent:"無音（実測）",partial:"一部のみ解析済み",no_audio_track:"音声トラックなし",decode_failed:"音声デコード失敗",not_analyzed:"未解析（上限または未実行）"};
function accumulator(start,length){
 const step=Math.max(.02,Math.ceil(length/60000*1000)/1000),count=Math.ceil(length/step),bins=new Map();
 let lastTime=-Infinity,low=0,mid=0,rateSeen=null,channelsSeen=null;
 function push(channels,rate,timestamp){
  if(!channels.length||channels.length>32||!Number.isFinite(rate)||rate<=0||!Number.isFinite(timestamp)||channels.some(ch=>ch.length!==channels[0].length))throw Error("音声サンプル形式が不正です。");
  rateSeen=rateSeen===null||rateSeen===rate?rate:0;channelsSeen=channelsSeen===null||channelsSeen===channels.length?channels.length:0;
  const a=Math.max(0,Math.ceil((start-timestamp)*rate-1e-7)),b=Math.min(channels[0].length,Math.ceil((start+length-timestamp)*rate-1e-7));
  const alphaLow=1-Math.exp(-2*Math.PI*300/rate),alphaMid=1-Math.exp(-2*Math.PI*3000/rate);
  for(let i=a;i<b;i++){
   const t=timestamp+i/rate;if(t<=lastTime+.25/rate)continue;
   if(t-lastTime>2/rate){low=0;mid=0;}lastTime=t;
   const n=clamp(Math.floor((t-start)/step+1e-7),0,count-1);let r=bins.get(n);
   if(!r){r={sum:0,n:0,peak:0,lo:0,mi:0,hi:0,seconds:0};bins.set(n,r);}
   let v=0;for(const ch of channels){const x=ch[i];if(!Number.isFinite(x))throw Error("不正なPCM値");r.sum+=x*x;r.n++;r.peak=Math.max(r.peak,Math.abs(x));v+=x;}
   v/=channels.length;low+=alphaLow*(v-low);mid+=alphaMid*(v-mid);
   r.lo+=low*low;r.mi+=(mid-low)**2;r.hi+=(v-mid)**2;r.seconds+=1/rate;
  }
 }
 function finish(){
  const frames=[];let covered=0,peak=0,sum=0,total=0;
  for(const [i,r] of [...bins.entries()].sort((a,b)=>a[0]-b[0])){
   const a=i*step,b=Math.min(length,a+step),duration=b-a,coverage=Math.min(1,r.seconds/duration);
   // Keep incomplete bins separate; never label missing portions as quiet.
   if(coverage<.98)continue;
   const rms=Math.sqrt(r.sum/r.n);
   frames.push({start:a,end:b,sourceStart:start+a,sourceEnd:start+b,coverage,rms,peakLinear:r.peak,db:db(rms),peak:db(r.peak),bands:{low:Math.sqrt(r.lo/(r.n/(channelsSeen||1))),mid:Math.sqrt(r.mi/(r.n/(channelsSeen||1))),high:Math.sqrt(r.hi/(r.n/(channelsSeen||1)))}});
   covered+=duration;peak=Math.max(peak,r.peak);sum+=r.sum;total+=r.n;
  }
  const complete=frames.length===count&&covered>=length-.000001;
  return {frames,step,coverage:Math.min(1,covered/length),status:!frames.length?"not_analyzed":!complete?"partial":peak<=1e-6?"silent":"measured",rms:total?Math.sqrt(sum/total):null,peak:total?peak:null,sampleRate:rateSeen||null,channels:channelsSeen||null};
 }
 return {push,finish};
}
function summarize(frames,length,threshold=-42){
 const silence=[],changes=[],onsets=[],decays=[],speechCandidates=[],effectCandidates=[];let quiet=null,previous=null;
 const close=()=>{if(quiet&&quiet.end-quiet.start>=.5)silence.push(quiet);quiet=null;};
 for(const f of frames){
  if(previous&&f.start>previous.end+1e-6){close();previous=null;}
  if(f.db<=threshold&&f.peak<=threshold+12){if(!quiet)quiet={start:f.start,end:f.end};else quiet.end=f.end;}else close();
  if(previous){const delta=f.db-previous.db;if(Math.abs(delta)>=12){const event={time:f.start,deltaDb:delta,confidence:"heuristic"};changes.push(event);if(delta>0)onsets.push(event);else decays.push(event);if(delta>0&&f.peak>-12)effectCandidates.push({...event,reason:"急な高ピーク。効果音かは未判定"});}}
  if(f.db>threshold&&f.bands.mid>f.bands.low&&f.bands.mid>f.bands.high)speechCandidates.push({start:f.start,end:f.end,confidence:"low",reason:"中域優勢。発話の意味・有無は未確定"});
  previous=f;
 }close();
 // Merge adjacent acoustic candidates, not semantic speech recognition.
 const merged=[];for(const r of speechCandidates){const p=merged.at(-1);if(p&&r.start<=p.end+1e-6)p.end=r.end;else merged.push({...r});}
 return {silence,changes,onsets,decays,speechCandidates:merged,effectCandidates,acousticHighlights:onsets.filter(x=>x.deltaDb>=18),reverb:{status:"not_analyzed",reason:"残響時間の分離推定は未実装"},bpm:{status:"not_analyzed",value:null,beats:[]},bandMethod:"approximate one-pole low/mid/high filters at 300/3000 Hz; mono",duration:length,thresholdDbfs:threshold};
}
let modulePromise;
function load(){return modulePromise??=(import(URL).catch(e=>{modulePromise=null;throw e;}));}
async function analyze(blob,{start=0,length,mediaDuration=length,threshold=-42,cancel=()=>false,progress=()=>{},loadModule=load,Audio=globalThis.AudioContext||globalThis.webkitAudioContext}={}){
 if(!Number.isFinite(start)||start<0||!Number.isFinite(length)||length<=0||length>3600)throw Error("音響解析は1時間以内の区間に対応します。");
 const warnings=[],stop=()=>{if(cancel())throw Error("解析を中止しました。");};
 let input=null,trackConfirmed=false,streamFailed=false;
 const result=(status,method,data={})=>({schema:"tokie-audio-analysis/2",timeBase:"item-local-seconds",sourceOffset:start,length,status,method,warnings,...data,...(data.frames?{...summarize(data.frames,length,threshold)}:{})});
 try{
  stop();progress("音声トラックを確認中…",0);
  const mb=await loadModule();stop();input=new mb.Input({source:new mb.BlobSource(blob),formats:mb.ALL_FORMATS});
  const track=await input.getPrimaryAudioTrack();stop();
  if(!track)return result("no_audio_track","container-track-inspection");
  trackConfirmed=true;
  const acc=accumulator(start,length),sink=new mb.AudioSampleSink(track);
  let n=0;
  for await(const sample of sink.samples(start,start+length)){
   try{stop();const channels=Array.from({length:sample.numberOfChannels},(_,i)=>{const v=new Float32Array(sample.numberOfFrames);sample.copyTo(v,{format:"f32-planar",planeIndex:i});return v;});acc.push(channels,sample.sampleRate,sample.timestamp);}
   finally{sample.close();}
   if(++n%64===0){progress("音声を逐次デコード中…",clamp((sample.timestamp-start)/length,0,1));await new Promise(r=>setTimeout(r,0));}
  }
  stop();const data=acc.finish();if(data.frames.length){progress("音声解析完了",1);return result(data.status,"mediabunny-audio-track",data);}
  throw Error("対象範囲のPCMを取得できませんでした。");
 }catch(e){stop();streamFailed=true;warnings.push("音声トラック分離デコード: "+String(e.message||e));}
 finally{try{input?.dispose();}catch{}}
 // Whole-file decoding is safe only for bounded compressed and decoded size.
 if(!Audio||blob.size>32*1024*1024||!Number.isFinite(mediaDuration)||mediaDuration>300)
  return result(streamFailed&&trackConfirmed?"decode_failed":"not_analyzed","fallback-skipped",{reason:"標準デコードは32MiB・300秒以下に制限しています。"});
 let ac;
 try{
  stop();progress("標準音声デコードを再試行中…",0);
  ac=new Audio({sampleRate:16000});const buffer=await ac.decodeAudioData(await blob.arrayBuffer());stop();
  if(buffer.numberOfChannels>8||buffer.duration>301)throw Error("展開後の音声が上限を超えています。");
  const acc=accumulator(start,length);acc.push(Array.from({length:buffer.numberOfChannels},(_,i)=>buffer.getChannelData(i)),buffer.sampleRate,0);
  const data=acc.finish();if(!data.frames.length)throw Error("対象範囲の音声がありません。");
  progress("音声解析完了",1);return result(data.status,"web-audio",data);
 }catch(e){stop();warnings.push("標準デコード: "+String(e.message||e));return result("decode_failed","none");}
 finally{try{await ac?.close();}catch{}}
}
function legacyBins(data){
 const frames=data.frames||[],bins=frames.map(f=>({start:f.start,end:f.end,rms:f.rms,peak:f.peakLinear,dbfs:f.db}));
 return {...data,windowSeconds:data.step??null,bins,silence:data.silence||[],duration:data.length};
}
return Object.freeze({analyze,accumulator,summarize,legacyBins,statusLabels});
})();
if(typeof module!=="undefined"&&module.exports)module.exports=TokieAnalysisAudio;
