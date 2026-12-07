"use strict";
// Visual-only fragmentation of the original item, not an independent particle overlay.
globalThis.WorkspaceShatter=(()=>{
 const defaults=Object.freeze({duration:1,columns:6,rows:4,spread:350,fall:250,spin:180,seed:1});
 const limits=Object.freeze({duration:[.05,30],columns:[2,10],rows:[2,6],spread:[0,1500],fall:[-1500,1500],spin:[0,720],seed:[0,4294967295]});
 const clamp=(v,lo=0,hi=1)=>Math.max(lo,Math.min(hi,v));
 function normalize(value={}){
  if(!value||typeof value!=="object"||Array.isArray(value)||Object.keys(value).some(k=>!Object.hasOwn(defaults,k)))throw Error("砕け散る設定が不正です。");
  const p={...defaults,...value};
  for(const [k,[lo,hi]] of Object.entries(limits))if(!Number.isFinite(p[k])||p[k]<lo||p[k]>hi||(["rows","columns","seed"].includes(k)&&!Number.isInteger(p[k])))throw Error("shatter."+k+" の値が不正です。");
  return p;
 }
 function progress(p,time,length){
  if(!Number.isFinite(time)||!Number.isFinite(length)||length<=0)return 0;
  const span=Math.min(length,p.duration);
  return clamp((time-(length-span))/span);
 }
 function rand(seed,i,k){let v=(seed^Math.imul(i+1,0x9e3779b1)^Math.imul(k+1,0x85ebca6b))>>>0;v=Math.imul(v^(v>>>16),0x7feb352d);v=Math.imul(v^(v>>>15),0x846ca68b);return ((v^(v>>>16))>>>0)/4294967296;}
 function shards(p){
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
 function pose(shard,p,u){
  const t=clamp(u),e=1-(1-t)**1.8;
  return {dx:shard.vx*p.spread*e,dy:shard.vy*p.spread*e+p.fall*t*t,rotation:shard.rotation*p.spin*t,alpha:clamp((1-t)/.4)};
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