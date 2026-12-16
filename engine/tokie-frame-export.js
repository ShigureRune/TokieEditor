/* Deterministic browser export. Media stays local; only the pinned encoder module
   is fetched on demand. No captureStream or wall-clock timestamps. */
const TokieFrameExport=(()=>{
"use strict";
const framePipeline=typeof module!=="undefined"&&module.exports?require("./renderer/frame.js"):TokieRenderFrame;
const audioEngine=typeof module!=="undefined"&&module.exports?require("./audio-engine.js"):TokieAudio;
const MAX_FPS=60,MAX_BYTES=128*1024*1024,MAX_AUDIO_BYTES=128*1024*1024,RATE=48000;
const MODULE_URL="https://cdn.jsdelivr.net/npm/mediabunny@1.65.2/dist/bundles/mediabunny.min.mjs";
let modulePromise;
function load(){return modulePromise??=(import(MODULE_URL).catch(e=>{modulePromise=null;throw Error("動画エンコーダーを読み込めません: "+e.message);}));}
function supported(env=globalThis,audio=false){return !!(env.VideoEncoder&&env.VideoFrame&&(!audio||(env.AudioEncoder&&(env.OfflineAudioContext||env.webkitOfflineAudioContext))));}
function countFrames(start,end,fps){
 if(![start,end,fps].every(Number.isFinite)||start<0||end<=start||fps<1||fps>MAX_FPS||end-start>120+1e-8)throw Error("フレーム書き出し範囲が不正です。");
 return Math.max(1,Math.ceil((end-start)*fps-1e-8));
}
function check(signal){if(signal?.aborted)throw signal.reason||Error("中断しました。");}
async function runFrames({start,end,fps,signal,render,add,onProgress=()=>{},yieldFrame=()=>new Promise(r=>setTimeout(r,0))}){
 const count=countFrames(start,end,fps);
 for(let i=0;i<count;i++){
  await framePipeline.confirm({signal,draw:()=>render(start+i/fps,i),commit:()=>add(i/fps,1/fps,i===0||i===count-1)});
  onProgress(i+1,count);
  if(i%2===0)await yieldFrame();
 }
 return count;
}
// Web Audio DynamicsCompressorNode uses a nominal 6 ms pre-delay at 48 kHz.
// Warm up stateful effects with up to 3 seconds of preceding clip audio, bounded
// by the clip start and the existing decoded-byte budget. Long history is approximate.
const COMP_DELAY_FRAMES=Math.round(.006*RATE),MAX_HISTORY=3;
function audioTiming(item,start,duration){
 const a=Math.max(start,item.start),b=Math.min(start+duration,item.end);
 if(b<=a)return null;
 const eq=item.effects?.audioEQ,comp=item.effects?.audioCompressor;
 const delay=comp&&comp.ratio!==1?COMP_DELAY_FRAMES:0;
 const active=!!delay||!!(eq&&[eq.low,eq.mid,eq.high].some(v=>v!==0));
 return {item,a,b,delay,history:active?Math.min(MAX_HISTORY,a-item.start):0};
}
// Each clip uses one automation chain so fades and pan do not restart at chunk boundaries.
async function mixAudio(lib,items,start,duration,levelAt,signal,env=globalThis){
 const AC=env.OfflineAudioContext||env.webkitOfflineAudioContext;
 if(!AC)throw Error("オフライン音声合成に非対応です。");
 const plans=items.map(item=>audioTiming(item,start,duration)).filter(Boolean);
 // Shared lead-in keeps all processed and unprocessed clips on one timeline.
 // Round to a rendering quantum; crop exactly this many samples afterwards.
 const leadFrames=Math.ceil(plans.reduce((n,p)=>Math.max(n,Math.ceil(p.history*RATE)+p.delay),0)/128)*128;
 const lead=leadFrames/RATE,length=Math.ceil(duration*RATE);
 const context=new AC(2,length+leadFrames,RATE);
 let bytes=0;
 for(const {item,a,b,delay,history} of plans){
  check(signal);
  const file=item.file||await (await fetch(item.url,{signal})).blob();
  const input=new lib.Input({source:new lib.BlobSource(file),formats:lib.ALL_FORMATS});
  try{
   const track=await input.getPrimaryAudioTrack();
   if(!track){if(item.kind==="audio")throw Error("音声トラックがありません: "+item.id);continue;}
   if(!await track.canDecode())throw Error("音声素材をデコードできません: "+item.id);
   const origin=await input.getFirstTimestamp(),sourceStart=origin+item.offset+(a-item.start)-history,sourceEnd=origin+item.offset+(b-item.start);
   const gain=context.createGain(),pan=context.createStereoPanner?.();
   // Match preview order: source -> EQ -> compressor -> pan -> clip gain.
   if(pan)pan.connect(gain);gain.connect(context.destination);
   const effectOutput=pan||gain,sourceInput=audioEngine.offlineEffectInput(context,effectOutput,item.effects);
   // Sample automation at fixed 120 Hz, independent of rendering speed.
   const steps=Math.max(1,Math.ceil((b-a)*120));
   for(let j=0;j<=steps;j++){
    const t=a+(b-a)*j/steps,v=levelAt(item.id,Math.min(t,b-1e-9));
    const at=lead+(t-start);
    gain.gain.setValueAtTime(Math.max(0,Math.min(1,v.gain)),at);
    if(pan)pan.pan.setValueAtTime(Math.max(-1,Math.min(1,v.pan)),at);
    else if(Math.abs(v.pan)>1e-6)throw Error("このブラウザはステレオパンに非対応です。");
   }
   // Prevent a filter or compressor tail from leaking past the clip boundary.
   if(sourceInput!==effectOutput)gain.gain.setValueAtTime(0,lead+(b-start));
   const sink=new lib.AudioBufferSink(track);
   for await(const {buffer,timestamp} of sink.buffers(sourceStart,sourceEnd)){
    check(signal);
    const lo=Math.max(sourceStart,timestamp),hi=Math.min(sourceEnd,timestamp+buffer.duration);
    if(hi<=lo)continue;
    bytes+=buffer.length*buffer.numberOfChannels*4;
    if(bytes>MAX_AUDIO_BYTES)throw Error("音声素材のデコード上限128MiBを超えました。区間を短くしてください。");
    const node=context.createBufferSource();node.buffer=buffer;node.connect(sourceInput);node.start(Math.max(0,lead+(a-start)-history-delay/RATE+(lo-sourceStart)),lo-timestamp,hi-lo);
   }
  }finally{input.dispose();}
 }
 check(signal);const buffer=await context.startRendering();check(signal);
 if(!leadFrames)return buffer;
 const cropped=context.createBuffer(2,length,RATE);
 for(let ch=0;ch<2;ch++)cropped.getChannelData(ch).set(buffer.getChannelData(ch).subarray(leadFrames,leadFrames+length));
 return cropped;
}
async function encode({canvas,start,end,fps,format,bitrate,signal,audioItems=null,levelAt,render,onProgress,onPhase=()=>{},library}){
 const count=countFrames(start,end,fps),duration=count/fps;
 if(!["mp4","webm"].includes(format))throw Error("動画形式が不正です。");
 check(signal);
 const lib=library||await load();check(signal);
 const codec=await lib.getFirstEncodableVideoCodec(format==="mp4"?["avc"]:["vp9","vp8"],{width:canvas.width,height:canvas.height,frameRate:fps});
 if(!codec)throw Error("選択した動画形式・解像度・FPSのWebCodecsエンコーダーに非対応です。");
 let audioCodec=null,buffer=null;
 if(audioItems!==null){
  audioCodec=await lib.getFirstEncodableAudioCodec(format==="mp4"?["aac"]:["opus"],{numberOfChannels:2,sampleRate:RATE,bitrate:128000});
  if(!audioCodec)throw Error("選択した形式の音声エンコーダーに非対応です。形式を変更するか音声を外してください。");
  onPhase("音声をオフライン合成中");buffer=await mixAudio(lib,audioItems,start,duration,levelAt,signal);
 }
 check(signal);
 const target=new lib.BufferTarget(),output=new lib.Output({target,format:format==="mp4"?new lib.Mp4OutputFormat():new lib.WebMOutputFormat()});
 let bytes=0,started=false;
 const packet=p=>{bytes+=p.data.byteLength;if(bytes>MAX_BYTES)throw Error("動画が128MiBを超えました。区間・画質を下げてください。");};
 const source=new lib.CanvasSource(canvas,{codec,quality:new lib.Quality({bitrate,bitrateMode:"variable"}),latencyMode:"quality",keyFrameInterval:2,onEncodedPacket:packet});
 output.addVideoTrack(source,{frameRate:fps});
 const audioSource=audioCodec?new lib.AudioBufferSource({codec:audioCodec,bitrate:128000,onEncodedPacket:packet}):null;
 if(audioSource)output.addAudioTrack(audioSource);
 const cancel=()=>{void output.cancel().catch(()=>{});};
 signal?.addEventListener("abort",cancel,{once:true});
 try{
  await output.start();started=true;check(signal);
  const frames=async()=>{await runFrames({start,end,fps,signal,render,add:(t,d,keyFrame)=>source.add(t,d,{keyFrame}),onProgress});source.close();};
  const audio=async()=>{if(audioSource){await audioSource.add(buffer);audioSource.close();}};
  await Promise.all([frames(),audio()]);
  check(signal);onPhase("最終エンコード中");await output.finalize();check(signal);
  if(!target.buffer||target.buffer.byteLength>MAX_BYTES)throw Error("動画の保存に失敗したか128MiBを超えました。");
  return new Blob([target.buffer],{type:"video/"+format});
 }catch(e){if(started&&output.state!=="finalized"&&output.state!=="canceled")await output.cancel().catch(()=>{});throw e;}
 finally{signal?.removeEventListener("abort",cancel);}
}
return Object.freeze({supported,countFrames,runFrames,mixAudio,encode,MAX_FPS,MAX_BYTES});
})();
if(typeof module!=="undefined"&&module.exports)module.exports=TokieFrameExport;
