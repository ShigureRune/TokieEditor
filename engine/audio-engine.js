/* Preview audio envelope, bounded waveform data and optional Web Audio stereo routing. */
const TokieAudio=(()=>{
"use strict";
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
function gain(volume,group,elapsed,length,fadeIn,fadeOut){
 const fade=Math.min(fadeIn>0?clamp(elapsed/fadeIn,0,1):1,fadeOut>0?clamp((length-elapsed)/fadeOut,0,1):1);
 return clamp(volume/100*group*fade,0,1);
}
function peaks(buffer,maxBins=1200){
 if(!Number.isInteger(maxBins)||maxBins<1||maxBins>2400||!Number.isInteger(buffer.length)||buffer.length<1||!Number.isFinite(buffer.duration)||buffer.duration<=0||!Number.isInteger(buffer.numberOfChannels)||buffer.numberOfChannels<1||buffer.numberOfChannels>32)throw Error("音声波形データが不正です。");
 const count=Math.min(maxBins,buffer.length),out=new Float32Array(count);
 for(let c=0;c<buffer.numberOfChannels;c++){const samples=buffer.getChannelData(c);for(let i=0;i<count;i++){
  const a=Math.floor(i*buffer.length/count),b=Math.floor((i+1)*buffer.length/count);
  for(let j=a;j<b;j++){const v=Math.abs(samples[j]);if(Number.isFinite(v)&&v>out[i])out[i]=Math.min(1,v);}
 }}
 return {duration:buffer.duration,peaks:out};
}
function windowPeaks(data,offset,length,count=240){
 if(!data||!Number.isFinite(offset)||!Number.isFinite(length)||length<=0||!Number.isInteger(count)||count<1||count>1000)return [];
 const out=[],p=data.peaks,n=p.length;
 for(let i=0;i<count;i++){
  const a=offset+i*length/count,b=offset+(i+1)*length/count;
  if(b<=0||a>=data.duration){out.push(0);continue;}
  const lo=clamp(Math.floor(a/data.duration*n),0,n-1),hi=clamp(Math.ceil(b/data.duration*n),lo+1,n);
  let v=0;for(let j=lo;j<hi;j++)v=Math.max(v,p[j]);out.push(v);
 }
 return out;
}
function router(Audio){
 let ctx=null,failed=false;const nodes=new Map(),blocked=new WeakSet();
 function resume(){
  if(!Audio||failed)return Promise.resolve(false);
  try{if(!ctx){ctx=new Audio();if(typeof ctx.createStereoPanner!=="function"||typeof ctx.createMediaElementSource!=="function"){failed=true;ctx.close?.().catch(()=>{});return Promise.resolve(false);}}
   return Promise.resolve(ctx.resume()).then(()=>ctx.state==="running",()=>false);
  }catch{failed=true;return Promise.resolve(false);}
 }
 function apply(el,level,pan,muted){
  let n=nodes.get(el);
  if(!n&&ctx?.state==="running"&&!failed&&!blocked.has(el)){
   let source,panner,g;
   try{panner=ctx.createStereoPanner();g=ctx.createGain();panner.connect(g);g.connect(ctx.destination);source=ctx.createMediaElementSource(el);source.connect(panner);n={source,panner,g};nodes.set(el,n);}
   catch{blocked.add(el);try{source?.disconnect();panner?.disconnect();g?.disconnect();if(source)source.connect(ctx.destination);}catch{}}
  }
  el.muted=!!muted;
  if(n){el.volume=1;n.g.gain.value=muted?0:clamp(level,0,1);n.panner.pan.value=clamp(pan/100,-1,1);}
  else el.volume=clamp(level,0,1);
  return !!n;
 }
 function release(el){const n=nodes.get(el);if(!n)return;for(const node of [n.source,n.panner,n.g])try{node.disconnect();}catch{}nodes.delete(el);blocked.add(el);}
 return {resume,apply,release,status:()=>failed||!Audio?"unsupported":ctx?.state==="running"?"ready":"pending"};
}
return Object.freeze({gain,peaks,windowPeaks,router});
})();
if(typeof module!=="undefined"&&module.exports)module.exports=TokieAudio;
