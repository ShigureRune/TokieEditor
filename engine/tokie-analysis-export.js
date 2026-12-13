/* Stable interchange records. All time coordinates are explicit; no analysis is performed here. */
const TokieAnalysisExport=(()=>{
"use strict";
function mapping(c,fps,sceneIndex){
 const start=c.start,offset=c.offset||0;
 return {itemId:c.id,assetId:c.asset??null,layer:c.layer,sceneIndex,fps,timelineStart:start,timelineEnd:start+c.length,sourceOffset:offset,playbackRate:1,rateModel:"constant",segments:[{timelineStart:start,timelineEnd:start+c.length,sourceStart:offset,sourceEnd:offset+c.length,rate:1}]};
}
function time(t,m){return {timelineSeconds:t,sourceSeconds:m.sourceOffset+t-m.timelineStart,timelineFrame:Math.round(t*m.fps),itemLocalSeconds:t-m.timelineStart};}
function candidates(result,ranked){
 const m=result.source.mapping,rows=result.rows||[],intersects=(a,b)=>a.start<b.end&&a.end>b.start;
 const related=(r,types)=>rows.filter(x=>intersects(r,x)&&types.includes(x.type));
 return ranked.map(r=>{const sample=(result.stages||[]).flatMap(x=>x.samples||[]).filter(x=>x.thumbnail&&Math.abs((m.timelineStart+x.sampleLocalTime)-r.peakTime)<Math.max(2,r.peakEnd-r.peakStart)).sort((a,b)=>Math.abs(m.timelineStart+a.sampleLocalTime-r.peakTime)-Math.abs(m.timelineStart+b.sampleLocalTime-r.peakTime))[0];return {...r,times:{start:time(r.start,m),end:time(r.end,m),peak:time(r.peakTime,m)},metrics:{motion:r.motion,detail:r.detail,sound:r.sound,text:r.text},availableMetrics:["motion","detail","sound","text"].filter(k=>Number.isFinite(r[k])),missingMetrics:["motion","detail","sound","text"].filter(k=>!Number.isFinite(r[k])),reasons:["motion","sound","text"].filter(k=>Number.isFinite(r[k])&&r[k]>=60),confidence:{kind:"heuristic-not-calibrated",temporal:r.approximate?"coarse":"refined",semantic:null},thumbnail:sample?.thumbnail??null,protection:related(r,["intent","review","margin","lead"]),rest:related(r,["tail","rest"]),cutCandidates:related(r,["silence","unused"]),analysisState:result.audio?.status??"not_analyzed"};});
}
function documents(result,ranked,version){
 const base={schema:"tokie-analysis-interchange/1",version,timeBase:"timeline-seconds",mapping:result.source.mapping,visualMapping:result.visualMapping??null,semanticAssessment:"not_analyzed"};
 const stages=(result.stages||[]).map(stage=>({...stage,samples:stage.samples.map(({thumbnailData,...s})=>s)}));
 return {highlight:{...base,candidates:candidates(result,ranked),activity:result.activity,details:result.details,mixed:result.mixed,scoreMethod:"max available motion (detail reinforcement), audio level, subtitle activity; not semantic importance"},frame:{...base,stages,counts:result.scanCounts,coarseStep:result.scanStep,status:result.visualStatus},audio:{...base,analysis:result.audio??{status:"not_analyzed"},frameTimeBase:"item-local-seconds"},scene:{...base,rows:result.rows,visualGuards:result.visual,manualProtection:result.manualProtection,classificationSettings:result.classificationSettings,visualStatus:result.visualStatus}};
}
return Object.freeze({mapping,time,candidates,documents});
})();
if(typeof module!=="undefined"&&module.exports)module.exports=TokieAnalysisExport;
