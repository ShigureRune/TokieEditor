/* Deterministic, illustrative synoptic systems in normalized map coordinates. */
(function(root,factory){const api=factory();if(typeof module==="object"&&module.exports)module.exports=api;else root.TokieSynoptic=api;})(globalThis,()=>{
 "use strict";
 const clamp=(x,a,b)=>Math.max(a,Math.min(b,x)),smooth=(a,b,x)=>{const t=clamp((x-a)/(b-a),0,1);return t*t*(3-2*t);};
 function random(seed,n){let h=Math.imul(seed|0,0x45d9f3b)^Math.imul(n|0,0x27d4eb2d);h=Math.imul(h^(h>>>16),0x7feb352d);return ((h^(h>>>15))>>>0)/4294967296;}
 const systemCache=new WeakMap();
 const climate=typeof module==="object"&&module.exports?require("./tokie-weather-climate.js"):globalThis.TokieWeatherClimate;
 function geographicSystems(p){
  const cell=900000,travel=(p.synopticTime||0)*5,ox=p.centerX-travel,oz=p.centerZ,seed=p.seed|0,out=[];
  const x0=Math.floor((ox-p.width/2-1600000)/cell),x1=Math.floor((ox+p.width/2+1600000)/cell);
  const z0=Math.floor((oz-p.depth/2-1600000)/cell),z1=Math.floor((oz+p.depth/2+1600000)/cell);
  for(let j=z0;j<=z1;j++)for(let i=x0;i<=x1;i++){
   const h=n=>climate.hash(i+n*31,j-n*17,seed+n*137);
   const wx=(i+.15+.7*h(1))*cell+travel,wz=(j+.15+.7*h(2))*cell,c=climate.conditions(wx,wz,p);
   const tropical=c.land<.3&&Math.abs(c.latitude)>5&&Math.abs(c.latitude)<30&&c.oceanTemp>=26.5&&h(3)<p.storms/4;
   const type=tropical?"cyclone":h(4)<.45?"high":"low",radiusM=tropical?90000+h(5)*100000:180000+h(5)*190000;
   out.push({type,x:(wx-p.centerX)/p.width,z:(wz-p.centerZ)/p.depth,radiusM,
    amplitude:type==="high"?.65+h(6)*.55:type==="cyclone"?-1.6:-.7-h(6)*.55,
    angle:h(7)*Math.PI,aspect:tropical?1:.68+h(8)*.44,turn:c.latitude<0?-1:1});
  }
  return out;
 }
 function systems(p){
  if(systemCache.has(p))return systemCache.get(p);
  if(p.climate){const out=geographicSystems(p);systemCache.set(p,out);return out;}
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
   const dx=s.radiusM?(x-s.x)*p.width/s.radiusM:(x-s.x)/s.radius,dz=s.radiusM?(z-s.z)*p.depth/s.radiusM:(z-s.z)/s.radius;
   const a=s.angle||0,c=Math.cos(a),t=Math.sin(a),u=dx*c+dz*t,w=(-dx*t+dz*c)/(s.aspect||1);
   v+=s.amplitude*Math.exp(-(u*u+w*w)*.8);
  }
  if(p.climate)v+=climate.anomaly(p.centerX+x*p.width,p.centerZ+z*p.depth,p);
  return p.pressure+v*p.pressureVariation;
 }
 function extrema(p){
  return visibleSystems(p,250000).map(s=>{
   let x=s.x,z=s.z,step=s.radiusM?s.radiusM*.3/p.width:s.radius*.3,stepZ=s.radiusM?s.radiusM*.3/p.depth:step,sign=s.type==="high"?1:-1;
   for(let i=0;i<7;i++){
    let best=sign*pressure(x,z,p),bx=x,bz=z;
    for(let j=-1;j<=1;j++)for(let k=-1;k<=1;k++){
     const xx=x+j*step,zz=z+k*stepZ,v=sign*pressure(xx,zz,p);
     if(v>best){best=v;bx=xx;bz=zz;}
    }
    x=bx;z=bz;step*=.5;stepZ*=.5;
   }
   return {type:s.type,x,z,pressure:pressure(x,z,p)};
  });
 }
 function visibleSystems(p,margin){
  return systems(p).filter(s=>!p.climate||Math.abs(s.x)<=.5+margin/p.width&&Math.abs(s.z)<=.5+margin/p.depth);
 }
 function bezier(a,b,c,d,t){const u=1-t;return [0,1].map(i=>u*u*u*a[i]+3*u*u*t*b[i]+3*u*t*t*c[i]+t*t*t*d[i]);}
 function fronts(p){
  if(p.fronts===false)return [];
  const paths=[];
  for(const s of visibleSystems(p,350000).filter(s=>s.type==="low")){
   const a=[s.x,s.z],q=s.turn;
   const sx=p.climate?800000/p.width:1,sz=p.climate?800000/p.depth:1;
   for(const [type,b,c,d] of [
    ["cold",[s.x-.045*sx,s.z+q*.07*sz],[s.x-.11*sx,s.z+q*.17*sz],[s.x-.20*sx,s.z+q*.25*sz]],
    ["warm",[s.x+.06*sx,s.z-q*.015*sz],[s.x+.15*sx,s.z+q*.015*sz],[s.x+.23*sx,s.z+q*.08*sz]]
   ]){
    const points=Array.from({length:33},(_,i)=>bezier(a,b,c,d,i/32));
    paths.push({type,points,turn:q});
   }
  }
  return paths;
 }
 // Temperature is a smooth transition across the very same boundaries drawn on the chart.
 function temperature(x,z,p,paths=fronts(p)){
  let temp=p.climate?climate.conditions(p.centerX+x*p.width,p.centerZ+z*p.depth,p).temperature
   :22-24*(p.hemisphere==="south"?-z:z);
  for(const f of paths){
   let best=Infinity,signed=0,along=0;
   for(let i=1;i<f.points.length;i++){
    const a=f.points[i-1],b=f.points[i],sx=p.climate?p.width:1,sz=p.climate?p.depth:1;
    const dx=(b[0]-a[0])*sx,dz=(b[1]-a[1])*sz,px=(x-a[0])*sx,pz=(z-a[1])*sz;
    const u=clamp((px*dx+pz*dz)/(dx*dx+dz*dz),0,1),rx=px-u*dx,rz=pz-u*dz,d=rx*rx+rz*rz;
    if(d<best){best=d;signed=(dx*rz-dz*rx)/Math.hypot(dx,dz);along=(i-1+u)/(f.points.length-1);}
   }
   const fade=(1-smooth(.65,1,along))*(1-smooth(p.climate?32000:.04,p.climate?120000:.15,Math.sqrt(best)));
   temp+=(f.type==="cold"?-1:1)*f.turn*5*Math.tanh(signed/(p.climate?14000:.018))*fade;
  }
  return temp;
 }
 return Object.freeze({systems,pressure,extrema,fronts,temperature});
});
