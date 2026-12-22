/* Shared, deterministic height field for procedural items and caption ground. */
(function(root,factory){const api=factory();if(typeof module==="object"&&module.exports)module.exports=api;else root.TokieTerrain=api;})(globalThis,()=>{
 "use strict";
 const clamp=x=>Math.max(0,Math.min(1,x)), smooth=(a,b,x)=>{const t=clamp((x-a)/(b-a));return t*t*(3-2*t);};
 function hash(x,y,seed){let h=Math.imul(x|0,374761393)^Math.imul(y|0,668265263)^(seed|0);h=Math.imul(h^(h>>>13),1274126177);return ((h^(h>>>16))>>>0)/4294967296;}
 function noise(x,y,s){const i=Math.floor(x),j=Math.floor(y);let u=x-i,v=y-j;u=u*u*(3-2*u);v=v*v*(3-2*v);const a=hash(i,j,s)*(1-u)+hash(i+1,j,s)*u,b=hash(i,j+1,s)*(1-u)+hash(i+1,j+1,s)*u;return a*(1-v)+b*v;}
 function fb(x,y,s){let a=.5,v=0;for(let i=0;i<5;i++){v+=a*noise(x,y,s);[x,y]=[1.6*x-1.2*y+7.3,1.2*x+1.6*y+7.3];a*=.5;}return v;}
 function sample(x,y,t,p={}){
  const s=p.seed??1,sea=(p.terrainSea??50)/100,mount=(p.terrainMount??60)/100,detail=(p.terrainDetail??50)/100;
  const level=.27+sea*.43,qx=x*1.25+fb(x*1.4,y*1.4,s)*1.6,qy=y*1.25+fb(x*1.4+25,y*1.4+25,s)*1.6;
  const continent=fb(qx,qy,s),ridge=1-Math.abs(2*fb(x*4+18,y*4+18,s)-1),belt=smooth(.45,.78,fb(x*1.8+39,y*1.8+39,s));
  const h=continent+Math.max(continent-level,0)*ridge*ridge*belt*mount*1.8+detail*.035*fb(x*36,y*36,s)-level;
  const bed=h>0?h*(.24+mount*1.45):h*.35;
  const wave=.004*Math.sin(x*39+y*17+t*2)+.003*Math.sin(y*61-x*22-t*1.5)+.0015*Math.sin(x*91+y*77+t*3);
  const water=bed<wave;
  let color=water?[.035,.32+wave*5,.39+wave*5]:bed>.20?[.82,.86,.85]:bed>.10?[.37,.37,.32]:bed>.025?[.19,.34,.12]:[.42,.43,.22];
  const shade=.85+.22*noise(x*45,y*45,s);
  return {height:Math.max(bed,wave),bed,water,color:color.map(c=>clamp(c*shade))};
 }
 function mesh(p={},time=0,n=48){
  n=Math.max(8,Math.min(96,Math.round(n)));const positions=[],colors=[],uv=[],indices=[];
  for(let j=0;j<=n;j++)for(let i=0;i<=n;i++){
   const u=i/n,v=j/n,x=(u-.5)*4,y=(v-.5)*4,a=sample(x,y,time,p);
   positions.push(u-.5,v-.5,a.height*.30);colors.push(...a.color);uv.push(u,v);
  }
  for(let j=0;j<n;j++)for(let i=0;i<n;i++){const a=j*(n+1)+i;indices.push(a,a+1,a+n+1,a+1,a+n+2,a+n+1);}
  return {positions,colors,uv,indices};
 }
 function plants(p={},accept=()=>true){
  const seed=p.seed??1,count=Math.round((p.terrainPlants??0)*2),out=[];
  for(let i=0;i<count*8&&out.length<count;i++){
   const u=hash(i,13,seed),v=hash(i,37,seed),a=sample((u-.5)*4,(v-.5)*4,0,p);
   if(a.water||a.bed>.16||!accept(u,v))continue;
   out.push({u,v,z:a.height*.30,size:.012+hash(i,71,seed)*.025});
  }return out;
 }
 function draw(ctx,p,time,w,h,pw=w,ph=h){
  const scale=Math.min(w/pw,h/ph),rw=Math.min(w,p.width*scale),rh=Math.min(h,p.height*scale);
  const data=mesh(p,time*p.speed,40),yaw=p.yaw*Math.PI/180,pitch=p.pitch*Math.PI/180;
  const project=(x,y,z)=>{const a=x*Math.cos(yaw)-y*Math.sin(yaw),b=x*Math.sin(yaw)+y*Math.cos(yaw);return [w/2+a*rw*.78,h/2-(b*Math.sin(pitch)+z*Math.cos(pitch))*rh*.78,b*Math.cos(pitch)-z*Math.sin(pitch)];};
  const points=[];for(let i=0;i<data.positions.length;i+=3)points.push(project(...data.positions.slice(i,i+3)));
  const faces=[];
  for(let i=0;i<data.indices.length;i+=3){const ids=data.indices.slice(i,i+3),q=ids.map(k=>points[k]),col=[0,1,2].map(c=>ids.reduce((s,k)=>s+data.colors[k*3+c],0)/3);
   const a=q[1][0]-q[0][0],b=q[1][1]-q[0][1],c=q[2][0]-q[0][0],d=q[2][1]-q[0][1],light=Math.max(.55,Math.min(1.2,.9+(a*d-b*c)/(rw*rh)*500));
   faces.push({q,z:q.reduce((s,v)=>s+v[2],0)/3,color:col.map(v=>Math.round(clamp(v*light)*255))});
  }
  for(const plant of plants(p)){
   const x=plant.u-.5,y=plant.v-.5,z=plant.z,r=plant.size*.4,tip=project(x,y,z+plant.size);
   for(let j=0;j<6;j++){const a=j*Math.PI/3,b=(j+1)*Math.PI/3,q=[project(x+Math.cos(a)*r,y+Math.sin(a)*r,z),project(x+Math.cos(b)*r,y+Math.sin(b)*r,z),tip];
    faces.push({q,z:q.reduce((s,v)=>s+v[2],0)/3,color:[48,105+j*5,44]});}
  }
  faces.sort((a,b)=>b.z-a.z);ctx.clearRect(0,0,w,h);ctx.save();ctx.beginPath();ctx.rect((w-rw)/2,(h-rh)/2,rw,rh);ctx.clip();
  for(const f of faces){ctx.fillStyle="rgb("+f.color.join(",")+")";ctx.strokeStyle=ctx.fillStyle;ctx.lineWidth=.6;ctx.beginPath();ctx.moveTo(...f.q[0].slice(0,2));for(const q of f.q.slice(1))ctx.lineTo(q[0],q[1]);ctx.closePath();ctx.fill();ctx.stroke();}ctx.restore();
 }
 return Object.freeze({sample,mesh,plants,draw,fb});
});
