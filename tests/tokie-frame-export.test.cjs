const test=require("node:test"),assert=require("node:assert/strict"),f=require("../engine/tokie-frame-export.js");
test("fixed frame count supports 60fps and fractional range",()=>{
 assert.equal(f.countFrames(0,10,60),600);
 assert.equal(f.countFrames(2,3,30),30);
 assert.equal(f.countFrames(0,.041,60),3);
 assert.throws(()=>f.countFrames(0,121,60));
});
test("frame clock awaits drawing and encoder backpressure without skipping",async()=>{
 const events=[];
 await f.runFrames({start:3,end:3.1,fps:30,render:async(t,i)=>{events.push(["start",i,t]);await Promise.resolve();events.push(["drawn",i]);},add:async(t,d,k)=>{events.push(["encoded",t,d,k]);await Promise.resolve();},yieldFrame:async()=>{}});
 assert.equal(events.length,9);
 for(let i=0;i<3;i++){assert.deepEqual(events[i*3],["start",i,3+i/30]);assert.deepEqual(events[i*3+1],["drawn",i]);assert.deepEqual(events[i*3+2],["encoded",i/30,1/30,i===0||i===2]);}
});
test("cancel stops before encoding an unfinished frame",async()=>{
 const c=new AbortController();let added=0;
 await assert.rejects(f.runFrames({start:0,end:1,fps:30,signal:c.signal,render:async()=>c.abort(Error("cancel")),add:async()=>added++}),/cancel/);
 assert.equal(added,0);
});
test("frame export does not require MediaRecorder and checks audio support separately",()=>{
 const env={VideoEncoder:class{},VideoFrame:class{}};
 assert.equal(f.supported(env),true);assert.equal(f.supported(env,true),false);
 assert.equal(f.supported({...env,AudioEncoder:class{},OfflineAudioContext:class{}},true),true);
});
test("editor exposes only confirmed-frame export, without real-time fallback",()=>{
 const html=require("node:fs").readFileSync(require("node:path").join(__dirname,"../index.html"),"utf8");
 const section=html.slice(html.indexOf("function setupRenderExport(){"),html.indexOf("function setupCharacterProfiles"));
 assert.ok(section.includes('type="hidden" id="renderBackend"'));
 assert.ok(section.includes('value=local?"browser":"frames"'));
 assert.ok(section.includes('value=enabled?"browser":"frames"'));
 assert.ok(section.includes('await TokieMobileExport.seekVideos'));
 assert.ok(section.includes('TokieFrameExport.encode'));
 assert.ok(section.includes('backend:"browser"'));
 assert.doesNotMatch(section,/captureStream|TokieWebExport\.(open|record)|startWeb|<select id="renderBackend"/);
});

test("fixed export permits audio effects only on audio and video and forwards clip settings",()=>{
 const m=require("../engine/tokie-mobile-export.js"),audio=require("../engine/audio-engine.js");
 const effects={audioEQ:{...audio.effectDefaults("audioEQ"),mid:6},audioCompressor:audio.effectDefaults("audioCompressor")};
 for(const kind of ["audio","video"])assert.equal(m.unsupportedReason({kind,workspaceEffects:effects},{},false,true,false),null);
 for(const kind of ["image","text","particle","model"])assert.match(m.unsupportedReason({kind,workspaceEffects:effects},{},kind==="model",true,false),/audioEQ/);
 const html=require("node:fs").readFileSync(require("node:path").join(__dirname,"../index.html"),"utf8");
 assert.match(html,/const audioItems=audio\?list[^\n]*effects:c\.workspaceEffects/);
});
test("fixed mix shares EQ/compressor routing, preserves bypass and rejects unsupported active effects",async()=>{
 const audio=require("../engine/audio-engine.js");
 const param=()=>({value:0,events:[],setValueAtTime(v,t){this.events.push([v,t]);}});
 const node=type=>({type,edges:[],connect(n){this.edges.push(n);},disconnect(){this.edges=[];}});
 let ctx;
 class Offline{
  constructor(ch,length,rate){ctx=this;this.destination=node("out");this.sampleRate=rate;this.length=length;this.sources=[];this.gains=[];this.filters=[];this.ranges=[];}
  createBuffer(ch,length,rate){const data=Array.from({length:ch},()=>new Float32Array(length));return {length,sampleRate:rate,getChannelData:c=>data[c]};}
  createGain(){const n={...node("gain"),gain:param()};this.gains.push(n);return n;}
  createStereoPanner(){return this.pan={...node("pan"),pan:param()};}
  createBiquadFilter(){const n={...node("filter"),frequency:param(),gain:param(),Q:param()};this.filters.push(n);return n;}
  createDynamicsCompressor(){return this.comp={...node("comp"),threshold:param(),ratio:param(),knee:param(),attack:param(),release:param()};}
  createBufferSource(){const n={...node("source"),start(...args){this.args=args;}};this.sources.push(n);return n;}
  async startRendering(){return this.createBuffer(2,this.length,this.sampleRate);}
 }
 const track={canDecode:async()=>true},buffer={duration:.5,length:24000,numberOfChannels:1};
 const lib={Input:class{async getPrimaryAudioTrack(){return track;}async getFirstTimestamp(){return 0;}dispose(){}},BlobSource:class{},AudioBufferSink:class{async *buffers(a,b){ctx.ranges.push([a,b]);yield {buffer,timestamp:0};yield {buffer,timestamp:.5};}}};
 const effects={audioEQ:{...audio.effectDefaults("audioEQ"),mid:6},audioCompressor:audio.effectDefaults("audioCompressor")};
 const item={id:1,kind:"audio",start:0,end:.75,offset:0,file:{},effects};
 const mix=(item,AC=Offline)=>f.mixAudio(lib,[item],0,1,()=>({gain:.5,pan:.25}),null,{OfflineAudioContext:AC});
 const out=await mix(item);
 assert.equal(out.length,48000);assert.equal(ctx.length,48384);
 assert.deepEqual(ctx.filters.map(n=>n.gain.value),[0,6,0]);
 assert.equal(ctx.comp.attack.value,.01);
 assert.equal(ctx.comp.release.value,.25);
 assert.equal(ctx.sources.length,2);
 assert.equal(ctx.sources[0].edges[0],ctx.sources[1].edges[0]);
 assert.equal(ctx.sources[0].edges[0],ctx.gains[1]);
 assert.equal(ctx.pan.edges[0],ctx.gains[0]);
 assert.equal(ctx.gains[0].edges[0],ctx.destination);
 assert.deepEqual(ctx.gains[0].gain.events.at(-1),[0,.758]);
 assert.ok(Math.abs(ctx.sources[0].args[0]-.002)<1e-9);
 assert.ok(Math.abs(ctx.sources[1].args[0]-.502)<1e-9);
 assert.deepEqual(ctx.sources[1].args.slice(1),[0,.25]);
 // Mid-clip range uses prior source audio, but dry clips are not shifted in output.
 const cut=await f.mixAudio(lib,[{...item,offset:.125},{...item,id:2,effects:null}],.5,.25,()=>({gain:1,pan:0}),null,{OfflineAudioContext:Offline});
 const lead=(ctx.length-cut.length)/48000;
 assert.equal(cut.length,12000);assert.deepEqual(ctx.ranges,[[.125,.875],[.5,.75]]);
 assert.ok(Math.abs(ctx.sources[0].args[0]-(lead-.5-.006))<1e-9);
 assert.ok(Math.abs(ctx.sources.at(-1).args[0]-lead)<1e-9);
 assert.equal(ctx.sources[0].args[1],.125);
 await mix({...item,effects:{audioEQ:audio.effectDefaults("audioEQ"),audioCompressor:{...audio.effectDefaults("audioCompressor"),ratio:1}}});
 assert.equal(ctx.filters.length,0);assert.equal(ctx.sources[0].edges[0],ctx.pan);
 class Unsupported extends Offline{constructor(){super();this.createBiquadFilter=undefined;}}
 await assert.rejects(mix(item,Unsupported),/音声エフェクトに非対応/);
 await assert.rejects(mix({...item,effects:{audioEQ:{low:99,mid:0,high:0}}}),/値が不正/);
});
