/* Top-down diagnostic view of the procedural weather field. */
"use strict";
(function(root){
 const field=typeof module==="object"&&module.exports?require("./tokie-weather-field.js"):root.TokieWeatherField;
 const synoptic=typeof module==="object"&&module.exports?require("./tokie-synoptic.js"):root.TokieSynoptic;
 const terrain=typeof module==="object"&&module.exports?require("./tokie-terrain.js"):null;
 const world=typeof module==="object"&&module.exports?require("./tokie-world-terrain.js"):null;
 const cache=new WeakMap(),clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
 const landCache=new Map();
 function chartLand(p,config){
  if(p.skyWeatherPhysical){config=config||field.settings(p).climate.terrain;if(!config)return null;}
  const key=JSON.stringify([p.skyWeatherSeed,p.skyWeatherX,p.skyWeatherZ,p.skyWeatherWidth,p.skyWeatherDepth,config]);
  if(landCache.has(key))return landCache.get(key);
  const w=80,h=48,values=new Float32Array(w*h),wld=world||root.TokieWorldTerrain,tr=terrain||root.TokieTerrain;
  const settings=config&&wld?wld.settings(config):null;
  for(let j=0;j<h;j++)for(let i=0;i<w;i++){
   const u=i/(w-1)-.5,v=j/(h-1)-.5;
   values[j*w+i]=settings?wld.surface(p.skyWeatherX+u*p.skyWeatherWidth,p.skyWeatherZ+v*p.skyWeatherDepth,settings).bed:
    tr.sample(u*4+3.1,v*4-1.7,0,{seed:p.skyWeatherSeed}).bed;
  }
  const result={w,h,values};landCache.set(key,result);if(landCache.size>6)landCache.delete(landCache.keys().next().value);
  return result;
 }
 function drawChart(surface,p,time,config){
  const ctx=surface.getContext("2d",{willReadFrequently:true}),w=surface.width,h=surface.height,s=field.settings(p,time);
  const image=ctx.createImageData(w,h),land=p.skyWeatherChartLand!==false?chartLand(p,config):null;
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
   let bed=-1;
   if(land){
    const u=x/(w-1)*(land.w-1),v=y/(h-1)*(land.h-1),i=Math.min(land.w-2,Math.floor(u)),j=Math.min(land.h-2,Math.floor(v));
    const a=u-i,b=v-j,k=j*land.w+i,ar=land.values;
    bed=(ar[k]*(1-a)+ar[k+1]*a)*(1-b)+(ar[k+land.w]*(1-a)+ar[k+land.w+1]*a)*b;
   }
   const grain=((Math.imul(x+13,73856093)^Math.imul(y+29,19349663))>>>0)%11-5;
   const blend=(a,b,t)=>a.map((c,i)=>c+(b[i]-c)*clamp(t,0,1));
   const color=bed>0?blend(blend([120,148,110],[99,132,96],bed/.06),[124,123,105],(bed-.07)/.13):
    blend([76,126,150],[58,100,133],-bed/.12);
   const k=4*(y*w+x);for(let c=0;c<3;c++)image.data[k+c]=color[c]+grain*.5;image.data[k+3]=255;
  }
  ctx.putImageData(image,0,0);
  const nx=65,nz=41,press=new Float64Array(nx*nz);
  for(let j=0;j<nz;j++)for(let i=0;i<nx;i++)press[j*nx+i]=field.pressure(i/(nx-1)-.5,j/(nz-1)-.5,s);
  const g={nx,nz,press},step=p.skyWeatherContour,lo=Math.min(...press),hi=Math.max(...press);
  const contourLabels=[];
  ctx.strokeStyle="rgba(244,248,255,.92)";ctx.lineWidth=1.25;ctx.beginPath();
  if(step>0)for(let level=Math.ceil(lo/step)*step,index=0;level<=hi;level+=step,index++){
   let candidate=null,score=Infinity;
   const tx=(.18+((index*37)%65)/100)*w,ty=(.17+((index*23)%65)/100)*h;
   contours(g,level,step,(x,y,u,v)=>{
    ctx.moveTo(x*w,y*h);ctx.lineTo(u*w,v*h);
    const mx=(x+u)*w/2,my=(y+v)*h/2,d=Math.hypot(mx-tx,my-ty);
    if(mx>22&&mx<w-22&&my>30&&my<h-28&&d<score){candidate=[mx,my,level];score=d;}
   });
   if(index%4===0&&candidate)contourLabels.push(candidate);
  }
  ctx.stroke();
  if(p.skyWeatherChartLabels!==false){
   const labels=[];ctx.font="bold 10px sans-serif";ctx.textAlign="center";ctx.textBaseline="middle";
   for(const [x,y,level] of contourLabels){
    if(labels.length>=7||labels.some(([a,b])=>Math.hypot(a-x,b-y)<35))continue;
    labels.push([x,y]);const text=String(Number(level.toFixed(1))),tw=ctx.measureText(text).width;
    ctx.fillStyle="rgba(38,63,80,.88)";ctx.fillRect(x-tw/2-2,y-6,tw+4,12);
    ctx.fillStyle="#f5f8ff";ctx.fillText(text,x,y);
   }
   for(const f of synoptic.fronts(s)){
    const pts=f.points.map(([x,z])=>[(x+.5)*w,(z+.5)*h]),cold=f.type==="cold";
    ctx.strokeStyle=cold?"#287cf1":"#ee464c";ctx.fillStyle=ctx.strokeStyle;ctx.lineWidth=2.3;ctx.beginPath();
    pts.forEach(([x,y],i)=>i?ctx.lineTo(x,y):ctx.moveTo(x,y));ctx.stroke();
    for(let i=4;i<pts.length-1;i+=5){
     const [x,y]=pts[i],[ax,ay]=pts[i-1],[bx,by]=pts[i+1],len=Math.hypot(bx-ax,by-ay)||1;
     ctx.save();ctx.translate(x,y);ctx.rotate(Math.atan2(by-ay,bx-ax));ctx.beginPath();
     if(cold){ctx.moveTo(-4,0);ctx.lineTo(0,-7*f.turn);ctx.lineTo(4,0);}
     else {ctx.arc(0,0,4,Math.PI,0,f.turn>0);}
     ctx.closePath();ctx.fill();ctx.restore();
    }
   }
   const placed=[];
   for(const e of synoptic.extrema(s)){
    const x=(e.x+.5)*w,y=(e.z+.5)*h;
    if(x<15||x>w-15||y<28||y>h-25||placed.some(([a,b])=>Math.hypot(a-x,b-y)<28))continue;
    placed.push([x,y]);ctx.textAlign="center";ctx.textBaseline="middle";
    ctx.font="bold 17px sans-serif";ctx.lineWidth=3;ctx.strokeStyle="#243749";
    const label=e.type==="high"?"高":e.type==="low"?"低":"台";
    ctx.strokeText(label,x,y);ctx.fillStyle=e.type==="high"?"#80b8ff":"#ff9692";ctx.fillText(label,x,y);
    ctx.font="bold 10px sans-serif";ctx.strokeText(String(Math.round(e.pressure)),x,y+12);ctx.fillStyle="#fff";ctx.fillText(String(Math.round(e.pressure)),x,y+12);
   }
   ctx.textAlign="start";
  }
  ctx.fillStyle="rgba(18,35,49,.82)";ctx.fillRect(0,0,w,19);ctx.fillRect(0,h-17,w,17);
  ctx.fillStyle="#f0f6ff";ctx.font="11px sans-serif";ctx.textBaseline="middle";
  ctx.fillText("プロシージャル天気図  /  海面更正気圧",7,10);
  ctx.fillText(lo.toFixed(1)+"–"+hi.toFixed(1)+" hPa  ·  模式図",7,h-8);
  return surface;
 }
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
 function draw(surface,p,time,config=null){
  if(p.skyWeatherView==="chart")return drawChart(surface,p,time,config);
  const ctx=surface.getContext("2d",{willReadFrequently:true}),w=surface.width,h=surface.height,s=field.settings(p,time),g=field.grid(s,time);
  const mode=p.skyWeatherView,showWater=mode==="all"||mode==="vapor"||mode==="vaporFlow",showPressure=mode==="all"||mode==="pressure",showWind=mode==="all"||mode==="wind"||mode==="windBelts"&&s.climate&&s.windBelts;
  ctx.clearRect(0,0,w,h);ctx.fillStyle="#102334";ctx.fillRect(0,0,w,h);
  if(mode==="windBelts"&&s.climate&&s.windBelts){
   const image=ctx.createImageData(w,h),colors=[[35,160,177],[232,169,68],[139,113,211]];
   for(let y=0;y<h;y++){
    const lat=Math.max(-89.9,Math.min(89.9,s.climate.latitude-(s.centerZ+(y/(h-1)-.5)*s.depth)/111195));
    const b=field.windBelts(lat,s.climate.day,s.windSpeed),weights=[b.tropical,b.mid,b.polar];
    for(let x=0;x<w;x++){const k=4*(x+w*y);for(let c=0;c<3;c++)image.data[k+c]=colors.reduce((v,a,i)=>v+a[c]*weights[i],0);image.data[k+3]=255;}
   }
   ctx.putImageData(image,0,0);
  }
  if(mode==="verticalWind"){
   const image=ctx.createImageData(w,h);
   for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    const v=clamp(g.interp(g.vy,x/(w-1)-.5,y/(h-1)-.5)/2,-1,1),k=4*(x+w*y);
    image.data[k]=35+210*Math.max(0,v);image.data[k+1]=45+110*Math.abs(v);
    image.data[k+2]=60+190*Math.max(0,-v);image.data[k+3]=255;
   }
   ctx.putImageData(image,0,0);
  }
  if(showWater){
   const image=ctx.createImageData(w,h);
   for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    const v=clamp(g.interp(g.water,x/(w-1)-.5,y/(h-1)-.5)/30,0,1),k=4*(x+w*y);
    image.data[k]=20+v*52;image.data[k+1]=42+v*145;image.data[k+2]=62+v*155;image.data[k+3]=255;
   }
   ctx.putImageData(image,0,0);
  }
  if(mode==="vaporFlow"){
   for(const {points,phase,dt} of field.vaporPaths(g,s)){
    const moisture=clamp(points.reduce((sum,v)=>sum+v.water,0)/(points.length*30),0,1);
    if(moisture<=0)continue;
    ctx.beginPath();
    points.forEach((v,i)=>{const x=(v.x+.5)*w,y=(v.z+.5)*h;if(i)ctx.lineTo(x,y);else ctx.moveTo(x,y);});
    ctx.strokeStyle="rgba(195,242,255,"+(.15+.65*moisture)+")";ctx.lineWidth=1.2;ctx.stroke();
    const n=points.length-1,offset=((phase*n+time*s.timeScale/dt)%n+n)%n,i=Math.floor(offset),f=offset-i;
    const a=points[n-i],b=points[n-i-1],x=(a.x+(b.x-a.x)*f+.5)*w,y=(a.z+(b.z-a.z)*f+.5)*h;
    ctx.fillStyle="rgba(238,253,255,"+Math.min(1,offset/2,(n-offset)/2)+")";
    ctx.beginPath();ctx.arc(x,y,2.2,0,Math.PI*2);ctx.fill();
   }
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
  ctx.fillText("気象場  /  "+({all:"総合",pressure:"等圧線",vapor:"水蒸気",vaporFlow:"水蒸気の流れ",wind:"風",verticalWind:"上昇・下降気流",windBelts:"風帯"})[mode],8,10);
  const lo=Math.min(...g.press),hi=Math.max(...g.press);
  const legend=mode==="pressure"||mode==="all"?lo.toFixed(1)+"–"+hi.toFixed(1)+" hPa":
   mode==="vaporFlow"?"水蒸気 0–30 g/kg / 点の進行方向が風向":mode==="vapor"?"水蒸気  0–30 g/kg":mode==="windBelts"?(s.climate&&s.windBelts?"青緑：貿易風 / 黄：偏西風 / 紫：極偏東風":"実距離モードと風帯を有効にしてください"):mode==="verticalWind"?(s.climate?"青：下降 / 赤：上昇  ±2 m/s":"実距離・地形に連動する気圧を有効にしてください"):"風速  基準 "+s.windSpeed.toFixed(1)+" m/s";
  ctx.fillText(legend,8,h-10);
  return surface;
 }
 function paint(canvas,ctx,rows,w,h){
  if(!rows.length)return false;
  let entry=cache.get(canvas);
  if(!entry){entry={surface:canvas.ownerDocument.createElement("canvas")};cache.set(canvas,entry);}
  const row=rows[rows.length-1],p=row.item.props,t=row.time||0,s=entry.surface;
  const key=JSON.stringify([field.settings(p,t),p.skyWeatherView,p.skyWeatherContour,p.skyWeatherChartLand,p.skyWeatherChartLabels,row.chartTerrain,t]);
  if(entry.key!==key){
   s.width=p.skyWeatherView==="chart"?480:320;s.height=p.skyWeatherView==="chart"?288:192;draw(s,p,t,row.chartTerrain);entry.key=key;
  }
  const width=w*(p.skyWeatherView==="chart"?.68:.46),height=width*192/320,x=w-width-w*.025,y=h*.035;
  ctx.save();ctx.globalAlpha=clamp(p.skyWeatherOpacity/100*(row.envFade??1),0,1);
  ctx.drawImage(s,x,y,width,height);ctx.strokeStyle="#a8c6db";ctx.lineWidth=1;ctx.strokeRect(x,y,width,height);ctx.restore();
  return true;
 }
 const api={contours,draw,drawChart,paint};
 if(typeof module==="object"&&module.exports)module.exports=api;else root.TokieWeatherMap=api;
})(globalThis);
