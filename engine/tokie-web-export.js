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
function bitrate(width,height,fps,quality){
 const factor={fast:.055,standard:.1,high:.18}[quality];
 if(!factor||![width,height,fps].every(v=>Number.isFinite(v)&&v>0))throw Error("画質設定が不正です。");
 return Math.round(Math.max(500000,Math.min(40000000,width*height*fps*factor)));
}
async function open({element,fps,audio,signal,prepare,env=globalThis}){
 if(!supported(env))throw Error("領域キャプチャ対応のデスクトップ版Chrome / Edgeが必要です。");
 if(signal?.aborted)throw Error("中断しました。");
 // Must be called from the user's click before any awaited operation.
 const stream=await env.navigator.mediaDevices.getDisplayMedia({
  video:{displaySurface:"browser",frameRate:{ideal:fps,max:fps}},
  audio:!!audio,preferCurrentTab:true,selfBrowserSurface:"include",
  surfaceSwitching:"exclude",monitorTypeSurfaces:"exclude",systemAudio:"exclude"
 });
 try{
  if(signal?.aborted)throw Error("中断しました。");
  const track=stream.getVideoTracks()[0];
  if(!track||track.getSettings().displaySurface!=="browser"||typeof track.cropTo!=="function")
   throw Error("画面全体ではなく、時描を開いている現在のタブを選択してください。");
  if(audio&&!stream.getAudioTracks().length)throw Error("タブの音声共有を有効にしてください。無音出力なら音声のチェックを外せます。");
  await prepare();
  if(signal?.aborted)throw Error("中断しました。");
  // cropTo rejects capture of any other tab. Never fall back to full-tab recording.
  await track.cropTo(await env.CropTarget.fromElement(element));
  if(signal?.aborted||track.readyState!=="live")throw Error("画面共有が中断されました。");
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
 const abort=()=>fail(Error("中断しました。"));
 const ended=()=>fail(Error("画面共有が終了しました。"));
 const tracks=stream.getTracks();
 recorder.ondataavailable=e=>{if(e.data?.size){bytes+=e.data.size;if(bytes>MAX_BYTES)fail(Error("出力が512 MiBを超えました。区間を分けてください。"));else chunks.push(e.data);}};
 recorder.onerror=e=>fail(e.error||Error("動画エンコードに失敗しました。"));
 recorder.onstop=()=>{if(!finished)fail(Error("録画が途中で停止しました。"));resolveStop();};
 signal?.addEventListener("abort",abort,{once:true});
 for(const t of tracks)t.addEventListener("ended",ended,{once:true});
 try{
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
return Object.freeze({supported,chooseMime,dimensions,bitrate,open,record,MAX_SECONDS,MAX_BYTES});
})();
if(typeof module!=="undefined"&&module.exports)module.exports=TokieWebExport;
