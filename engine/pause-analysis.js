/* Local, deterministic pause analysis and conservative ripple-cut planner. */
const PauseAnalysis=(()=>{
"use strict";
const names={silence:"無音",margin:"余白",tail:"余韻",lead:"溜め",intent:"意図的沈黙",review:"要確認"};
const defaults={threshold:-42,minSilence:1.5,margin:.4,tail:2,lead:.45,protectEmotion:true,protectText:true,protectEdits:true};
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x)),overlap=(a,b)=>a.start<b.end-1e-8&&a.end>b.start+1e-8;
function settings(v={}){
 const p={...defaults,...v};
 for(const [k,lo,hi] of [["threshold",-80,-10],["minSilence",.2,10],["margin",0,2],["tail",0,5],["lead",0,3]])if(!Number.isFinite(p[k])||p[k]<lo||p[k]>hi)throw Error("解析設定が範囲外: "+k);
 for(const k of ["protectEmotion","protectText","protectEdits"])if(typeof p[k]!=="boolean")throw Error("保護設定が不正");
 return p;
}
function features(channels,rate,offset=0,length=channels[0]?.length/rate-offset){
 if(!Array.isArray(channels)||!channels.length||channels.length>32||!Number.isFinite(rate)||rate<=0||!Number.isFinite(offset)||offset<0||!Number.isFinite(length)||length<=0||length>3600)throw Error("解析は1時間以内の音声区間に対応します。");
 const from=Math.round(offset*rate),to=Math.min(channels[0].length,Math.round((offset+length)*rate)),step=Math.max(1,Math.round(rate*.02)),frames=[];
 if(to<=from)throw Error("音声範囲がありません。");
 if(channels.some(c=>c.length!==channels[0].length))throw Error("チャンネル長が不一致");
 for(let i=from;i<to;i+=step){const j=Math.min(to,i+step);let rms=0,peak=0;
  for(const ch of channels){let sum=0;for(let k=i;k<j;k++){const v=ch[k];sum+=v*v;peak=Math.max(peak,Math.abs(v));}rms=Math.max(rms,Math.sqrt(sum/(j-i)));}
  frames.push({start:(i-from)/rate,end:(j-from)/rate,db:20*Math.log10(Math.max(1e-6,rms)),peak:20*Math.log10(Math.max(1e-6,peak))});
 }
 return frames;
}
function quietRuns(frames,p){
 const out=[];let run=null;
 for(const f of frames){const quiet=f.db<=p.threshold&&f.peak<=p.threshold+12;
  if(quiet){if(!run)run={start:f.start,end:f.end};else run.end=f.end;}
  else if(run){out.push(run);run=null;}
 }
 if(run)out.push(run);return out.filter(r=>r.end-r.start>=.06);
}
function context(items,source,p,manual=[]){
 const end=source.start+source.length,out=[];
 const add=(start,end,type,reason)=>{if(Number.isFinite(start)&&Number.isFinite(end)&&end>start)out.push({start,end,type,reason});};
 for(const r of manual)add(r.start,r.end,"intent","手動保護");
 for(const c of items){
  if(c.id===source.id||c.props?.visible===false)continue;
  const s=c.start,e=s+c.length,fx=c.workspaceEffects||{};
  if(e<=source.start||s>=end)continue;
  if(p.protectEmotion&&(fx.subtitle||Object.keys(fx).length||c.kind==="particle"))add(s,e,"intent","感情・演出アイテム");
  if(p.protectText&&c.kind==="text"){
   add(s,e,"intent","字幕表示中");
   if(/[！？!?…]/u.test(c.text||"")){add(s-p.lead,s,"lead","強調字幕の直前");add(e,e+p.tail,"tail","強調字幕の直後");}
  }
  if(p.protectEdits&&["image","video","psd"].includes(c.kind))for(const t of [s,e])if(t>source.start+.05&&t<end-.05)add(t-.25,t+.25,"review","映像アイテムの編集点");
 }
 return out;
}
function classify(frames,source,p,guards=[]){
 p=settings(p);const duration=frames.at(-1)?.end||0,origin=source.start,results=[];
 const priority={intent:4,review:3,tail:2,lead:1,margin:0,silence:0};
 for(const q of quietRuns(frames,p)){
  const start=origin+q.start,end=origin+q.end,len=end-start,local=[];
  const add=(a,b,type,reason)=>{a=Math.max(a,start);b=Math.min(b,end);if(b-a>1e-8)local.push({start:a,end:b,type,reason});};
  // Only a quiet gap bounded by audible material can have an inferred lead/tail.
  const before=q.start>.021,after=q.end<duration-.021;
  if(len<p.minSilence){add(start,end,"margin","短い自然な間");}
  else{
   const prev=frames[Math.max(0,Math.floor(q.start/.02)-2)];
   const strong=before&&prev&&prev.db>p.threshold+14;
   if(before)add(start,start+(strong?p.tail:Math.min(p.tail,p.margin)),"tail",strong?"直前の大きな音の余韻候補":"発話・音の後の保護");
   if(after)add(end-Math.max(p.lead,p.margin),end,"lead","次の音の直前");
  }
  for(const g of guards)if(overlap({start,end},g))add(g.start,g.end,g.type,g.reason);
  const points=[...new Set([start,end,...local.flatMap(g=>[g.start,g.end])])].sort((a,b)=>a-b);
  for(let i=1;i<points.length;i++){const a=points[i-1],b=points[i];if(b-a<1e-7)continue;
   const mid=(a+b)/2,g=local.filter(x=>mid>=x.start&&mid<x.end).sort((x,y)=>priority[y.type]-priority[x.type])[0];
   const type=g?.type||"silence",reason=g?.reason||"選択音源の低音量（映像・会話の意味は未判定）";
   const prev=results.at(-1);if(prev&&Math.abs(prev.end-a)<1e-7&&prev.type===type&&prev.reason===reason)prev.end=b;else results.push({start:a,end:b,type,reason});
  }
 }
 // Avoid a single huge list of tiny intervals and treat very short remnants as margin.
 return results.map(r=>r.type==="silence"&&r.end-r.start<.12?{...r,type:"margin",reason:"短い残余区間"}:r);
}
function ranges(rows,fps){
 if(!Number.isFinite(fps)||fps<=0)throw Error("fpsが不正");
 const sorted=rows.map(r=>({start:Math.ceil((r.start-1e-8)*fps)/fps,end:Math.floor((r.end+1e-8)*fps)/fps})).filter(r=>r.end-r.start>=1/fps-1e-8).sort((a,b)=>a.start-b.start),out=[];
 for(const r of sorted){if(!Number.isFinite(r.start)||!Number.isFinite(r.end)||r.start<0)throw Error("範囲が不正");const prev=out.at(-1);if(prev&&r.start<=prev.end+1e-8)prev.end=Math.max(prev.end,r.end);else out.push(r);}
 return out;
}
function plan(items,rows,{fps,nextId,maxTime=14400}){
 const cuts=ranges(rows,fps);if(!cuts.length)throw Error("カット可能な範囲がありません。");
 const total=items.reduce((n,c)=>Math.max(n,c.start+c.length),0);if(cuts.at(-1).end>total+1e-8)throw Error("タイムライン範囲外");
 const shift=t=>cuts.reduce((n,r)=>n+Math.max(0,Math.min(t,r.end)-r.start),0);
 const after=[];let id=nextId;
 for(const c of items){
  const s=c.start,e=s+c.length,hit=cuts.filter(r=>overlap({start:s,end:e},r));
  if(!hit.length){after.push({...c,start:s-shift(s)});continue;}
  // Do not retime an animation, particle simulation, fades, or any caption implicitly.
  if(c.kind==="text"||c.kind==="particle"||c.kind==="unsupported"||c.fadeIn||c.fadeOut||Object.keys(c.workspaceAnimation||{}).length||Object.keys(c.workspaceEffects||{}).length||Object.keys(c.ymAnim||{}).length)throw Error("カットが保護対象と重なっています: "+(c.name||c.text||c.id));
  const fragments=[];let left=s;
  for(const r of hit){if(r.start>left)fragments.push([left,Math.min(e,r.start)]);left=Math.max(left,r.end);}
  if(left<e)fragments.push([left,e]);
  let first=true;
  for(const [a,b] of fragments){
   if(b-a<1/fps-1e-8)throw Error("1フレーム未満の残片が生じます。範囲を調整してください。");
   const media=["video","audio"].includes(c.kind);
   const n={...c,id:first?c.id:++id,start:a-shift(a),length:b-a,offset:(c.offset||0)+(media?a-s:0)};
   first=false;after.push(n);
  }
 }
 if(after.length>10000||id>Number.MAX_SAFE_INTEGER-100000||after.some(c=>c.start< -1e-8||c.start+c.length>maxTime+1e-8))throw Error("プロジェクト上限超過");
 return {items:after,cuts,removed:cuts.reduce((n,r)=>n+r.end-r.start,0),maxId:id};
}
return Object.freeze({names,defaults,settings,features,quietRuns,context,classify,ranges,plan});
})();
if(typeof module!=="undefined"&&module.exports)module.exports=PauseAnalysis;
