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
  const moved={...p,skyCloudX:pos.x*100,skyCloudZ:pos.z*100,skyCloudWind:0};
  if(p.skyCloudLifetime>0){
   const props=nearest.item.props,s=settings(props);
   const flow=wind((pos.x-props.skyWeatherX/100)/s.width,(pos.z-props.skyWeatherZ/100)/s.depth,s);
   moved._cloudFlow=[flow.x,flow.z];
  }
  return moved;
 }
 // Saturation mixing ratio over liquid water (g/kg of dry air).
 function saturation(temperature,pressureHPa){
  const t=clamp(temperature,-80,60),e=Math.min(pressureHPa*.99,6.112*Math.exp(17.67*t/(t+243.5)));
  return 621.97*e/Math.max(.01,pressureHPa-e);
 }
 function parcel(q,temperature,pressureHPa,lift){
  temperature=clamp(temperature,-60,60);
  const height=clamp(lift,0,10000),pressureAt=h=>pressureHPa*Math.exp(-h/8434);
  const dryTemp=h=>temperature-.0098*h;
  const deficit=h=>q-saturation(dryTemp(h),pressureAt(h));
  if(height<=0||deficit(height)<=0)return null;
  let lo=0,hi=height;
  if(deficit(0)>0)hi=0;
  else for(let i=0;i<20;i++){const mid=(lo+hi)/2;if(deficit(mid)>0)hi=mid;else lo=mid;}
  const base=hi,topTemperature=dryTemp(base)-.006*(height-base);
  const liquid=Math.max(0,q-saturation(topTemperature,pressureAt(height)));
  return {base,depth:height-base,liquid,topTemperature};
 }
 function condensedCloud(row,p,time){
  const {props,temperature}=row.weatherCondensation;
  const pos=advectWorld(p.skyCloudX/100,p.skyCloudZ/100,time,props);
  const s=settings(props),u=(pos.x-props.skyWeatherX/100)/s.width,v=(pos.z-props.skyWeatherZ/100)/s.depth;
  const q=vapor(u,v,time,s),pressureHPa=pressure(u,v,s);
  const variation=fbm(u*3+71,v*3-28,s.seed+9109)*2-1;
  const updraft=props.skyWeatherUpdraft*clamp(1+variation*props.skyWeatherUpdraftVariation/100*1.8,.1,2.8);
  const elapsed=props.skyWeatherCloudAge+Math.max(0,time)*s.timeScale;
  const duration=props.skyWeatherLiftDuration;
  let age=Math.min(duration,elapsed),dissipation=1;
  if(props.skyWeatherCloudCycles&&duration>0){
   // Give each rising parcel a deterministic phase within the weather field.
   const phase=noise(p.skyCloudX/100000,p.skyCloudZ/100000,s.seed+3181);
   const cycle=elapsed/duration+phase;
   const generation=Math.floor(cycle);
   const progress=cycle-generation;
   const active=clamp(progress/.85,0,1);
   age=duration*Math.min(1,active/.58);
   const fade=clamp((active-.58)/.42,0,1);
   dissipation=1-smooth(fade);
   if(dissipation<.001)return {...p,skyCloudDensity:0};
   const formation=clamp(active/.12,0,1);
   dissipation*=smooth(formation);
  }
  const c=parcel(q,temperature,pressureHPa,updraft*age);
  if(!c||c.depth<1||c.liquid<.001)return {...p,skyCloudDensity:0};
  return {...p,skyCloudX:pos.x*100,skyCloudZ:pos.z*100,skyCloudWind:0,
   skyCloudBase:props.skyWeatherGround*100+c.base*100,skyCloudThickness:c.depth*100,
   skyCloudDensity:clamp(65*Math.sqrt(c.liquid/2)*dissipation,0,100),_condensation:true};
 }
 const api={noise,fbm,pressure,wind,vapor,sample,settings,grid,sampleWorld,advectWorld,cloudPosition,saturation,parcel,condensedCloud};
 if(typeof module==="object"&&module.exports)module.exports=api;else root.TokieWeatherField=api;
})(globalThis);
