"use strict";
// Visual-only fragmentation of the original item, not an independent particle overlay.
globalThis.WorkspaceShatter=(()=>{
 const defaults=Object.freeze({mode:"voronoi",duration:1,columns:6,rows:4,size:120,originX:50,originY:50,delay:45,distance:50,reverse:0,spread:350,fall:250,spin:180,seed:1});
 const limits=Object.freeze({duration:[.05,30],columns:[2,10],rows:[2,6],size:[16,1500],originX:[0,100],originY:[0,100],delay:[0,90],distance:[0,100],reverse:[0,1],spread:[0,1500],fall:[-1500,1500],spin:[0,720],seed:[0,4294967295]});
 const clamp=(v,lo=0,hi=1)=>Math.max(lo,Math.min(hi,v));
 function normalize(value=undefined){
  if(value===undefined)value={mode:"voronoi"};
  if(!value||typeof value!=="object"||Array.isArray(value)||Object.keys(value).some(k=>!Object.hasOwn(defaults,k)))throw Error("砕け散る設定が不正です。");
  // Preserve the first version of saved settings that did not specify a mode.
  const legacy=!Object.hasOwn(value,"mode")&&!["size","originX","originY","delay","distance","reverse"].some(k=>Object.hasOwn(value,k))&&Object.keys(value).length>0;
  const p={...defaults,...(legacy?{mode:"triangles",delay:0,distance:0}:{}),...value};
  if(!["voronoi","triangles"].includes(p.mode))throw Error("破片形式が不正です。");
  for(const [k,[lo,hi]] of Object.entries(limits))if(!Number.isFinite(p[k])||p[k]<lo||p[k]>hi||(["rows","columns","seed","reverse"].includes(k)&&!Number.isInteger(p[k])))throw Error("shatter."+k+" の値が不正です。");
  return p;
 }
 function progress(p,time,length){
  if(!Number.isFinite(time)||!Number.isFinite(length)||length<=0)return 0;
  const span=Math.min(length,p.duration);
  return p.reverse?1-clamp(time/span):clamp((time-(length-span))/span);
 }
 function rand(seed,i,k){let v=(seed^Math.imul(i+1,0x9e3779b1)^Math.imul(k+1,0x85ebca6b))>>>0;v=Math.imul(v^(v>>>16),0x7feb352d);v=Math.imul(v^(v>>>15),0x846ca68b);return ((v^(v>>>16))>>>0)/4294967296;}
 function triangles(p){
  const vertices=Array.from({length:(p.rows+1)*(p.columns+1)},(_,i)=>{
   const x=i%(p.columns+1),y=Math.floor(i/(p.columns+1));
   return [(x+(x>0&&x<p.columns?(rand(p.seed,i,0)-.5)*.62:0))/p.columns,(y+(y>0&&y<p.rows?(rand(p.seed,i,1)-.5)*.62:0))/p.rows];
  }),out=[];
  for(let y=0;y<p.rows;y++)for(let x=0;x<p.columns;x++){
   const i=y*(p.columns+1)+x,a=vertices[i],b=vertices[i+1],c=vertices[i+p.columns+1],d=vertices[i+p.columns+2];
   for(const points of (rand(p.seed,i,2)<.5?[[a,b,d],[a,d,c]]:[[a,b,c],[b,d,c]])){
    const j=out.length,cx=points.reduce((s,v)=>s+v[0],0)/3,cy=points.reduce((s,v)=>s+v[1],0)/3;
    const angle=Math.atan2(cy-.5,cx-.5)+(rand(p.seed,j,3)-.5)*.55;
    out.push({points,cx,cy,vx:Math.cos(angle)*(.45+.55*rand(p.seed,j,4)),vy:Math.sin(angle)*(.45+.55*rand(p.seed,j,4)),rotation:2*rand(p.seed,j,5)-1});
   }
  }
  return out;
 }
 // Clip each cell against the perpendicular bisectors of all other sites.
 // Coordinates are normalized; the squared metric preserves the source aspect ratio.
 function voronoi(p,width,height){
  const aspect=width/height,target=Math.max(1,Math.min(120,Math.round(width*height/(p.size*p.size))));
  const cols=Math.max(1,Math.min(120,Math.round(Math.sqrt(target*aspect)))),rows=Math.max(1,Math.min(Math.floor(120/cols),Math.round(target/cols)));
  const scale=Math.max(width,height),mx=(width/scale)**2,my=(height/scale)**2;
  const sites=Array.from({length:cols*rows},(_,i)=>[(i%cols+.12+.76*rand(p.seed,i,11))/cols,(Math.floor(i/cols)+.12+.76*rand(p.seed,i,12))/rows]);
  const clip=(poly,a,b,k)=>{
   const out=[];for(let i=0;i<poly.length;i++){
    const v=poly[i],w=poly[(i+1)%poly.length],d=a*v[0]+b*v[1]-k,e=a*w[0]+b*w[1]-k;
    if(d<=0)out.push(v);
    if((d<0&&e>0)||(d>0&&e<0)){const t=d/(d-e);out.push([clamp(v[0]+(w[0]-v[0])*t),clamp(v[1]+(w[1]-v[1])*t)]);}
   }return out;
  };
  return sites.map(([x,y],i)=>{
   let points=[[0,0],[1,0],[1,1],[0,1]];
   for(let j=0;j<sites.length&&points.length;j++){if(i===j)continue;const [a,b]=sites[j];points=clip(points,2*(a-x)*mx,2*(b-y)*my,(a*a-x*x)*mx+(b*b-y*y)*my);}
   let area=0,sx=0,sy=0;
   for(let j=0;j<points.length;j++){const a=points[j],b=points[(j+1)%points.length],cross=a[0]*b[1]-b[0]*a[1];area+=cross;sx+=(a[0]+b[0])*cross;sy+=(a[1]+b[1])*cross;}
   const cx=Math.abs(area)>1e-14?sx/(3*area):x,cy=Math.abs(area)>1e-14?sy/(3*area):y;
   return {points,cx,cy};
  }).filter(s=>s.points.length>=3);
 }
 function shards(p,width=1920,height=1080){
  width=Math.max(1,Math.min(16384,Number.isFinite(width)?width:1920));height=Math.max(1,Math.min(16384,Number.isFinite(height)?height:1080));
  const parts=p.mode==="triangles"?triangles(p):voronoi(p,width,height);
  const ox=p.originX/100,oy=p.originY/100,far=Math.hypot(Math.max(ox,1-ox)*width,Math.max(oy,1-oy)*height);
  return parts.map((part,j)=>{
   const dx=(part.cx-ox)*width,dy=(part.cy-oy)*height,d=clamp(Math.hypot(dx,dy)/far);
   // Retain the exact old direction law for unmodified legacy triangle effects.
   const legacy=p.mode==="triangles"&&p.originX===50&&p.originY===50&&p.distance===0;
   const angle=Math.atan2(dy,dx)+(rand(p.seed,j,3)-.5)*.55;
   const speed=.45+.55*rand(p.seed,j,4);
   return {...part,distance:d,vx:legacy?part.vx:Math.cos(angle)*speed,vy:legacy?part.vy:Math.sin(angle)*speed,rotation:2*rand(p.seed,j,5)-1};
  });
 }
 function pose(shard,p,u){
  const wait=(shard.distance||0)*p.delay/100,t=clamp((u-wait)/(1-wait)),e=1-(1-t)**1.8;
  const speed=1-p.distance/100*(shard.distance||0)*.75;
  return {dx:shard.vx*p.spread*e*speed,dy:shard.vy*p.spread*e*speed+p.fall*t*t,rotation:shard.rotation*p.spin*t,alpha:clamp((1-t)/.4)};
 }
 function fit(width,height,sourceWidth,sourceHeight){
  const s=Math.min(width/sourceWidth,height/sourceHeight),w=sourceWidth*s,h=sourceHeight*s;
  return {x:(width-w)/2,y:(height-h)/2,w,h};
 }
 function draw(ctx,frame,rect,parts,p,u,unit,width,height){
  ctx.clearRect(0,0,width,height);
  if(u>=1)return;
  if(u<=0){ctx.drawImage(frame,0,0);return;}
  for(const part of parts){
   const v=pose(part,p,u),cx=rect.x+part.cx*rect.w,cy=rect.y+part.cy*rect.h;
   ctx.save();ctx.globalAlpha=v.alpha;ctx.translate(cx+v.dx*unit,cy+v.dy*unit);ctx.rotate(v.rotation*Math.PI/180);ctx.translate(-cx,-cy);
   ctx.beginPath();part.points.forEach(([x,y],i)=>{const px=rect.x+x*rect.w,py=rect.y+y*rect.h;i?ctx.lineTo(px,py):ctx.moveTo(px,py);});ctx.closePath();ctx.clip();
   ctx.drawImage(frame,0,0);ctx.restore();
  }
 }
 return {defaults,limits,normalize,progress,shards,pose,fit,draw};
})();