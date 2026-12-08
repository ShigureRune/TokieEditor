/* Local, deterministic pause analysis and conservative ripple-cut planner. */
const PauseAnalysis=(()=>{
"use strict";
const names={silence:"低音量・カット候補",margin:"余白（鑑賞・思考）",tail:"余韻（感情の持続）",lead:"溜め",intent:"演出保護",review:"要確認",rest:"会話の間",unused:"不要な間（手動）"};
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
 for(const r of manual)add(r.start,r.end,["margin","tail","lead","intent"].includes(r.type)?r.type:"intent","手動保護");
 for(const c of items){
  if(c.props?.visible===false)continue;
  const s=c.start,e=s+c.length,fx=c.workspaceEffects||{};
  if(e<=source.start||s>=end)continue;
  if(p.protectEmotion&&(fx.subtitle||Object.keys(fx).length||c.kind==="particle"))add(s,e,"intent","感情・演出アイテム");
  if(p.protectText&&c.kind==="text"){
   add(s,e,"intent","字幕表示中");
   if(/[！？!?…]/u.test(c.text||"")){add(s-p.lead,s,"lead","強調字幕の直前");add(e,e+p.tail,"tail","強調字幕の直後");}
  }
  if(c.id!==source.id&&p.protectEdits&&["image","video","psd"].includes(c.kind))for(const t of [s,e])if(t>source.start+.05&&t<end-.05)add(t-.25,t+.25,"review","映像アイテムの編集点");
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

/* Sound and editorial meaning are independent. Pixel features are evidence, not semantic recognition. */
function visualFeature(rgba,width,height,previous=null){
 if(!Number.isInteger(width)||!Number.isInteger(height)||width<2||height<2||rgba.length!==width*height*4)throw Error("映像フレーム形式が不正");
 const n=width*height,luma=new Float32Array(n),rgb=new Float32Array(n*3);
 let sum=0,sq=0,warm=0,edges=0,diff=0,upper=0;
 for(let i=0;i<n;i++){
  const r=rgba[4*i]/255,g=rgba[4*i+1]/255,b=rgba[4*i+2]/255,l=.2126*r+.7152*g+.0722*b;
  luma[i]=l;rgb[3*i]=r;rgb[3*i+1]=g;rgb[3*i+2]=b;sum+=l;sq+=l*l;
  if(i<Math.floor(height*.65)*width){upper++;if(r>b+.12&&r>g+.035&&r>.25)warm++;}
  if(i%width)edges+=Math.abs(l-luma[i-1]);if(i>=width)edges+=Math.abs(l-luma[i-width]);
  if(previous&&previous.length===rgb.length)diff+=Math.abs(rgb[3*i]-previous[3*i])+Math.abs(rgb[3*i+1]-previous[3*i+1])+Math.abs(rgb[3*i+2]-previous[3*i+2]);
 }
 const mean=sum/n;
 return {rgb,mean,contrast:Math.sqrt(Math.max(0,sq/n-mean*mean)),warm:warm/Math.max(1,upper),texture:edges/(2*n),change:previous&&previous.length===rgb.length?diff/(3*n):null};
}
/* Independent measurable signals, not semantic importance. Null denotes missing evidence.
 * Reuse existing audio frames and representative video samples; no additional decode.
 */
/* Subtitle features use existing timeline data, not OCR. Time arguments are absolute timeline seconds. */
function subtitleMetric(items,source,height,width,read){
 const origin=source.start,limit=origin+source.length,H=Math.max(1,height),W=Math.max(1,width);
 const entries=items.filter(c=>c.kind==="text"&&c.props?.visible!==false&&String(c.text||"").trim()&&Number.isFinite(c.start)&&Number.isFinite(c.length)&&c.length>0&&c.start<limit&&c.start+c.length>origin).slice().sort((a,b)=>a.start-b.start);
 const prefix=[];let maxEnd=-Infinity;for(const c of entries){maxEnd=Math.max(maxEnd,c.start+c.length);prefix.push(maxEnd);}
 const cache=new Map();let capped=false;
 function metric(range){
  const a=origin+range.start,b=origin+range.end,key=a+":"+b;if(cache.has(key))return cache.get(key);
  if(b<=a)return 0;
  let lo=0,hi=prefix.length;while(lo<hi){const mid=(lo+hi)>>1;if(prefix[mid]<=a)lo=mid+1;else hi=mid;}
  let result=0,active=0;
  for(let i=lo;i<entries.length&&entries[i].start<b;i++){
   const c=entries[i],s=Math.max(a,c.start),end=Math.min(b,c.start+c.length);if(end<=s)continue;
   if(active++>=128){capped=true;break;}
   const endAt=Math.max(s,end-Math.min(1e-6,(end-s)*.01)),mid=(s+endAt)/2;
   const samples=[s,mid,endAt].map(at=>{try{return read(c,at);}catch{return null;}});
   const visible=samples.filter(p=>p&&Number.isFinite(p.opacity)&&p.opacity>0);if(!visible.length)continue;
   const coverage=(end-s)/(b-a),size=Math.max(...visible.map(p=>clamp(Math.abs(p.fontSize*p.scale/100)/(H*.12),0,1)));
   let change=0;
   for(let j=1;j<samples.length;j++){
    const p=samples[j-1],q=samples[j];if(!p||!q||Math.max(p.opacity,q.opacity)<=0)continue;
    const elapsed=Math.max(.001,j===1?mid-s:endAt-mid),rate=.25/elapsed;
    for(const [k,normal] of [["fontSize",H*.08],["scale",100],["x",W*.12],["y",H*.12],["rotation",90],["opacity",100]]){
     if(Number.isFinite(p[k])&&Number.isFinite(q[k]))change=Math.max(change,clamp(Math.abs(q[k]-p[k])/normal*rate,0,1));
    }
   }
   // Static captions alone stay below the highlight threshold; abrupt animation can qualify.
   result=Math.max(result,Math.round(clamp(15*coverage+30*size+70*change,0,100)));
  }
  cache.set(key,result);return result;
 }
 metric.wasCapped=()=>capped;return metric;
}
function activityWindows(frames,samples,source,subtitle=null){
 const length=source.length,origin=source.start;
 if(!Number.isFinite(length)||length<=0||length>7200||!Number.isFinite(origin))throw Error("解析範囲が不正");
 const step=Math.max(2,length/240,...samples.map(f=>Math.max(0,f.end-f.start)));
 const count=Math.min(240,Math.ceil(length/step)),keys=["motion","detail","sound"];
 const bins=Array.from({length:count},(_,i)=>({start:i*step,end:i===count-1?length:Math.min(length,(i+1)*step),sum:[0,0,0],weight:[0,0,0]}));
 function add(f,k,value){
  if(value===null||!Number.isFinite(value)||!Number.isFinite(f.start)||!Number.isFinite(f.end)||f.end<=f.start)return;
  const a=Math.max(0,f.start),b=Math.min(length,f.end);if(b<=a)return;
  for(let i=Math.min(count-1,Math.floor(a/step));i<count&&bins[i].start<b;i++){
   const bin=bins[i],w=Math.max(0,Math.min(b,bin.end)-Math.max(a,bin.start));
   bin.sum[k]+=clamp(value,0,100)*w;bin.weight[k]+=w;
  }
 }
 for(const f of samples){add(f,0,f.change===null?null:f.change/.22*100);add(f,1,f.texture/.12*100);}
 for(const f of frames)add(f,2,(f.db+60)/48*100);
 return bins.map(bin=>{
  const values=bin.sum.map((s,k)=>bin.weight[k]>0?Math.round(s/bin.weight[k]):null),text=subtitle?subtitle(bin):null;
  return {start:origin+bin.start,end:origin+bin.end,...Object.fromEntries(keys.map((k,i)=>[k,values[i]])),text,score:highlightScore(values[0],values[1],values[2],text)};
 });
}
/* Detail describes spatial complexity, not a moment worth highlighting.
 * It may modestly reinforce observed motion, but cannot create activity alone.
 * Missing signals are not silently promoted or treated as measured zero.
 */
function highlightScore(motion,detail,sound,text){
 const visual=Number.isFinite(motion)?motion+(100-motion)*(motion/100)*(Number.isFinite(detail)?detail/100:0)*.4:null;
 const evidence=[visual,sound,text].filter(Number.isFinite);
 return evidence.length?Math.round(clamp(Math.max(...evidence),0,100)):null;
}
/* Bounded adaptive sampling. Times are relative to the selected timeline interval. */
const scanBudget=Object.freeze({coarse:240,quarter:120,frame:120});
function scanRanges(start,end,step,limit){
 if(!Number.isFinite(start)||!Number.isFinite(end)||end<=start||!Number.isFinite(step)||step<=0||!Number.isInteger(limit)||limit<1)return [];
 const count=Math.min(limit,Math.ceil((end-start)/step-1e-9)||1),stride=Math.max(step,(end-start)/count);
 return Array.from({length:count},(_,i)=>({start:start+i*stride,end:i===count-1?end:Math.min(end,start+(i+1)*stride)})).filter(x=>x.end>x.start+1e-9);
}
function scanMetric(f,frames,subtitle=null){
 // The existing 20 ms audio features are reused; binary search avoids rescanning all audio for each candidate.
 let lo=0,hi=frames.length;
 while(lo<hi){const mid=(lo+hi)>>1;if(frames[mid].end<=f.start)lo=mid+1;else hi=mid;}
 let weight=0,sum=0;
 for(let i=lo;i<frames.length&&frames[i].start<f.end;i++){const a=frames[i],w=Math.max(0,Math.min(a.end,f.end)-Math.max(a.start,f.start));if(Number.isFinite(a.db)){sum+=clamp((a.db+60)/48*100,0,100)*w;weight+=w;}}
 const motion=Number.isFinite(f.change)?Math.round(clamp(f.change/.22*100,0,100)):null,detail=Number.isFinite(f.texture)?Math.round(clamp(f.texture/.12*100,0,100)):null,sound=weight?Math.round(sum/weight):null;
 const text=subtitle?subtitle(f):null;
 return {motion,detail,sound,text,score:highlightScore(motion,detail,sound,text)};
}
function refineScan(samples,frames,step,budget,includeSteady=false,subtitle=null){
 const candidates=samples.map(f=>({f,...scanMetric(f,frames,subtitle),steady:f.change!==null&&f.change<.085&&f.mean>.055&&f.mean<.96&&f.contrast>.035&&f.texture>.004}))
  .filter(x=>x.f.end-x.f.start>step+1e-8);
 const high=candidates.filter(x=>x.score!==null&&x.score>=60).sort((a,b)=>b.score-a.score||a.f.start-b.f.start);
 const steady=includeSteady?candidates.filter(x=>x.steady&&!(x.score>=60)).sort((a,b)=>b.f.contrast-a.f.contrast||a.f.start-b.f.start):[];
 const out=[],used=new Set();let remaining=budget;
 function take(list,cap){let spent=0;for(const x of list){const f=x.f,n=Math.ceil((f.end-f.start)/step-1e-9);if(used.has(f)||n>remaining||n>cap-spent)continue;const ranges=scanRanges(f.start,f.end,step,n);if(ranges.length<2)continue;out.push({start:f.start,end:f.end,ranges});used.add(f);remaining-=ranges.length;spent+=ranges.length;}}
 take(steady,Math.floor(budget*.2));take(high,remaining);if(includeSteady)take(steady,remaining);
 return out.sort((a,b)=>a.start-b.start);
}
function adaptiveDetails(samples,frames,source,subtitle=null){
 return samples.map(f=>({start:source.start+f.start,end:source.start+f.end,level:f.level||1,...scanMetric(f,frames,subtitle)}));
}
function highlightCandidates(windows,limit=12,source=null){
 // Evidence spans are not scene durations. Rank representative peaks, then
 // construct bounded review windows around the sampled time.
 if(!Number.isInteger(limit)||limit<1)return [];
 const threshold=60,joinGap=.5,separation=3,groups=[];
 const valid=windows.filter(w=>Number.isFinite(w.start)&&Number.isFinite(w.end)&&w.end>w.start);
 if(!valid.length)return [];
 const from=source?.start??Math.min(...valid.map(w=>w.start)),to=source?source.start+source.length:Math.max(...valid.map(w=>w.end));
 if(!Number.isFinite(from)||!Number.isFinite(to)||to<=from)return [];
 const ordered=valid.filter(w=>Number.isFinite(w.score)&&w.score>=threshold&&w.start<to&&w.end>from).slice().sort((a,b)=>a.start-b.start||a.end-b.end);
 const span=w=>w.end-w.start;
 for(const w of ordered){
  let g=groups.at(-1);
  if(!g||w.start>g.end+joinGap+1e-8){g={start:w.start,end:w.end,peak:w,sampleCount:0};groups.push(g);}
  g.end=Math.max(g.end,w.end);g.sampleCount++;
  if(w.score>g.peak.score||w.score===g.peak.score&&(span(w)<span(g.peak)-1e-8||Math.abs(span(w)-span(g.peak))<=1e-8&&w.start<g.peak.start))g.peak=w;
 }
 const ranked=groups.map(g=>{
  const peak=g.peak,peakTime=clamp((peak.start+peak.end)/2,from,to);
  // A single frame gets context; a long run cannot become a two-minute candidate.
  const length=Math.min(to-from,clamp(g.end-g.start+4,6,12));
  const start=clamp(peakTime-length/2,from,to-length),end=start+length;
  return {...peak,start,end,peakTime,peakStart:peak.start,peakEnd:peak.end,evidenceStart:g.start,evidenceEnd:g.end,sampleCount:g.sampleCount,approximate:!(peak.level>=2)};
 }).sort((a,b)=>b.score-a.score||Number(a.approximate)-Number(b.approximate)||a.peakTime-b.peakTime);
 const chosen=[];
 for(const g of ranked){
  if(chosen.some(p=>Math.abs(g.peakTime-p.peakTime)<separation||g.start<p.end-1e-8&&g.end>p.start+1e-8))continue;
  chosen.push(g);if(chosen.length>=limit)break;
 }
 return chosen;
}
/* Independent chronological edit suggestions; no media edits, no semantic claims.
 * Allocate each minute a proportional share of the requested review budget.
 * Work needs measured moderate motion across >=2s of continuous evidence.
 */
function chronologicalCandidates(windows,source,target=900){
 const from=source?.start,to=from+source?.length;
 if(!Number.isFinite(from)||!Number.isFinite(to)||to<=from||to-from>7200||!Number.isFinite(target)||target<=0)return [];
 const budget=Math.min(target,to-from),block=60,rows=[],eps=1e-8;
 const valid=windows.filter(w=>Number.isFinite(w.start)&&Number.isFinite(w.end)&&w.end>w.start&&w.end>from&&w.start<to).slice().sort((a,b)=>a.start-b.start||a.end-b.end);
 const mid=w=>(w.start+w.end)/2,span=w=>w.end-w.start;
 const peakOrder=(a,b)=>b.score-a.score||span(a)-span(b)||a.start-b.start;
 for(let a=from;a<to-eps;a+=block){
  const b=Math.min(to,a+block),quota=budget*(b-a)/(to-from);
  const local=valid.filter(w=>w.start<b-eps&&w.end>a+eps);
  // Assign a high-scoring sample once, to the block containing its sampled midpoint.
  const high=local.filter(w=>Number.isFinite(w.score)&&w.score>=60&&clamp(mid(w),from,to-eps)>=a&&clamp(mid(w),from,to-eps)<b).sort(peakOrder)[0];
  const work=[];
  for(const w of local){
   if(!Number.isFinite(w.motion)||w.motion<5||w.motion>=60||!Number.isFinite(w.score)||w.score>=60)continue;
   const start=Math.max(a,w.start),end=Math.min(b,w.end);if(end-start<=eps)continue;
   const last=work.at(-1);
   if(last&&start<=last.end+eps){last.end=Math.max(last.end,end);last.samples.push(w);}
   else work.push({start,end,samples:[w]});
  }
  const workable=work.some(w=>span(w)>=Math.min(2,b-a)-eps);
  let hi=null;
  function make(kind,w,start,end,peakTime){
   return {...w,start,end,kind,peakTime,peakStart:w.start,peakEnd:w.end,approximate:!(w.level>=2)};
  }
  if(high){
   const len=Math.min(b-a,12,workable?quota*.55:quota);
   if(len>eps){
    const peakTime=clamp(mid(high),a,b-eps),start=clamp(peakTime-len/2,a,b-len);
    hi=make("highlight",high,start,start+len,peakTime);rows.push(hi);
   }
  }
  const remaining=Math.max(0,quota-(hi?span(hi):0));
  // Split moderate runs around the chosen highlight. The work preview stays
  // inside measured evidence and cannot overlap the highlight or adjacent blocks.
  const options=work.flatMap(run=>{
   const parts=hi&&run.start<hi.end&&run.end>hi.start?
    [[run.start,Math.min(run.end,hi.start)],[Math.max(run.start,hi.end),run.end]]:[[run.start,run.end]];
   return parts.filter(([s,e])=>e-s>=Math.min(2,b-a)-eps).map(([start,end])=>({...run,start,end}));
  }).sort((x,y)=>span(y)-span(x)||x.start-y.start);
  const best=options[0];
  if(best&&remaining>eps){
   const len=Math.min(span(best),20,remaining),center=(best.start+best.end)/2,start=center-len/2,end=start+len;
   const representative=best.samples.filter(w=>w.start<end&&w.end>start).sort((x,y)=>Math.abs(mid(x)-center)-Math.abs(mid(y)-center)||span(x)-span(y))[0];
   if(representative)rows.push(make("work",representative,start,end,clamp(mid(representative),start,end)));
  }
 }
 return rows.sort((a,b)=>a.start-b.start||a.end-b.end);
}
function visualGuards(samples,origin=0){
 const out=[];let run=null;
 function finish(){if(!run)return;if(run.end-run.start>=2-1e-8)out.push({start:origin+run.start,end:origin+run.end,type:"margin",reason:run.warm?"暖色の構図が持続する鑑賞候補（夕景など）":"安定した構図の鑑賞候補"});run=null;}
 for(const f of samples){
  const visible=f.mean>.055&&f.mean<.96&&f.contrast>.035&&f.texture>.004;
  const steady=f.change!==null&&f.change<.085&&f.end-f.start<=2.01;
  if(visible&&steady){if(run&&Math.abs(f.start-run.end)>1e-6)finish();if(!run)run={start:f.start,end:f.end,warm:false};else run.end=f.end;run.warm=run.warm||f.warm>.28;}
  else finish();
 }
 finish();
 for(let i=1;i<samples.length;i++){
  const f=samples[i],p=samples[i-1];
  if(p.change!==null&&p.change>.16&&f.change!==null&&f.change<.055&&f.contrast>.035&&f.end-f.start<=2.01&&f.mean>.055&&f.mean<.96)
   out.push({start:origin+f.start,end:origin+f.end,type:"tail",reason:"場面変化後に構図が落ち着く余韻候補"});
 }
 return out;
}
function editorial(items,source,p,manual=[],visual=[]){
 const out=context(items,source,p,manual);out.push(...visual);
 for(const c of items){
  if(c.props?.visible===false)continue;
  const start=c.start,end=start+c.length;
  if(["video","image","psd"].includes(c.kind))out.push({start,end,type:"review",reason:"映像の価値は未確定・カット前に鑑賞確認",uncertain:true});
  if(c.id!==source.id&&["audio","video"].includes(c.kind)&&!c.props?.muted&&(c.props?.volume??100)>0)
   out.push({start,end,type:"review",reason:"別音源が重なるため要確認",uncertain:true});
 }
 return out;
}
function assess(frames,source,p,guards=[]){
 p=settings(p);const origin=source.start,end=origin+source.length;
 const quiet=quietRuns(frames,p).map(q=>({start:origin+q.start,end:origin+q.end}));
 const coverage=Math.min(end,frames.length?origin+frames.at(-1).end:origin),candidates=[];
 const add=(a,b,type,reason,rank)=>{a=Math.max(origin,a);b=Math.min(end,b);if(b-a>1e-8)candidates.push({start:a,end:b,type,reason,rank});};
 for(const q of quiet){
  if(q.end-q.start<p.minSilence)add(q.start,q.end,"rest","短い会話・音の間",10);
  else{
   add(q.start,q.end,"silence","低音量のみ検出・不要かどうかは確認が必要",1);
   if(q.start>origin+.021)add(q.start,q.start+p.margin,"rest","直前の音の後に残す間",10);
   if(q.end<coverage-.021)add(q.end-Math.max(p.lead,p.margin),q.end,"lead","次の音の前の間",30);
  }
 }
 const ranks={review:15,lead:30,margin:40,tail:50,intent:60};
 for(const g of guards){
  if(g.uncertain){
   for(const q of quiet)if(overlap(q,g))add(Math.max(q.start,g.start),Math.min(q.end,g.end),"review",g.reason,15);
   if(coverage<end)add(Math.max(coverage,g.start),g.end,"review",g.reason,15);
  }else add(g.start,g.end,g.type,g.reason,g.reason==="手動保護"?100:(ranks[g.type]??15));
 }
 const points=[...new Set([origin,end,coverage,...quiet.flatMap(q=>[q.start,q.end]),...candidates.flatMap(g=>[g.start,g.end])])].sort((a,b)=>a-b);
 const ordered=candidates.sort((a,b)=>a.start-b.start);let j=0,k=0,active=[],rows=[];
 for(let i=1;i<points.length;i++){
  const a=points[i-1],b=points[i];if(b-a<1e-8||a<origin-1e-8||b>end+1e-8)continue;
  while(j<ordered.length&&ordered[j].start<b-1e-8)active.push(ordered[j++]);
  active=active.filter(g=>g.end>a+1e-8);
  while(k<quiet.length&&quiet[k].end<=a+1e-8)k++;
  const sound=b>coverage+1e-8?"unknown":quiet[k]&&overlap({start:a,end:b},quiet[k])?"quiet":"audible";
  const winner=active.reduce((best,g)=>!best||g.rank>best.rank?g:best,null);if(!winner)continue;
  const type=winner.type,reason=winner.reason,prev=rows.at(-1);
  if(prev&&Math.abs(prev.end-a)<1e-7&&prev.type===type&&prev.sound===sound&&prev.reason===reason)prev.end=b;
  else rows.push({start:a,end:b,type,reason,sound});
 }
 return rows.map(r=>r.type==="silence"&&r.end-r.start<p.minSilence?{...r,type:"rest",reason:"短い残余区間"}:r);
}
function canCut(row){return row.type==="unused"||row.type==="silence"&&row.sound==="quiet";}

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
return Object.freeze({names,defaults,settings,features,quietRuns,context,classify,visualFeature,visualGuards,subtitleMetric,activityWindows,scanBudget,scanRanges,scanMetric,refineScan,adaptiveDetails,highlightCandidates,chronologicalCandidates,editorial,assess,canCut,ranges,plan});
})();
if(typeof module!=="undefined"&&module.exports)module.exports=PauseAnalysis;
