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
