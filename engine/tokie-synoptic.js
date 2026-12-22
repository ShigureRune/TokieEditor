/* Deterministic, illustrative synoptic systems in normalized map coordinates. */
(function(root,factory){const api=factory();if(typeof module==="object"&&module.exports)module.exports=api;else root.TokieSynoptic=api;})(globalThis,()=>{
 "use strict";
 const clamp=(x,a,b)=>Math.max(a,Math.min(b,x)),smooth=(a,b,x)=>{const t=clamp((x-a)/(b-a),0,1);return t*t*(3-2*t);};
 function random(seed,n){let h=Math.imul(seed|0,0x45d9f3b)^Math.imul(n|0,0x27d4eb2d);h=Math.imul(h^(h>>>16),0x7feb352d);return ((h^(h>>>15))>>>0)/4294967296;}
 const systemCache=new WeakMap();
 function systems(p){
  if(systemCache.has(p))return systemCache.get(p);
  const seed=p.seed|0,days=(p.synopticTime||0)/86400,turn=p.hemisphere==="south"?-1:1;
  const centers=[[-.32,-.25,1],[.19,-.30,-1],[-.13,.16,-1],[.34,.20,1]];
  const angle=(random(seed,101)-.5)*1.1,ca=Math.cos(angle),sa=Math.sin(angle);
  const out=centers.map(([x,z,sign],i)=>{
   const phase=random(seed,i+1)*Math.PI*2+days*.8;
   return {type:sign>0?"high":"low",x:x*ca-z*sa+(random(seed,i+11)-.5)*.10+.035*Math.sin(phase),
    z:turn*(x*sa+z*ca+(random(seed,i+21)-.5)*.07+.025*Math.cos(phase)),
    radius:.15+random(seed,i+31)*.06,amplitude:sign*(.85+random(seed,i+41)*.45),turn,
    angle:random(seed,110+i)*Math.PI,aspect:.68+random(seed,120+i)*.44};
  });
  const count=clamp(Math.round(p.storms||0),0,4);
  for(let i=0;i<count;i++){
   const phase=random(seed,60+i)*6.2831853+days*.9;
   out.push({type:"cyclone",x:-.37+(i+.5)*.73/count+.035*Math.sin(phase),
    z:turn*(.38+.018*Math.cos(phase)),radius:.048+random(seed,80+i)*.025,amplitude:-1.8,turn});
  }
  systemCache.set(p,out);return out;
 }
 function pressure(x,z,p){
  let v=0;
  for(const s of systems(p)){
   const dx=(x-s.x)/s.radius,dz=(z-s.z)/s.radius;
   const a=s.angle||0,c=Math.cos(a),t=Math.sin(a),u=dx*c+dz*t,w=(-dx*t+dz*c)/(s.aspect||1);
   v+=s.amplitude*Math.exp(-(u*u+w*w)*.8);
  }
  return p.pressure+v*p.pressureVariation;
 }
 function extrema(p){
  return systems(p).map(s=>{
   let x=s.x,z=s.z,step=s.radius*.3,sign=s.type==="high"?1:-1;
   for(let i=0;i<7;i++){
    let best=sign*pressure(x,z,p),bx=x,bz=z;
    for(let j=-1;j<=1;j++)for(let k=-1;k<=1;k++){
     const xx=x+j*step,zz=z+k*step,v=sign*pressure(xx,zz,p);
     if(v>best){best=v;bx=xx;bz=zz;}
    }
    x=bx;z=bz;step*=.5;
   }
   return {type:s.type,x,z,pressure:pressure(x,z,p)};
  });
 }
 function bezier(a,b,c,d,t){const u=1-t;return [0,1].map(i=>u*u*u*a[i]+3*u*u*t*b[i]+3*u*t*t*c[i]+t*t*t*d[i]);}
 function fronts(p){
  if(p.fronts===false)return [];
  const paths=[];
  for(const s of systems(p).filter(s=>s.type==="low")){
   const a=[s.x,s.z],q=s.turn;
   for(const [type,b,c,d] of [
    ["cold",[s.x-.045,s.z+q*.07],[s.x-.11,s.z+q*.17],[s.x-.20,s.z+q*.25]],
    ["warm",[s.x+.06,s.z-q*.015],[s.x+.15,s.z+q*.015],[s.x+.23,s.z+q*.08]]
   ]){
    const points=Array.from({length:33},(_,i)=>bezier(a,b,c,d,i/32));
    paths.push({type,points,turn:q});
   }
  }
  return paths;
 }
 // Temperature is a smooth transition across the very same boundaries drawn on the chart.
 function temperature(x,z,p,paths=fronts(p)){
  let temp=22-24*(p.hemisphere==="south"?-z:z);
  for(const f of paths){
   let best=Infinity,signed=0,along=0;
   for(let i=1;i<f.points.length;i++){
    const a=f.points[i-1],b=f.points[i],dx=b[0]-a[0],dz=b[1]-a[1],u=clamp(((x-a[0])*dx+(z-a[1])*dz)/(dx*dx+dz*dz),0,1);
    const rx=x-a[0]-u*dx,rz=z-a[1]-u*dz,d=rx*rx+rz*rz;
    if(d<best){best=d;signed=(dx*rz-dz*rx)/Math.hypot(dx,dz);along=(i-1+u)/(f.points.length-1);}
   }
   const fade=(1-smooth(.65,1,along))*(1-smooth(.04,.15,Math.sqrt(best)));
   temp+=(f.type==="cold"?-1:1)*f.turn*5*Math.tanh(signed/.018)*fade;
  }
  return temp;
 }
 return Object.freeze({systems,pressure,extrema,fronts,temperature});
});
