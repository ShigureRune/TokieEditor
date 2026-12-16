/* Shared scene sampling and fixed-frame lifecycle; independent of DOM and encoder. */
const TokieRenderFrame=(()=>{
"use strict";
function activeClips(clips,at,include=()=>true){
 if(!Number.isFinite(at))throw Error("invalid scene time");
 return clips.filter(c=>c.start<=at&&at<c.start+c.length&&include(c)).sort((a,b)=>a.layer-b.layer||a.id-b.id);
}
function sampleScene({clips,at,include,mediaReady=()=>true,compile}){
 const compression=compile?.(at),active=activeClips(clips,at,include);
 const media=active.filter(c=>["image","video"].includes(c.kind)&&!c.portrait&&mediaReady(c));
 return {at,active,media,primary:media.at(-1)||null,compression};
}
function check(signal){if(signal?.aborted)throw signal.reason||Error("中断しました。");}
// Each stage must finish successfully before the next starts.
async function confirm({signal,prepare,draw,settle,present,validate,commit}){
 check(signal);
 for(const step of [prepare,draw,settle,present,validate]){
  if(step){await step();check(signal);}
 }
 if(commit){await commit();check(signal);}
}
return Object.freeze({activeClips,sampleScene,confirm,check});
})();
if(typeof module!=="undefined"&&module.exports)module.exports=TokieRenderFrame;
