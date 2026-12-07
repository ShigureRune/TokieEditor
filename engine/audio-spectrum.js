"use strict";
// Deterministic local FFT, independent of playback and seek order.
globalThis.WorkspaceSpectrum=(()=>{
 const modes={bars:"棒グラフ",circle:"円形",wave:"波形",mirror:"上下対称",dots:"ドット",line:"折れ線"};
 const defaults={sourceId:null,mode:"bars",count:64,low:50,high:10000,gain:2,gap:25,round:15,color:"#50d8ff",color2:"#ab73ff",glow:0};
 const limits={count:[8,512],low:[20,10000],high:[40,11000],gain:[.1,20],gap:[0,90],round:[0,50],glow:[0,30]};
 function normalize(input={}){
  if(!input||typeof input!=="object"||Array.isArray(input)||Object.keys(input).some(k=>!Object.hasOwn(defaults,k)))throw Error("スペクトラム設定が不正です。");
  const p={...defaults,...input};
  if(p.sourceId!==null&&(!Number.isSafeInteger(p.sourceId)||p.sourceId<1))throw Error("音声アイテムIDが不正です。");
  if(!Object.hasOwn(modes,p.mode))throw Error("表示形式が不正です。");
  for(const [k,[lo,hi]] of Object.entries(limits))if(!Number.isFinite(p[k])||p[k]<lo||p[k]>hi)throw Error(k+" は "+lo+"〜"+hi+" です。");
  if(!Number.isInteger(p.count)||p.low>=p.high)throw Error("本数または周波数範囲が不正です。");
  for(const k of ["color","color2"])if(typeof p[k]!=="string"||!/^#[0-9a-f]{6}$/i.test(p[k]))throw Error("色は #RRGGBB 形式にしてください。");
  return p;
 }
 const clamp=(v,lo=0,hi=1)=>Math.max(lo,Math.min(hi,v));
 const N=2048,win=Float32Array.from({length:N},(_,i)=>.5-.5*Math.cos(2*Math.PI*i/(N-1)));
 function analyze(channels,rate,time){
  const re=new Float64Array(N),im=new Float64Array(N),wave=new Float32Array(N);
  const start=Math.floor(time*rate)-N/2;
  if(!channels.length||!Number.isFinite(rate)||rate<=0||!Number.isFinite(time))return {bins:new Float32Array(N/2+1),wave};
  // Use waveform average for display; sum channel power separately to retain anti-phase audio.
  const bins=new Float32Array(N/2+1);
  for(const ch of channels){
   re.fill(0);im.fill(0);
   for(let i=0;i<N;i++){const v=ch[start+i]||0;wave[i]+=v/channels.length;re[i]=v*win[i];}
   for(let i=1,j=0;i<N;i++){let bit=N>>1;for(;j&bit;bit>>=1)j^=bit;j^=bit;if(i<j){const v=re[i];re[i]=re[j];re[j]=v;}}
   for(let len=2;len<=N;len*=2){
    const a=-2*Math.PI/len,wr=Math.cos(a),wi=Math.sin(a);
    for(let base=0;base<N;base+=len){let r=1,q=0;
     for(let i=0;i<len/2;i++){const j=base+i,k=j+len/2,x=r*re[k]-q*im[k],y=r*im[k]+q*re[k];re[k]=re[j]-x;im[k]=im[j]-y;re[j]+=x;im[j]+=y;const next=r*wr-q*wi;q=r*wi+q*wr;r=next;}
    }
   }
   for(let i=0;i<bins.length;i++)bins[i]+=(re[i]**2+im[i]**2)/channels.length;
  }
  for(let i=0;i<bins.length;i++)bins[i]=Math.sqrt(bins[i])*4/N;
  return {bins,wave};
 }
 function bands(data,rate,p,volume=1){
  return Array.from({length:p.count},(_,i)=>{
   const ratio=p.high/p.low,a=p.low*ratio**(i/p.count)*N/rate,b=p.low*ratio**((i+1)/p.count)*N/rate;
   if(a>=data.bins.length)return 0;
   const from=clamp(Math.floor(a),1,data.bins.length-1),to=clamp(Math.ceil(b),from+1,data.bins.length);
   let max=0;for(let j=from;j<to;j++)max=Math.max(max,data.bins[j]||0);
   return clamp(Math.sqrt(max*p.gain*volume));
  });
 }
 function sourceTime(source,position){
  if(!source||source.kind!=="video"||source.props?.visible===false||source.props?.muted===true||position<source.start||position>=source.start+source.length)return null;
  return source.offset+position-source.start;
 }
 function draw(ctx,data,rate,p,w,h,volume=1){
  ctx.clearRect(0,0,w,h);
  if(!data||volume<=0)return;
  const v=bands(data,rate,p,volume);
  ctx.save();const grad=ctx.createLinearGradient(0,h,w,0);grad.addColorStop(0,p.color);grad.addColorStop(1,p.color2);ctx.fillStyle=ctx.strokeStyle=grad;ctx.shadowColor=p.color;ctx.shadowBlur=p.glow;
  const margin=w*.035,step=(w-2*margin)/p.count,bar=step*(1-p.gap/100),height=h*.85;
  const rect=(x,y,w,h)=>{if(h<=0||w<=0)return;if(p.round&&ctx.roundRect){ctx.beginPath();ctx.roundRect(x,y,w,h,Math.min(w,h)*p.round/100);ctx.fill();}else ctx.fillRect(x,y,w,h);};
  if(p.mode==="wave"||p.mode==="line"){
   ctx.lineWidth=Math.max(1,bar*.2);ctx.beginPath();
   const points=p.mode==="wave"?Array.from({length:p.count},(_,i)=>clamp(data.wave[Math.floor(i*(N-1)/(p.count-1))]*p.gain*volume,-1,1)):v;
   points.forEach((a,i)=>{const x=margin+(w-2*margin)*i/(points.length-1),y=p.mode==="wave"?h/2-a*height/2:h*.94-a*height;i?ctx.lineTo(x,y):ctx.moveTo(x,y);});ctx.stroke();
  }else if(p.mode==="circle"){
   const r=Math.min(w,h)*.24,m=Math.min(w,h)*.22;ctx.lineWidth=Math.max(1,2*Math.PI*r/p.count*(1-p.gap/100));ctx.lineCap=p.round?"round":"butt";
   v.forEach((a,i)=>{if(a<=0)return;const t=i*2*Math.PI/p.count-Math.PI/2,c=Math.cos(t),s=Math.sin(t);ctx.beginPath();ctx.moveTo(w/2+c*r,h/2+s*r);ctx.lineTo(w/2+c*(r+a*m),h/2+s*(r+a*m));ctx.stroke();});
  }else v.forEach((a,i)=>{
   if(a<=0)return;const x=margin+i*step+(step-bar)/2,bottom=h*.94;
   if(p.mode==="dots"){const r=Math.min(bar/2,height/36);for(let j=0;j<Math.min(36,Math.ceil(a*36));j++){ctx.beginPath();ctx.arc(x+bar/2,bottom-r-j*height/36,r,0,2*Math.PI);ctx.fill();}}
   else if(p.mode==="mirror")rect(x,h/2-a*height/2,bar,a*height);
   else rect(x,bottom-a*height,bar,a*height);
  });
  ctx.restore();
 }
 return {modes,defaults,limits,normalize,analyze,bands,sourceTime,draw};
})();