/* Deterministic horizontal weather fields. World distances use metres here. */
"use strict";
(function(root){
 const clamp=(v,a,b)=>Math.max(a,Math.min(b,v)),mix=(a,b,t)=>a+(b-a)*t;
 const smooth=t=>t*t*(3-2*t);
 function hash(x,z,seed){
  let h=Math.imul(x,0x45d9f3b)^Math.imul(z,0x27d4eb2d)^Math.imul(seed|0,0x165667b1);
  h=Math.imul(h^(h>>>16),0x7feb352d);h=Math.imul(h^(h>>>15),0x846ca68b);
  return ((h^(h>>>16))>>>0)/4294967295;
 }
 function noise(x,z,seed){
  const i=Math.floor(x),j=Math.floor(z),u=smooth(x-i),v=smooth(z-j);
  return mix(mix(hash(i,j,seed),hash(i+1,j,seed),u),mix(hash(i,j+1,seed),hash(i+1,j+1,seed),u),v);
 }
 function fbm(x,z,seed){
  let sum=0,amp=.5,norm=0;
  for(let i=0;i<4;i++){sum+=amp*noise(x,z,seed+i*1013);norm+=amp;const a=1.6*x-1.2*z+7.3;z=1.2*x+1.6*z+7.3;x=a;amp*=.5;}
  return sum/norm;
 }
 // x,z are normalized coordinates in the field's horizontal plane.
 function pressure(x,z,p){
  const seed=p.seed|0;
  const broad=fbm(x*1.8+13,z*1.8-7,seed);
  const wave=Math.sin(x*4.1+z*2.3+seed*.013)*.12;
  return p.pressure+p.pressureVariation*((broad-.5)*2+wave);
 }
 function wind(x,z,p){
  const e=.002,dx=(pressure(x+e,z,p)-pressure(x-e,z,p))/(2*e*Math.max(1,p.width));
  const dz=(pressure(x,z+e,p)-pressure(x,z-e,p))/(2*e*Math.max(1,p.depth));
  // Approximate horizontal flow around isobars, with a small component toward low pressure.
  const magnitude=Math.hypot(dx,dz),ref=Math.max(.000001,12/Math.max(1,Math.sqrt(p.width*p.depth)));
  const k=p.windSpeed/(ref*1.8),turn=p.hemisphere==="south"?-1:1;
  const a=p.windDirection*Math.PI/180;
  const vx=(turn*dz-.25*dx)*k+Math.cos(a)*p.windSpeed;
  const vz=(-turn*dx-.25*dz)*k+Math.sin(a)*p.windSpeed;
  return {x:vx,z:vz,speed:Math.hypot(vx,vz),gradient:magnitude};
 }
 function vapor(x,z,time,p){
  // Backtrace in the stationary wind field using midpoint integration.
  // The fixed upper bound keeps random frame access affordable.
  const duration=time*p.timeScale,steps=Math.min(12,Math.max(1,Math.ceil(Math.abs(duration)/120))),dt=duration/steps;
  for(let i=0;i<steps;i++){
   const a=wind(x,z,p),mx=x-a.x*dt/(2*p.width),mz=z-a.z*dt/(2*p.depth),b=wind(mx,mz,p);
   x-=b.x*dt/p.width;z-=b.z*dt/p.depth;
  }
  return clamp(p.vapor+ p.vaporVariation*(fbm(x*2.1+41,z*2.1-19,(p.seed|0)+7001)*2-1),0,30);
 }
 function sample(x,z,time,p){return {pressure:pressure(x,z,p),wind:wind(x,z,p),vapor:vapor(x,z,time,p)};}
 function settings(props){return {seed:props.skyWeatherSeed,pressure:props.skyWeatherPressure,pressureVariation:props.skyWeatherPressureVariation,
  vapor:props.skyWeatherVapor,vaporVariation:props.skyWeatherVaporVariation,windSpeed:props.skyWeatherWindSpeed,
  windDirection:props.skyWeatherWindDirection,hemisphere:props.skyWeatherHemisphere,timeScale:props.skyWeatherTimeScale,
  width:props.skyWeatherWidth/100,depth:props.skyWeatherDepth/100};}
 // Build a reusable grid. The wind is stationary, so midpoint advection can
 // interpolate it instead of evaluating four pressure derivatives per step.
 function grid(p,time,nx=49,nz=33){
  const count=nx*nz,press=new Float64Array(count),vx=new Float64Array(count),vz=new Float64Array(count),water=new Float64Array(count);
  for(let j=0;j<nz;j++)for(let i=0;i<nx;i++){
   const k=i+nx*j,x=i/(nx-1)-.5,z=j/(nz-1)-.5,w=wind(x,z,p);
   press[k]=pressure(x,z,p);vx[k]=w.x;vz[k]=w.z;
  }
  function interp(a,x,z){
   const u=clamp((x+.5)*(nx-1),0,nx-1),v=clamp((z+.5)*(nz-1),0,nz-1);
   const i=Math.min(nx-2,Math.floor(u)),j=Math.min(nz-2,Math.floor(v)),k=i+nx*j;
   return mix(mix(a[k],a[k+1],u-i),mix(a[k+nx],a[k+nx+1],u-i),v-j);
  }
  const flow=(x,z)=>Math.abs(x)>.5||Math.abs(z)>.5?wind(x,z,p):{x:interp(vx,x,z),z:interp(vz,x,z)};
  const duration=time*p.timeScale,steps=Math.min(12,Math.max(1,Math.ceil(Math.abs(duration)/120))),dt=duration/steps;
  for(let j=0;j<nz;j++)for(let i=0;i<nx;i++){
   let x=i/(nx-1)-.5,z=j/(nz-1)-.5;
   for(let s=0;s<steps&&dt!==0;s++){
    const a=flow(x,z),b=flow(x-a.x*dt/(2*p.width),z-a.z*dt/(2*p.depth));
    x-=b.x*dt/p.width;z-=b.z*dt/p.depth;
   }
   water[i+nx*j]=clamp(p.vapor+p.vaporVariation*(fbm(x*2.1+41,z*2.1-19,(p.seed|0)+7001)*2-1),0,30);
  }
  return {nx,nz,press,vx,vz,water,interp};
 }
 function sampleWorld(x,z,time,props){
  const p=settings(props),u=(x-props.skyWeatherX/100)/p.width,v=(z-props.skyWeatherZ/100)/p.depth;
  return sample(u,v,time,p);
 }
 function advectWorld(x,z,time,props){
  const p=settings(props),cx=props.skyWeatherX/100,cz=props.skyWeatherZ/100;
  let u=(x-cx)/p.width,v=(z-cz)/p.depth;
  const duration=time*p.timeScale,steps=Math.min(12,Math.max(1,Math.ceil(Math.abs(duration)/120))),dt=duration/steps;
  for(let i=0;i<steps&&dt!==0;i++){
   const a=wind(u,v,p),b=wind(u+a.x*dt/(2*p.width),v+a.z*dt/(2*p.depth),p);
   u+=b.x*dt/p.width;v+=b.z*dt/p.depth;
  }
  return {x:cx+u*p.width,z:cz+v*p.depth};
 }
 function cloudPosition(rows,row,p,time){
  if(!p.skyCloudUseWeatherWind)return p;
  let nearest=null;
  for(const r of rows){
   if(r.layer<=row.layer||r.item.lightType!=="ambient"||r.item.props.ambientMode!=="weather"||!r.item.props.enabled)continue;
   if(!nearest||r.layer<nearest.layer||r.layer===nearest.layer&&r.id>nearest.id)nearest=r;
  }
  if(!nearest)return p;
  const pos=advectWorld(p.skyCloudX/100,p.skyCloudZ/100,time,nearest.item.props);
  return {...p,skyCloudX:pos.x*100,skyCloudZ:pos.z*100,skyCloudWind:0};
 }
 const api={noise,fbm,pressure,wind,vapor,sample,settings,grid,sampleWorld,advectWorld,cloudPosition};
 if(typeof module==="object"&&module.exports)module.exports=api;else root.TokieWeatherField=api;
})(globalThis);
