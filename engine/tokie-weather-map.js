/* Top-down diagnostic view of the procedural weather field. */
"use strict";
(function(root){
 const field=typeof module==="object"&&module.exports?require("./tokie-weather-field.js"):root.TokieWeatherField;
 const cache=new WeakMap(),clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
 function contours(g,level,step,emit){
  const {nx,nz,press}=g;
  for(let j=0;j<nz-1;j++)for(let i=0;i<nx-1;i++){
   const k=i+nx*j,values=[press[k],press[k+1],press[k+nx+1],press[k+nx]];
   const corners=[[i,j],[i+1,j],[i+1,j+1],[i,j+1]],hits=[];
   for(let e=0;e<4;e++){
    const n=(e+1)%4,a=values[e],b=values[n];
    if((a<level)===(b<level))continue;
    const t=(level-a)/(b-a);
    hits.push([corners[e][0]+t*(corners[n][0]-corners[e][0]),corners[e][1]+t*(corners[n][1]-corners[e][1])]);
   }
   const segment=(a,b)=>emit(a[0]/(nx-1),a[1]/(nz-1),b[0]/(nx-1),b[1]/(nz-1));
   if(hits.length===2)segment(hits[0],hits[1]);
   else if(hits.length===4){
    // Resolve the saddle using the cell centre consistently.
    const middle=values.reduce((a,b)=>a+b,0)/4;
    if((middle<level)===(values[0]<level)){segment(hits[0],hits[1]);segment(hits[2],hits[3]);}
    else{segment(hits[0],hits[3]);segment(hits[1],hits[2]);}
   }
  }
 }
 function draw(surface,p,time){
  const ctx=surface.getContext("2d",{willReadFrequently:true}),w=surface.width,h=surface.height,s=field.settings(p),g=field.grid(s,time);
  const mode=p.skyWeatherView,showWater=mode==="all"||mode==="vapor",showPressure=mode==="all"||mode==="pressure",showWind=mode==="all"||mode==="wind";
  ctx.clearRect(0,0,w,h);ctx.fillStyle="#102334";ctx.fillRect(0,0,w,h);
  if(showWater){
   const image=ctx.createImageData(w,h);
   for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    const v=clamp(g.interp(g.water,x/(w-1)-.5,y/(h-1)-.5)/30,0,1),k=4*(x+w*y);
    image.data[k]=20+v*52;image.data[k+1]=42+v*145;image.data[k+2]=62+v*155;image.data[k+3]=255;
   }
   ctx.putImageData(image,0,0);
  }
  const labels=[];
  if(showPressure&&s.pressureVariation>0){
   const step=p.skyWeatherContour,lo=Math.min(...g.press),hi=Math.max(...g.press);
   ctx.strokeStyle="#fff1ac";ctx.lineWidth=1.3;ctx.beginPath();
   for(let level=Math.ceil(lo/step)*step;level<=hi;level+=step){
    let best=null,score=Infinity;
    contours(g,level,step,(x,y,u,v)=>{
     ctx.moveTo(x*w,y*h);ctx.lineTo(u*w,v*h);
     const mx=(x+u)*w/2,my=(y+v)*h/2,d=Math.hypot(mx-w/2,my-h/2);
     if(mx>22&&mx<w-22&&my>30&&my<h-30&&d<score){best=[mx,my];score=d;}
    });
    if(best)labels.push([...best,level]);
   }
   ctx.stroke();
  }
  if(showWind){
   ctx.strokeStyle="#ffffff";ctx.lineWidth=1.5;ctx.beginPath();
   for(let j=0;j<6;j++)for(let i=0;i<9;i++){
    const u=(i+.5)/9,v=(j+.5)/6,x=u*w,y=v*h;
    const vx=g.interp(g.vx,u-.5,v-.5),vz=g.interp(g.vz,u-.5,v-.5);
    const dx=vx*w/s.width,dy=vz*h/s.depth,n=Math.hypot(dx,dy);
    if(n<1e-9)continue;
    const len=Math.min(w/15,h/10)*Math.min(1,Math.hypot(vx,vz)/Math.max(1,s.windSpeed));
    const ax=dx/n*len,ay=dy/n*len,ex=x+ax/2,ey=y+ay/2;
    ctx.moveTo(x-ax/2,y-ay/2);ctx.lineTo(ex,ey);
    ctx.moveTo(ex-ax*.35-ay*.25,ey-ay*.35+ax*.25);ctx.lineTo(ex,ey);
    ctx.lineTo(ex-ax*.35+ay*.25,ey-ay*.35-ax*.25);
   }
   ctx.stroke();
  }
  const placed=[];
  ctx.font="10px sans-serif";ctx.textBaseline="middle";
  for(const [x,y,level] of labels){
   if(placed.length>=6||placed.some(([a,b])=>Math.hypot(a-x,b-y)<40))continue;
   const label=String(Number(level.toFixed(1))),tw=ctx.measureText(label).width;
   ctx.fillStyle="rgba(16,35,52,.88)";ctx.fillRect(x-tw/2-2,y-6,tw+4,12);
   ctx.fillStyle="#fff1ac";ctx.fillText(label,x-tw/2,y);placed.push([x,y]);
  }
  ctx.fillStyle="rgba(10,24,37,.82)";ctx.fillRect(0,0,w,20);ctx.fillRect(0,h-20,w,20);
  ctx.font="12px sans-serif";ctx.textBaseline="middle";ctx.fillStyle="#f0f6ff";
  ctx.fillText("気象場  /  "+({all:"総合",pressure:"等圧線",vapor:"水蒸気",wind:"風"})[mode],8,10);
  const lo=Math.min(...g.press),hi=Math.max(...g.press);
  const legend=mode==="pressure"||mode==="all"?lo.toFixed(1)+"–"+hi.toFixed(1)+" hPa":
   mode==="vapor"?"水蒸気  0–30 g/kg":"風速  基準 "+s.windSpeed.toFixed(1)+" m/s";
  ctx.fillText(legend,8,h-10);
  return surface;
 }
 function paint(canvas,ctx,rows,w,h){
  if(!rows.length)return false;
  let entry=cache.get(canvas);
  if(!entry){entry={surface:canvas.ownerDocument.createElement("canvas")};cache.set(canvas,entry);}
  const row=rows[rows.length-1],p=row.item.props,t=row.time||0,s=entry.surface;
  const key=JSON.stringify([field.settings(p),p.skyWeatherView,p.skyWeatherContour,t]);
  if(entry.key!==key){
   s.width=320;s.height=192;draw(s,p,t);entry.key=key;
  }
  const width=w*.46,height=width*192/320,x=w-width-w*.025,y=h*.035;
  ctx.save();ctx.globalAlpha=clamp(p.skyWeatherOpacity/100*(row.envFade??1),0,1);
  ctx.drawImage(s,x,y,width,height);ctx.strokeStyle="#a8c6db";ctx.lineWidth=1;ctx.strokeRect(x,y,width,height);ctx.restore();
  return true;
 }
 const api={contours,draw,paint};
 if(typeof module==="object"&&module.exports)module.exports=api;else root.TokieWeatherMap=api;
})(globalThis);
