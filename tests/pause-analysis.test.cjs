const test=require("node:test"),assert=require("node:assert/strict"),pa=require("../engine/pause-analysis.js");
test("quiet windows across channels and protected categories",()=>{
 const rate=1000,a=new Float32Array(10000),b=new Float32Array(10000);a.fill(.5,0,1000);b.fill(.5,8000,10000);
 const frames=pa.features([a,b],rate),source={id:1,start:10,length:10},p=pa.settings();
 const guards=pa.context([{id:2,kind:"text",start:14,length:1,text:"！？",workspaceEffects:{subtitle:{preset:"void"}}}],source,p,[{start:16,end:16.5}]);
 const rows=pa.classify(frames,source,p,guards);
 assert.ok(rows.some(x=>x.type==="tail"));assert.ok(rows.some(x=>x.type==="lead"));assert.ok(rows.some(x=>x.type==="intent"));assert.ok(rows.some(x=>x.type==="silence"));
 assert.ok(rows.every(x=>x.type!=="silence"||x.end<=16||x.start>=16.5));
});
test("ripple across media preserves source offsets and does not mutate input",()=>{
 const items=[{id:1,kind:"video",start:0,length:10,offset:3,layer:0},{id:2,kind:"audio",start:0,length:10,offset:1,layer:1},{id:3,kind:"text",start:8,length:1,layer:2}];
 const out=pa.plan(items,[{start:2,end:4},{start:3,end:5}],{fps:60,nextId:3});
 assert.equal(out.removed,3);assert.equal(out.items.length,5);assert.equal(out.items[1].offset,8);assert.equal(out.items[1].start,2);assert.equal(out.items[3].offset,6);assert.equal(out.items[4].start,5);assert.equal(items[0].length,10);
 assert.equal(new Set(out.items.map(c=>c.id)).size,5);
});
test("prevent unsafe splits and preserve frame boundaries",()=>{
 const items=[{id:1,kind:"video",start:0,length:10,workspaceAnimation:{x:{values:[0,10]}}}];
 assert.throws(()=>pa.plan(items,[{start:2,end:4}],{fps:60,nextId:1}));
 const r=pa.ranges([{start:1.011,end:2.019}],30)[0];assert.ok(r.start>=1.011&&r.end<=2.019);
 assert.throws(()=>pa.settings({threshold:0}));
});

test("editorial meaning independent of sound; unknown video not an automatic cut",()=>{
 const source={id:1,start:0,length:15},p=pa.settings(),a=new Float32Array(15000);a.fill(.2,5000,10000);
 const frames=pa.features([a],1000),items=[{id:1,kind:"video",start:0,length:15}];
 const guards=pa.editorial(items,source,p,[{start:3,end:12,type:"margin"}],[{start:12,end:15,type:"tail",reason:"景色の余韻"}]);
 const rows=pa.assess(frames,source,p,guards);
 assert.ok(rows.some(r=>r.type==="margin"&&r.sound==="audible"));
 assert.ok(rows.some(r=>r.type==="margin"&&r.sound==="quiet"));
 assert.ok(rows.some(r=>r.type==="tail"));assert.ok(rows.some(r=>r.type==="review"));assert.ok(rows.every(r=>!pa.canCut(r)));
 const unknown=pa.assess([],source,p,guards);assert.ok(unknown.some(r=>r.type==="margin"&&r.sound==="unknown"));assert.ok(unknown.every(r=>!pa.canCut(r)));
 assert.ok(pa.assess(frames,source,p,[]).some(r=>pa.canCut(r)));assert.ok(!pa.canCut({type:"margin",sound:"quiet"}));
});
test("steady warm nonflat image generates viewing candidate, black does not",()=>{
 const w=64,h=36,pixels=new Uint8ClampedArray(w*h*4);
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){const i=(y*w+x)*4;pixels[i]=y<20?225:80;pixels[i+1]=y<20?125:45;pixels[i+2]=y<20?50:20;pixels[i+3]=255;}
 const f=pa.visualFeature(pixels,w,h),same=pa.visualFeature(pixels,w,h,f.rgb);
 assert.ok(same.warm>.28);assert.equal(same.change,0);
 const rows=pa.visualGuards([{...f,start:0,end:1},{...same,start:1,end:2},{...same,start:2,end:3},{...same,start:3,end:4}],10);
 assert.ok(rows.some(r=>r.type==="margin"&&r.start===11&&r.end===14));
 const black=new Uint8ClampedArray(w*h*4),b=pa.visualFeature(black,w,h,black);
 assert.equal(pa.visualGuards([{...b,start:0,end:1},{...b,start:1,end:2},{...b,start:2,end:3}]).length,0);
});

test("activity windows expose independent visual and audio evidence at timeline times",()=>{
 const src={start:10,length:8},frames=[{start:0,end:2,db:-60},{start:2,end:4,db:-12}],samples=[{start:0,end:2,change:null,texture:.12},{start:2,end:4,change:.22,texture:.03},{start:4,end:6,change:0,texture:0}];
 const bins=pa.activityWindows(frames,samples,src);
 assert.equal(bins.length,4);assert.equal(bins[0].start,10);assert.equal(bins[0].motion,null);assert.equal(bins[0].detail,100);assert.equal(bins[0].sound,0);
 assert.equal(bins[1].motion,100);assert.equal(bins[1].sound,100);assert.equal(bins[2].score,0);assert.equal(bins[2].sound,null);assert.equal(bins[3].score,null);assert.equal(bins[3].end,18);
 assert.equal(pa.highlightCandidates(bins).length,1);assert.equal(pa.highlightCandidates(bins)[0].peakStart,12);assert.equal(pa.highlightCandidates(bins)[0].peakTime,13);assert.equal(bins[0].score,0);
 assert.ok(bins.every(x=>x.score===null||x.score>=0&&x.score<=100));
});
test("activity windows respect long sample interval, missing evidence and bounded size",()=>{
 const src={start:30,length:3600},bins=pa.activityWindows([], [{start:0,end:20,change:.11,texture:.06}],src);
 assert.ok(bins.length<=240);assert.equal(bins[0].end,50);assert.equal(bins[0].motion,50);assert.equal(bins[0].score,55);assert.equal(bins[1].score,null);assert.equal(bins.at(-1).end,3630);assert.equal(pa.highlightCandidates(bins).length,0);
 const empty=pa.activityWindows([],[],{start:1,length:3});assert.ok(empty.every(x=>x.score===null));assert.equal(pa.highlightCandidates(empty).length,0);
 const weighted=pa.activityWindows([{start:0,end:.5,db:-12},{start:.5,end:2,db:-60}],[],{start:0,length:2});assert.equal(weighted[0].sound,25);
});

test("adaptive scan budgets and exact coverage",()=>{
 const long=pa.scanRanges(3,3603,15,240);assert.equal(long.length,240);assert.equal(long[0].start,3);assert.equal(long.at(-1).end,3603);
 const short=pa.scanRanges(0,2.4,1,240);assert.equal(short.length,3);assert.equal(short.at(-1).end,2.4);
 const samples=Array.from({length:100},(_,i)=>({start:i,end:i+1,change:.22,texture:.03,contrast:.2,mean:.5}));
 const medium=pa.refineScan(samples,[],.25,pa.scanBudget.quarter,true);
 assert.ok(medium.reduce((n,x)=>n+x.ranges.length,0)<=120);assert.equal(medium[0].ranges.length,4);
 const q=medium.flatMap(x=>x.ranges.map(f=>({...f,change:.22,texture:.03,mean:.5,contrast:.2})));
 const fine=pa.refineScan(q,[],1/60,pa.scanBudget.frame,false);assert.ok(fine.reduce((n,x)=>n+x.ranges.length,0)<=120);assert.equal(fine[0].ranges.length,15);
 assert.equal(pa.refineScan([{start:0,end:1,change:0,texture:0,mean:0,contrast:0}],[],.25,120,true).length,0);
 const still={start:0,end:1,change:.01,texture:.02,mean:.5,contrast:.2};assert.equal(pa.refineScan([still],[],.25,120,true).length,1);assert.equal(pa.refineScan([still],[],.25,120,false).length,0);
 const details=pa.adaptiveDetails([{...still,level:2}],[],{start:10,length:1});assert.equal(details[0].start,10);assert.equal(details[0].level,2);assert.equal(details[0].sound,null);
 assert.equal(pa.scanMetric(still,[{start:0,end:1,db:-12}]).sound,100);
});

test("subtitle activity scores coverage, size and rapid animated numeric changes without OCR",()=>{
 const source={start:10,length:10},small={kind:"text",text:"字幕",start:10,length:5,props:{fontSize:32,scale:100}},large={...small,start:15,props:{fontSize:180,scale:100}};
 const read=(c,t)=>({x:0,y:0,rotation:0,opacity:100,...c.props});
 const metric=pa.subtitleMetric([small,large],source,1080,1920,read);
 assert.ok(metric({start:5,end:6})>metric({start:0,end:1}));
 const short=pa.subtitleMetric([{...small,length:.1}],source,1080,1920,read);assert.ok(short({start:0,end:1})<metric({start:0,end:1}));assert.equal(short({start:1,end:2}),0);
 const animated=pa.subtitleMetric([small],source,1080,1920,(c,t)=>({...read(c,t),scale:100+(t-10)*400}));
 assert.ok(animated({start:0,end:1})>=60);
 const hidden=pa.subtitleMetric([{...small,props:{...small.props,visible:false}},{...small,text:" "}],source,1080,1920,read);assert.equal(hidden({start:0,end:1}),0);
 const transparent=pa.subtitleMetric([small],source,1080,1920,(c,t)=>({...read(c,t),opacity:0}));assert.equal(transparent({start:0,end:1}),0);
 assert.equal(pa.activityWindows([],[],source,metric)[0].text,metric({start:0,end:2}));
 const sample={start:0,end:1,change:0,texture:0,mean:0,contrast:0};
 assert.equal(pa.refineScan([sample],[],.25,120,false,animated).length,1);
 assert.equal(pa.adaptiveDetails([sample],[],source,animated)[0].score,animated(sample));
 const many=pa.subtitleMetric(Array.from({length:130},()=>small),source,1080,1920,read);many({start:0,end:1});assert.ok(many.wasCapped());
});

test("static textured loading screen never monopolizes the highlight ranking",()=>{
 const w=64,h=36,pixels=new Uint8ClampedArray(w*h*4);
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){const i=(y*w+x)*4,v=(x+y)%2?255:0;pixels[i]=pixels[i+1]=pixels[i+2]=v;pixels[i+3]=255;}
 const first=pa.visualFeature(pixels,w,h),same=pa.visualFeature(pixels,w,h,first.rgb);
 const samples=Array.from({length:120},(_,i)=>({...same,change:i===0?null:same.change,start:30+i/60,end:30+(i+1)/60,level:3}));
 const details=pa.adaptiveDetails(samples,[],{start:0,length:60},()=>0);
 assert.ok(details.every(r=>r.detail===100));assert.equal(details[0].score,0);
 assert.ok(details.slice(1).every(r=>r.score===0&&r.sound===null));
 assert.equal(pa.highlightCandidates(details).length,0);
 assert.equal(pa.refineScan([{...same,start:0,end:1}],[],.25,120,false).length,0);
 assert.equal(pa.activityWindows([],samples,{start:0,length:60})[15].score,0);
 assert.equal(pa.scanMetric({...same,start:0,end:1},[{start:0,end:1,db:-12}]).score,100);
 assert.equal(pa.scanMetric({start:0,end:1,texture:1,change:null},[]).score,null);
});
test("rank scenes not adjacent frames; seek to peak and keep diagnostics",()=>{
 const burst=Array.from({length:60},(_,i)=>({start:10+i/60,end:10+(i+1)/60,score:i===20?100:80,motion:80,detail:100,sound:null,text:0,level:3}));
 const others=[{start:11.8,end:12,score:95},{start:20,end:21,score:90},{start:40,end:41,score:85},{start:50,end:51,score:59}];
 const input=[...burst,...others].reverse(),out=pa.highlightCandidates(input);
 assert.equal(out.length,3);assert.equal(out[0].start,10);assert.equal(out[0].end,16);assert.equal(out[0].peakStart,10+20/60);assert.equal(out[0].sampleCount,60);assert.equal(out[0].sound,null);
 assert.equal(out[1].peakStart,20);assert.equal(out[2].peakStart,40);assert.equal(pa.highlightCandidates(input,2).length,2);assert.equal(input[0].start,50);
 assert.equal(pa.highlightCandidates([{start:0,end:1,score:70},{start:1.2,end:2,score:90}])[0].sampleCount,2);
});
test("large static subtitle is not enough, animated subtitle and motion still qualify",()=>{
 const src={start:0,length:3},item={kind:"text",text:"Loading",start:0,length:3,props:{fontSize:300,scale:100}};
 const read=(c,t)=>({x:0,y:0,rotation:0,opacity:100,...c.props});
 const staticText=pa.subtitleMetric([item],src,1080,1920,read),animated=pa.subtitleMetric([item],src,1080,1920,(c,t)=>({...read(c,t),scale:100+t*400}));
 const still={start:0,end:1,change:0,texture:1};
 assert.ok(pa.scanMetric(still,[],staticText).score<60);
 assert.ok(pa.scanMetric(still,[],animated).score>=60);
 assert.equal(pa.scanMetric({...still,change:.22},[]).score,100);
 assert.equal(pa.canCut({type:"review",sound:"unknown"}),false);
});

test("review windows have bounded context even for single frame and 120 second run",()=>{
 const source={start:0,length:3600},input=[{start:49.307,end:49.323,score:100,level:3},...Array.from({length:8},(_,i)=>({start:225+i*15,end:240+i*15,score:91,level:1})),{start:914.797,end:929.794,score:100,level:1}];
 const out=pa.highlightCandidates(input,12,source);
 assert.equal(out.length,3);
 assert.ok(out.every(r=>r.end-r.start>=6-1e-8&&r.end-r.start<=12+1e-8&&r.peakTime>=r.start&&r.peakTime<=r.end));
 const fine=out.find(r=>r.level===3),coarse=out.find(r=>r.score===91);
 assert.equal(fine.end-fine.start,6);assert.ok(Math.abs(fine.peakTime-49.315)<1e-8);assert.equal(fine.approximate,false);
 assert.equal(coarse.end-coarse.start,12);assert.equal(coarse.evidenceEnd-coarse.evidenceStart,120);assert.equal(coarse.peakEnd-coarse.peakStart,15);assert.equal(coarse.approximate,true);
});
test("preview boundaries preserve source offsets and allow genuinely short sources",()=>{
 const a=pa.highlightCandidates([{start:100,end:100.02,score:100,level:3}],12,{start:100,length:20})[0];
 assert.equal(a.start,100);assert.equal(a.end,106);
 const b=pa.highlightCandidates([{start:119.98,end:120,score:100,level:3}],12,{start:100,length:20})[0];
 assert.equal(b.start,114);assert.equal(b.end,120);
 const c=pa.highlightCandidates([{start:100,end:100.02,score:100,level:3}],12,{start:100,length:2})[0];assert.equal(c.start,100);assert.equal(c.end,102);
 assert.equal(pa.highlightCandidates([{start:0,end:1,score:100}],12,{start:100,length:2}).length,0);
});
test("equal scores favor narrower evidence and previews do not overlap",()=>{
 const out=pa.highlightCandidates([{start:0,end:15,score:100,level:1},{start:5,end:5.25,score:100,level:2},{start:20,end:21,score:90,level:2},{start:23,end:24,score:80,level:2}],12,{start:0,length:40});
 assert.equal(out.length,2);assert.equal(out[0].peakTime,5.125);assert.equal(out[0].approximate,false);
 assert.ok(out[0].end<=out[1].start);
});

test("chronological mixed candidates retain moderate work and strong highlights in time order",()=>{
 const src={start:100,length:120},w=(start,end,motion,score=motion,level=1)=>({start,end,motion,score,level,detail:40,sound:null,text:0});
 const input=[w(170,180,90),w(100,115,20),w(115,130,30),w(140,145,80),w(180,200,25),w(155,160,0,0),w(200,220,0,0)].reverse();
 const rows=pa.chronologicalCandidates(input,src,30);
 assert.deepEqual(rows.map(r=>r.kind),["work","highlight","highlight","work"]);
 assert.ok(rows.every((r,i)=>r.start>=100&&r.end<=220&&r.end>r.start&&(!i||rows[i-1].end<=r.start+1e-8)));
 assert.ok(rows.reduce((s,r)=>s+r.end-r.start,0)<=30+1e-8);
 assert.ok(rows.filter(r=>r.kind==="work").every(r=>r.motion>=5&&r.motion<60&&r.sound===null));
 assert.equal(pa.highlightCandidates(input,12,src).length,2);
});
test("mixed suggestions skip stationary, missing and isolated tiny motion evidence",()=>{
 const src={start:0,length:60},rows=pa.chronologicalCandidates([{start:0,end:30,motion:0,detail:100,score:0},{start:30,end:50,motion:null,detail:100,score:null},{start:50,end:50.1,motion:15,score:15}],src);
 assert.equal(rows.length,0);
 const joined=pa.chronologicalCandidates(Array.from({length:12},(_,i)=>({start:10+i*.25,end:10+(i+1)*.25,motion:15,score:15,level:2})),src);
 assert.equal(joined.length,1);assert.equal(joined[0].kind,"work");assert.equal(joined[0].end-joined[0].start,3);
});
test("61-minute visual material fits bounded graph and mixed target budget",()=>{
 const src={start:10,length:3664},bins=pa.activityWindows([],[],src);
 assert.equal(bins.length,240);assert.equal(bins.at(-1).end,3674);
 const input=Array.from({length:240},(_,i)=>({start:10+i*3664/240,end:10+(i+1)*3664/240,motion:i%4===0?90:25,score:i%4===0?90:25,level:1}));
 const rows=pa.chronologicalCandidates(input,src);
 assert.ok(rows.length>12);assert.ok(rows.some(r=>r.kind==="work"));assert.ok(rows.some(r=>r.kind==="highlight"));
 assert.ok(rows.reduce((s,r)=>s+r.end-r.start,0)<=900+1e-7);
 assert.ok(rows.every((r,i)=>!i||rows[i-1].end<=r.start+1e-8));
 assert.throws(()=>pa.activityWindows([],[],{start:0,length:7201}));
});
