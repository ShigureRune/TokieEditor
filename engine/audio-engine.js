/* Preview audio envelope, waveform data, stereo routing and per-clip audio processing. */
const TokieAudio=(()=>{
"use strict";
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
// Screen sound is emitted at the screen's position in the listener's world.
// Each hop attenuates the signal; the outermost screen determines stereo pan.
function spatialScreenSound(source,listener,reference){
 if(!source||!listener||![source.x,source.y,source.z,listener.x,listener.y,listener.z,reference].every(Number.isFinite)||reference<=0)return {gain:0,pan:0};
 const dx=source.x-listener.x,dy=source.y+listener.y,dz=source.z-listener.z;
 const yaw=(listener.rotationY||0)*Math.PI/180,roll=(listener.rotationZ||0)*Math.PI/180;
 const right=dx*Math.cos(yaw)-dz*Math.sin(yaw),side=right*Math.cos(roll)-dy*Math.sin(roll);
 const distance=Math.hypot(dx,dy,dz);
 return {gain:1/(1+(distance/reference)**2),pan:clamp(side/reference*100,-100,100)};
}
 function screenRoutes(index,roots,resolve,spatial,expandSpeaker=()=>[],throughPortal=()=>null){
 const routes=[];
 function visit(screen,path,ids,gain,pan,camera){
  const feed=resolve(screen,path);
  if(!feed||feed.reason)return;
  const hop=spatial(screen,camera),nextGain=gain*hop.gain,nextPan=ids.length?pan:hop.pan;
  if(nextGain<=0)return;
  for(const c of feed.items){
     if(c.kind==="screen")visit(c,feed.path,[...ids,screen.id],nextGain,nextPan,feed.camera);
     else if(c.kind==="speaker")for(const r of expandSpeaker(c,feed.camera))
      routes.push({...r,key:[...ids,screen.id,r.key].join(":"),gain:nextGain*r.gain,pan:nextPan});
   else if((c.kind==="audio"||c.kind==="video")&&!c.props?.muted){
    const sound=throughPortal(screen,c,camera,feed.camera);
    routes.push({key:[...ids,screen.id,c.id].join(":"),clip:c,gain:sound?gain*sound.gain:nextGain,pan:sound&&!ids.length?sound.pan:nextPan});
   }
  }
 }
 for(const screen of roots)visit(screen,[],[],1,0,null);
 return routes;
}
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
const effectFields=Object.freeze({
 audioEQ:Object.freeze([["low","低音 120 Hz (dB)",-12,12,.5,0],["mid","中音 1 kHz (dB)",-12,12,.5,0],["high","高音 6 kHz (dB)",-12,12,.5,0]].map(Object.freeze)),
 audioCompressor:Object.freeze([["threshold","しきい値 (dB)",-100,0,1,-24],["ratio","圧縮比",1,20,.1,4],["knee","ニー (dB)",0,40,1,12],["attack","アタック (ms)",0,1000,1,10],["release","リリース (ms)",0,1000,1,250]].map(Object.freeze))
});
const effectNames=Object.freeze({audioEQ:"3バンドEQ",audioCompressor:"コンプレッサー"});
function isAudioEffect(key){return Object.hasOwn(effectFields,key);}
function effectDefaults(key){
 if(!isAudioEffect(key))throw Error("未対応の音声エフェクトです。");
 return Object.fromEntries(effectFields[key].map(([k,l,min,max,step,v])=>[k,v]));
}
function validateEffect(key,value){
 if(!isAudioEffect(key))throw Error("未対応の音声エフェクトです。");
 if(value===null)return;
 if(!value||typeof value!=="object"||Array.isArray(value)||Object.keys(value).length!==effectFields[key].length)throw Error(effectNames[key]+" の設定が不正です。");
 for(const [k,l,min,max] of effectFields[key])if(!Object.hasOwn(value,k)||typeof value[k]!=="number"||!Number.isFinite(value[k])||value[k]<min||value[k]>max)throw Error(effectNames[key]+" / "+l+" の値が不正です。");
}
function effectGraph(ctx,output){
 if(typeof ctx.createBiquadFilter!=="function"||typeof ctx.createDynamicsCompressor!=="function")return null;
 const nodes=[];
 const make=(method)=>{const n=ctx[method]();nodes.push(n);return n;};
 try{
  const input=make("createGain"),low=make("createBiquadFilter"),mid=make("createBiquadFilter"),high=make("createBiquadFilter"),eqDry=make("createGain"),eqWet=make("createGain"),sum=make("createGain"),dry=make("createGain"),wet=make("createGain"),comp=make("createDynamicsCompressor");
  for(const [n,type,hz] of [[low,"lowshelf",120],[mid,"peaking",1000],[high,"highshelf",6000]]){
   n.type=type;n.frequency.value=Math.min(hz,(ctx.sampleRate||48000)*.45);n.gain.value=0;
  }
  mid.Q.value=1;eqDry.gain.value=1;eqWet.gain.value=0;dry.gain.value=1;wet.gain.value=0;
  input.connect(eqDry);eqDry.connect(sum);input.connect(low);low.connect(mid);mid.connect(high);high.connect(eqWet);eqWet.connect(sum);
  sum.connect(dry);dry.connect(output);sum.connect(comp);comp.connect(wet);wet.connect(output);
  return {input,low,mid,high,eqDry,eqWet,dry,wet,comp,nodes,last:null};
 }catch{for(const n of nodes)try{n.disconnect();}catch{}return null;}
}
function configureEffects(graph,effects){
 if(!graph)return;
 const eq=effects?.audioEQ??null,comp=effects?.audioCompressor??null;
 const signature=JSON.stringify([eq,comp]);if(graph.last===signature)return;
 validateEffect("audioEQ",eq);validateEffect("audioCompressor",comp);
 const activeEQ=!!eq&&[eq.low,eq.mid,eq.high].some(v=>v!==0);
 graph.low.gain.value=eq?.low??0;graph.mid.gain.value=eq?.mid??0;graph.high.gain.value=eq?.high??0;
 graph.eqDry.gain.value=activeEQ?0:1;graph.eqWet.gain.value=activeEQ?1:0;
 const activeComp=!!comp&&comp.ratio!==1;
 if(comp){graph.comp.threshold.value=comp.threshold;graph.comp.ratio.value=comp.ratio;graph.comp.knee.value=comp.knee;graph.comp.attack.value=comp.attack/1000;graph.comp.release.value=comp.release/1000;}
 graph.dry.gain.value=activeComp?0:1;graph.wet.gain.value=activeComp?1:0;graph.last=signature;
}
// Fixed export must not silently bypass a requested effect on an unsupported browser.
function offlineEffectInput(ctx,output,effects){
 const eq=effects?.audioEQ??null,comp=effects?.audioCompressor??null;
 validateEffect("audioEQ",eq);validateEffect("audioCompressor",comp);
 if(!(eq&&[eq.low,eq.mid,eq.high].some(v=>v!==0))&&!(comp&&comp.ratio!==1))return output;
 const graph=effectGraph(ctx,output);
 if(!graph)throw Error("このブラウザは書き出し用の音声エフェクトに非対応です。");
 configureEffects(graph,effects);
 return graph.input;
}
function router(Audio){
 let ctx=null,failed=false,wanted=false;const nodes=new Map(),blocked=new WeakSet();
 function resume(){
  if(!Audio||failed)return Promise.resolve(false);
  try{if(!ctx){ctx=new Audio();if(typeof ctx.createStereoPanner!=="function"||typeof ctx.createMediaElementSource!=="function"){failed=true;ctx.close?.().catch(()=>{});return Promise.resolve(false);}}
   wanted=true;return Promise.resolve(ctx.resume()).then(()=>wanted&&ctx.state==="running",()=>false);
  }catch{failed=true;return Promise.resolve(false);}
 }
 function suspend(){
  if(!wanted)return Promise.resolve(false);
  wanted=false;
  if(!ctx||failed||ctx.state==="closed"||typeof ctx.suspend!=="function")return Promise.resolve(false);
  try{return Promise.resolve(ctx.suspend()).then(()=>!wanted&&ctx.state==="suspended",()=>false);}catch{return Promise.resolve(false);}
 }
 function apply(el,level,pan,muted,effects){
  let n=nodes.get(el);
  if(!n&&ctx?.state==="running"&&!failed&&!blocked.has(el)){
   let source,panner,g,fx;
   try{panner=ctx.createStereoPanner();g=ctx.createGain();panner.connect(g);g.connect(ctx.destination);fx=effectGraph(ctx,panner);source=ctx.createMediaElementSource(el);source.connect(fx?.input||panner);n={source,panner,g,fx};nodes.set(el,n);}
   catch{blocked.add(el);for(const node of [source,panner,g,...(fx?.nodes||[])])try{node?.disconnect();}catch{}try{if(source)source.connect(ctx.destination);}catch{}}
  }
  el.muted=!!muted;
  if(n){el.volume=1;n.g.gain.value=muted?0:clamp(level,0,1);n.panner.pan.value=clamp(pan/100,-1,1);configureEffects(n.fx,effects);}
  else el.volume=clamp(level,0,1);
  return !!n;
 }
 function release(el){const n=nodes.get(el);if(!n)return;for(const node of [n.source,n.panner,n.g,...(n.fx?.nodes||[])])try{node.disconnect();}catch{}nodes.delete(el);blocked.add(el);}
 return {resume,suspend,apply,release,effectsStatus:el=>nodes.has(el)?(nodes.get(el).fx?"ready":"unsupported"):(failed||!Audio?"unsupported":"pending"),status:()=>failed||!Audio?"unsupported":ctx?.state==="running"?"ready":"pending"};
}
return Object.freeze({gain,peaks,windowPeaks,router,spatialScreenSound,screenRoutes,effectFields,effectNames,isAudioEffect,effectDefaults,validateEffect,offlineEffectInput});
})();
if(typeof module!=="undefined"&&module.exports)module.exports=TokieAudio;
