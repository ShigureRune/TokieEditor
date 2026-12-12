/* Browser-only export of the actual composited preview using self-tab Region Capture.
   No media is uploaded. Recording is real-time, not an offline frame renderer. */
const TokieWebExport=(()=>{
"use strict";
const MAX_BYTES=512*1024*1024,MAX_SECONDS=600;
function supported(env=globalThis){
 return !!(env.isSecureContext&&env.navigator?.mediaDevices?.getDisplayMedia&&env.CropTarget?.fromElement&&env.MediaRecorder?.isTypeSupported);
}
function mimeTypes(format,audio){
 if(format==="webm")return audio?["video/webm;codecs=vp9,opus","video/webm;codecs=vp8,opus","video/webm"]:["video/webm;codecs=vp9","video/webm;codecs=vp8","video/webm"];
 if(format==="mp4")return audio?["video/mp4;codecs=avc1.42001f,mp4a.40.2","video/mp4"]:["video/mp4;codecs=avc1.42001f","video/mp4"];
 throw Error("出力形式が不正です。");
}
function chooseMime(format,audio,Recorder=globalThis.MediaRecorder){
 return mimeTypes(format,audio).find(type=>Recorder?.isTypeSupported(type))||null;
}
function dimensions(width,height,availableWidth,availableHeight){
 if(![width,height,availableWidth,availableHeight].every(v=>Number.isFinite(v)&&v>0))throw Error("画面サイズが不正です。");
 const scale=Math.min(1,availableWidth/width,availableHeight/height);
 return [Math.max(1,width*scale),Math.max(1,height*scale)];
}
// Preserve the aspect ratio and never grow an active capture. The sharing UI
// itself can shrink the available viewport after the recorder has started.
function captureDimensions(width,height,availableWidth,availableHeight,previous=null){
 const [w,h]=dimensions(width,height,availableWidth,availableHeight);
 if(!previous)return [w,h];
 const scale=Math.min(1,w/previous[0],h/previous[1]);
 return previous.map(v=>Math.max(1,v*scale));
}
function bitrate(width,height,fps,quality){
 const factor={fast:.055,standard:.1,high:.18}[quality];
 if(!factor||![width,height,fps].every(v=>Number.isFinite(v)&&v>0))throw Error("画質設定が不正です。");
 return Math.round(Math.max(500000,Math.min(40000000,width*height*fps*factor)));
}
function abortError(signal){return signal?.reason instanceof Error&&signal.reason.name!=="AbortError"?signal.reason:Error("中断しました。");}
async function withTimeout(work,signal,message,ms=15000){
 let timer,abort;
 try{
  return await Promise.race([Promise.resolve().then(work),new Promise((_,reject)=>{
   timer=setTimeout(()=>reject(Error(message)),ms);
   abort=()=>reject(abortError(signal));
   signal?.addEventListener("abort",abort,{once:true});if(signal?.aborted)abort();
  })]);
 }finally{clearTimeout(timer);signal?.removeEventListener("abort",abort);}
}
async function open({element,fps,audio,signal,prepare,onPhase=()=>{},env=globalThis}){
 if(!supported(env))throw Error("領域キャプチャ対応のデスクトップ版Chrome / Edgeが必要です。");
 if(signal?.aborted)throw Error("中断しました。");
 // Must be called from the user's click before any awaited operation.
 let stream;
 const focus=typeof env.CaptureController==="function"?new env.CaptureController():null;
 onPhase("permission");
 try{
  stream=await env.navigator.mediaDevices.getDisplayMedia({
   video:{displaySurface:"browser",frameRate:{ideal:fps,max:fps}},
   audio:!!audio,preferCurrentTab:true,selfBrowserSurface:"include",
   surfaceSwitching:"exclude",monitorTypeSurfaces:"exclude",systemAudio:"exclude",...(focus?{controller:focus}:{})
  });
 }catch(error){throw Error("画面共有の開始: "+(error.name||"Error")+" / "+error.message);}
 // Keep the current editor tab focused. A browser may already have applied focus.
 try{focus?.setFocusBehavior("no-focus-change");}catch{}

 try{
  if(signal?.aborted)throw abortError(signal);
  const track=stream.getVideoTracks()[0];
  if(!track||track.getSettings().displaySurface!=="browser"||typeof track.cropTo!=="function")
   throw Error("画面全体ではなく、時描を開いている現在のタブを選択してください。");
  if(audio&&!stream.getAudioTracks().length)throw Error("タブの音声共有を有効にしてください。無音出力なら音声のチェックを外せます。");
  onPhase("prepare");
  await withTimeout(prepare,signal,"プレビューの準備がタイムアウトしました。",30000);
  if(signal?.aborted)throw abortError(signal);
  if(track.readyState!=="live")throw Error("ブラウザがプレビュー準備中に共有を終了しました。");
  onPhase("crop");
  // cropTo rejects capture of any other tab. Never fall back to full-tab recording.
  try{await withTimeout(async()=>track.cropTo(await env.CropTarget.fromElement(element)),signal,"領域の切り抜きがタイムアウトしました。");}
  catch(error){if(signal?.aborted)throw abortError(signal);throw Error("プレビュー領域の取得: "+(error.name||"Error")+" / "+error.message);}
  if(signal?.aborted)throw abortError(signal);
  if(track.readyState!=="live")throw Error("ブラウザが領域取得中に共有を終了しました。");
  onPhase("ready");
  return stream;
 }catch(error){for(const track of stream.getTracks())track.stop();throw error;}
}
async function record({stream,format,audio,quality,fps,width,height,signal,play,env=globalThis}){
 const mimeType=chooseMime(format,audio,env.MediaRecorder);
 if(!mimeType)throw Error("このブラウザは選択した出力形式に対応していません。WebMをお試しください。");
 if(signal?.aborted)throw Error("中断しました。");
 const recorder=new env.MediaRecorder(stream,{mimeType,videoBitsPerSecond:bitrate(width,height,fps,quality),...(audio?{audioBitsPerSecond:128000}:{})});
 const chunks=[];let bytes=0,finished=false,failure=null;
 let resolveStop,rejectFailure;
 const stopped=new Promise(resolve=>{resolveStop=resolve;});
 const failed=new Promise((_,reject)=>{rejectFailure=reject;});
 const fail=error=>{if(!failure){failure=error;rejectFailure(error);}};
 const abort=()=>fail(abortError(signal));
 const ended=event=>fail(Error("ブラウザが"+(event?.target?.kind==="audio"?"音声":"映像")+"の共有を終了しました。"));
 const tracks=stream.getTracks();
 recorder.ondataavailable=e=>{if(e.data?.size){bytes+=e.data.size;if(bytes>MAX_BYTES)fail(Error("出力が512 MiBを超えました。区間を分けてください。"));else chunks.push(e.data);}};
 recorder.onerror=e=>fail(e.error||Error("動画エンコードに失敗しました。"));
 recorder.onstop=()=>{if(!finished)fail(Error("録画が途中で停止しました。"));resolveStop();};
 signal?.addEventListener("abort",abort,{once:true});
 for(const t of tracks)t.addEventListener("ended",ended,{once:true});
 try{
  if(tracks.some(t=>t.readyState!=="live"))throw Error("録画開始前に共有が終了しました。");
  recorder.start(1000);
  await Promise.race([Promise.resolve().then(play),failed]);
  if(failure)throw failure;
  finished=true;recorder.stop();
  await Promise.race([stopped,failed]);
  if(!bytes)throw Error("動画データが生成されませんでした。");
  const actual=recorder.mimeType||mimeType;
  if(!actual.toLowerCase().startsWith("video/"+format))throw Error("出力形式が一致しません。");
  return new env.Blob(chunks,{type:actual});
 }finally{
  signal?.removeEventListener("abort",abort);
  for(const t of tracks)t.removeEventListener("ended",ended);
  finished=true;
  if(recorder.state!=="inactive")try{recorder.stop();}catch{}
 }
}
return Object.freeze({supported,chooseMime,dimensions,captureDimensions,bitrate,open,record,MAX_SECONDS,MAX_BYTES});
})();
if(typeof module!=="undefined"&&module.exports)module.exports=TokieWebExport;
