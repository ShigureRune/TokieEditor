/* Screen-space light compositor for the planar preview (not a material/shadow engine). */
const TokieLightRender=(()=>{
"use strict";
const radians=Math.PI/180, clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const strength=n=>1-Math.exp(-n/100);
function rgb(hex){return [1,3,5].map(i=>parseInt(hex.slice(i,i+2),16));}
function rgba(c,a){return "rgba("+c.join(",")+","+clamp(a,0,1)+")";}
function hsv(h){const f=n=>{const k=(n+h/60)%6;return Math.round(255*(1-Math.max(0,Math.min(k,4-k,1))));};return [f(5),f(3),f(1)];}
function radial(ctx,x,y,r,c,a,falloff){
 const g=ctx.createRadialGradient(x,y,0,x,y,r);
 for(let i=0;i<=8;i++){const u=i/8;g.addColorStop(u,rgba(c,a*Math.pow(1-u,Math.max(.1,falloff))));}
 ctx.fillStyle=g;ctx.fillRect(x-r,y-r,2*r,2*r);
}
function axis(p){
 const a=(p.rotationZ||0)*radians,b=(p.rotationX||0)*radians,c=(p.rotationY||0)*radians;
 // Local +Y direction, rotated about X/Y/Z.
 const x=Math.sin(c)*Math.sin(b),y=Math.cos(b);
 const dx=x*Math.cos(a)-y*Math.sin(a),dy=x*Math.sin(a)+y*Math.cos(a);
 return Math.hypot(dx,dy)<1e-6?a+Math.PI/2:Math.atan2(dy,dx);
}
function drawOne(ctx,item,t,w,h,scale=1,budget=512){
 const p=item.props,c=rgb(p.color),a=strength(p.intensity);if(!p.enabled||a===0)return 0;
 const x=w/2+(p.x||0)*scale,y=h/2+(p.y||0)*scale,r=Math.max(1,(p.range||1)*scale),dir=axis(p);
 ctx.save();try{
 switch(item.lightType){
 case "ambient":ctx.fillStyle=rgba(c,a);ctx.fillRect(0,0,w,h);break;
 case "point":radial(ctx,x,y,r,c,a,p.falloff);break;
 case "spot":{
  const half=p.angle*radians/2,soft=p.softness/100,n=24;
  // Disjoint angular strips avoid over-brightening feathered edges.
  for(let i=0;i<n;i++){
   const lo=-half+2*half*i/n,hi=-half+2*half*(i+1)/n,u=Math.abs((lo+hi)/2)/half;
   const feather=soft?clamp((1-u)/soft,0,1):1;
   ctx.save();ctx.beginPath();ctx.moveTo(x,y);ctx.arc(x,y,r,dir+lo,dir+hi);ctx.closePath();ctx.clip();radial(ctx,x,y,r,c,a*feather,p.falloff);ctx.restore();
  }break;}
 case "directional":{
  const dx=Math.cos(dir),dy=Math.sin(dir),extent=Math.abs(dx)*w/2+Math.abs(dy)*h/2;
  const g=ctx.createLinearGradient(w/2-dx*extent,h/2-dy*extent,w/2+dx*extent,h/2+dy*extent);
  g.addColorStop(0,rgba(c,a));g.addColorStop(1,rgba(c,a*.25));ctx.fillStyle=g;ctx.fillRect(0,0,w,h);break;}
 case "area":{
  const rx=Math.max(1,p.width*scale/2+r),ry=Math.max(1,p.height*scale/2+r);
  ctx.translate(x,y);ctx.rotate(dir-Math.PI/2);ctx.scale(rx,ry);radial(ctx,0,0,1,c,a,p.falloff);break;}
 case "mirrorBall":{
  const n=Math.min(p.dotCount,Math.max(0,budget)),spin=t*p.spinSpeed*radians,base=dir+spin;
  for(let i=0;i<n;i++){
   const q=(i+.5)/p.dotCount,theta=i*2.399963229728653+base,dist=r*Math.sqrt(q);
   const dot=Math.max(.7,p.dotSize*scale),shade=a*Math.pow(1-q,Math.max(.1,p.falloff)*.5);
   const col=p.colorMode==="single"?c:hsv((i*137.508+(p.colorMode==="rainbow"?t*p.colorSpeed*60:0))%360).map((v,j)=>Math.round(v*c[j]/255));
   radial(ctx,x+Math.cos(theta)*dist,y+Math.sin(theta)*dist,dot,col,shade,1);
  }return n;}
 }
 return 0;
 }finally{ctx.restore();}
}
function draw(ctx,lights,w,h,projectWidth){
 ctx.clearRect(0,0,w,h);ctx.save();try{
  ctx.globalCompositeOperation="screen";let budget=1024;
  for(const row of lights.slice(0,16)){const item=row.item;if(!item.props.enabled||!item.props.intensity)continue;budget-=drawOne(ctx,item,row.time,w,h,w/projectWidth,budget);}
 }finally{ctx.restore();}
}
return Object.freeze({draw,drawOne,strength,axis});
})();
if(typeof module!=="undefined"&&module.exports)module.exports=TokieLightRender;
