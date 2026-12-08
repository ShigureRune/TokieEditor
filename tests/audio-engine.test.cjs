const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path");
const api=require("../engine/audio-engine.js");
test("audio envelope includes group gain and both fades",()=>{
 assert.equal(api.gain(50,.8,1,5,2,1),.2);assert.equal(api.gain(100,1,4.5,5,0,1),.5);
 assert.equal(api.gain(150,2,2,5,0,0),1);assert.equal(api.gain(100,1,0,5,2,0),0);
});
test("waveform peaks combine channels and crop by clip source time",()=>{
 const channels=[[0,.1,.4,.2,0,.5,.7,0],[0,.2,0,.8,0,0,.9,0]];
 const b={duration:4,length:8,numberOfChannels:2,getChannelData:i=>channels[i]};
 const p=api.peaks(b,4);assert.deepEqual(Array.from(p.peaks,x=>Math.round(x*10)),[2,8,5,9]);
 assert.deepEqual(api.windowPeaks(p,1,2,2).map(x=>Math.round(x*10)),[8,5]);
 assert.deepEqual(api.windowPeaks(p,4,1,2),[0,0]);assert.throws(()=>api.peaks(b,0));
});
test("unsupported pan falls back to ordinary media volume",()=>{
 const r=api.router(null),el={volume:1,muted:false};assert.equal(r.apply(el,.3,-100,true),false);assert.equal(el.volume,.3);assert.equal(el.muted,true);assert.equal(r.status(),"unsupported");
});
test("stereo graph reuses elements and disconnects discarded sources",async()=>{
 let created=0,disconnected=0;const node=()=>({connect(){},disconnect(){disconnected++;}});
 class Audio{constructor(){this.state="running";this.destination={};}resume(){return Promise.resolve();}createStereoPanner(){return {...node(),pan:{value:0}};}createGain(){return {...node(),gain:{value:0}};}createMediaElementSource(){created++;return node();}}
 const r=api.router(Audio),el={};await r.resume();assert.equal(r.apply(el,.4,60,false),true);assert.equal(r.apply(el,.2,-50,false),true);assert.equal(created,1);assert.equal(el.volume,1);r.release(el);assert.equal(disconnected,3);
});
test("audio features are wired into project preview and keyframes",()=>{
 const html=fs.readFileSync(path.join(__dirname,"../index.html"),"utf8");
 assert.ok(html.includes('applyAudioLook(pvideo,visual)'));assert.ok(html.includes('n.t=c.offset+elapsed;applyAudioLook(el,c)'));assert.ok(html.includes('audioRouter.release(n.el)'));
 assert.ok(html.includes('decorateAudioWave(el,c)'));assert.ok(html.includes('volume:"音量 %",pan:"左右パン"'));assert.ok(html.includes('setupAudioMixer();'));
});

test("audio effect schema rejects invalid values and keeps defaults independent",()=>{
 const eq=api.effectDefaults("audioEQ"),comp=api.effectDefaults("audioCompressor");api.validateEffect("audioEQ",eq);api.validateEffect("audioCompressor",comp);
 eq.low=12;assert.equal(api.effectDefaults("audioEQ").low,0);
 assert.throws(()=>api.validateEffect("audioEQ",{...eq,high:13}));assert.throws(()=>api.validateEffect("audioEQ",{...eq,mid:"2"}));assert.throws(()=>api.validateEffect("audioCompressor",{...comp,attack:-1}));assert.throws(()=>api.validateEffect("audioCompressor",{...comp,release:Infinity}));assert.throws(()=>api.validateEffect("audioCompressor",{...comp,extra:1}));api.validateEffect("audioEQ",null);
});
test("effect graph applies EQ/compression, bypasses on clip switch and releases nodes",async()=>{
 let ctx;const node=()=>({edges:[],disconnected:false,connect(n){this.edges.push(n);},disconnect(){this.disconnected=true;this.edges=[];}});
 const param=(value=0)=>({value});
 class Audio{
  constructor(){ctx=this;this.state="running";this.destination={};this.sampleRate=48000;this.gains=[];this.filters=[];this.sources=[];}
  resume(){return Promise.resolve();}
  createGain(){const n={...node(),gain:param(1)};this.gains.push(n);return n;}
  createStereoPanner(){return this.pan={...node(),pan:param()};}
  createBiquadFilter(){const n={...node(),gain:param(),frequency:param(),Q:param()};this.filters.push(n);return n;}
  createDynamicsCompressor(){return this.comp={...node(),threshold:param(),ratio:param(),knee:param(),attack:param(),release:param()};}
  createMediaElementSource(){const n=node();this.sources.push(n);return n;}
 }
 const router=api.router(Audio),el={};await router.resume();router.apply(el,.5,0,false);
 assert.equal(router.effectsStatus(el),"ready");assert.equal(ctx.gains[2].gain.value,1);assert.equal(ctx.gains[3].gain.value,0);assert.equal(ctx.gains[5].gain.value,1);assert.equal(ctx.gains[6].gain.value,0);
 router.apply(el,.4,25,false,{audioEQ:{low:-3,mid:2,high:1},audioCompressor:{threshold:-24,ratio:4,knee:12,attack:10,release:250}});
 assert.deepEqual(ctx.filters.map(n=>n.gain.value),[-3,2,1]);assert.equal(ctx.comp.attack.value,.01);assert.equal(ctx.comp.release.value,.25);assert.equal(ctx.gains[2].gain.value,0);assert.equal(ctx.gains[3].gain.value,1);assert.equal(ctx.gains[5].gain.value,0);assert.equal(ctx.gains[6].gain.value,1);assert.equal(ctx.pan.pan.value,.25);assert.equal(ctx.gains[0].gain.value,.4);
 router.apply(el,.7,0,false,{audioEQ:api.effectDefaults("audioEQ"),audioCompressor:{...api.effectDefaults("audioCompressor"),ratio:1}});
 assert.equal(ctx.gains[2].gain.value,1);assert.equal(ctx.gains[3].gain.value,0);assert.equal(ctx.gains[5].gain.value,1);assert.equal(ctx.gains[6].gain.value,0);
 router.apply(el,.8,0,false);assert.deepEqual(ctx.filters.map(n=>n.gain.value),[0,0,0]);assert.equal(ctx.sources.length,1);
 router.release(el);assert.ok([...ctx.sources,...ctx.filters,...ctx.gains,ctx.pan,ctx.comp].every(n=>n.disconnected));
});
test("audio effects use existing validated command and persistence paths",()=>{
 const html=fs.readFileSync(path.join(__dirname,"../index.html"),"utf8");
 assert.ok(html.includes('p.muted,ymDocument?null:c.workspaceEffects'));
 assert.ok(html.includes('TokieAudio.validateEffect(k,v)'));
 assert.ok(html.includes('set:{effects:{[key]:v}}'));
 assert.ok(html.includes('TokieAudio.isAudioEffect(k))&&!audioItem(c)'));
 assert.ok(html.includes('refreshAudioFx(c);'));
});
