/* Deterministic horizontal weather fields. World distances use metres here. */
"use strict";
(function(root){
 const synoptic=typeof module==="object"&&module.exports?require("./tokie-synoptic.js"):root.TokieSynoptic;
 const climate=typeof module==="object"&&module.exports?require("./tokie-weather-climate.js"):root.TokieWeatherClimate;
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
  if(p.synoptic)return synoptic.pressure(x,z,p);
  const seed=p.seed|0;
  const broad=fbm(x*1.8+13,z*1.8-7,seed);
  const wave=Math.sin(x*4.1+z*2.3+seed*.013)*.12;
  return p.pressure+p.pressureVariation*((broad-.5)*2+wave);
 }
 // Idealized near-surface circulation. +X is east and +Z is south.
 function windBelts(latitude,day,speed){
  const smoothRange=(a,b,v)=>smooth(clamp((v-a)/(b-a),0,1));
  const lat=clamp(latitude,-89.9,89.9),abs=Math.abs(lat);
  const midStart=smoothRange(25,35,abs),polar=smoothRange(55,65,abs);
  const mid=midStart*(1-polar),tropical=1-mid-polar;
  const itcz=5.5*Math.cos(2*Math.PI*(day-172)/365.2422);
  const x=speed*(-.8*tropical+mid-.65*polar);
  const z=speed*(.22*tropical*Math.tanh((lat-itcz)/5)
   -.18*mid*Math.tanh(lat/8)+.18*polar*Math.tanh(lat/8));
  return {x,z,tropical,mid,polar,itcz};
 }
 // Geographic wind uses fixed metre-based differences, independent of the
 // displayed map extent. Positive y is upward in the weather coordinate system.
 function geographicWind(x,z,p){
  const wx=p.centerX+x*p.width,wz=p.centerZ+z*p.depth,h=10000;
  const xp=h/p.width,zp=h/p.depth;
  let dx=0,dz=0,lap=0;
  const beltWeight=p.windBelts?clamp(p.windBeltStrength/100,0,1)*Math.exp(-p.windAltitude/12000):0;
  if(p.windPressure||p.windVertical){
   const c=pressure(x,z,p),a=pressure(x+xp,z,p),b=pressure(x-xp,z,p),
    d=pressure(x,z+zp,p),e=pressure(x,z-zp,p);
   dx=(a-b)/(2*h);dz=(d-e)/(2*h);lap=(a+b+d+e-4*c)/(h*h);
   // The prescribed circulation already represents the broad latitude belts.
   // Remove their pressure contribution from the residual wind to avoid counting it twice.
   if(beltWeight&&p.climate.latitudePressure){
    const belt=zz=>p.pressureVariation*climate.latitudeBelt(climate.latitudeAt(zz,p.climate));
    const north=belt(wz-h),south=belt(wz+h),center=belt(wz),weight=beltWeight;
    dz-=weight*(south-north)/(2*h);lap-=weight*(north+south-2*center)/(h*h);
   }
  }
  // Taper rotation near the equator, where geostrophic balance breaks down.
  const turn=clamp((p.climate.latitude-wz/111195)/5,-1,1);
  const k=p.windSpeed/(12/300000*1.8),a=p.windDirection*Math.PI/180;
  const belt=windBelts(climate.latitudeAt(wz,p.climate),p.climate.day,p.windSpeed);
  let vx=(1-beltWeight)*Math.cos(a)*p.windSpeed+beltWeight*belt.x+(p.windPressure?(turn*dz-.25*dx)*k:0);
  let vz=(1-beltWeight)*Math.sin(a)*p.windSpeed+beltWeight*belt.z+(p.windPressure?(-turn*dx-.25*dz)*k:0);
  let gx=0,gz=0;
  if(p.windTerrain){
   const r=25000,g=(xx,zz)=>climate.ground(xx,zz,p.climate)[1];
   gx=(g(wx+r,wz)-g(wx-r,wz))/(2*r);
   gz=(g(wx,wz+r)-g(wx,wz-r))/(2*r);
  }
  const slope=Math.hypot(gx,gz),alt=p.windAltitude;
  if(p.windTerrain&&slope>1e-8){
   // Reduce the uphill component near the surface, preserving flow along contours.
   const uphill=Math.max(0,vx*gx+vz*gz);
   const block=p.windTerrainStrength/100*Math.min(.85,slope*20)*Math.exp(-alt/2000);
   vx-=block*uphill*gx/(slope*slope);vz-=block*uphill*gz/(slope*slope);
  }
  const orographic=(vx*gx+vz*gz)*Math.exp(-alt/5000);
  const convergence=p.windPressure?clamp(.25*k*lap*800*Math.exp(-alt/4000),-2,2):0;
  const y=p.windVertical?clamp(orographic+convergence,-10,10):0;
  return {x:vx,z:vz,y,speed:Math.hypot(vx,vz),gradient:Math.hypot(dx,dz),terrainSlope:slope};
 }
 function wind(x,z,p){
  if(p.climate)return geographicWind(x,z,p);
  const e=.002,dx=(pressure(x+e,z,p)-pressure(x-e,z,p))/(2*e*Math.max(1,p.width));
  const dz=(pressure(x,z+e,p)-pressure(x,z-e,p))/(2*e*Math.max(1,p.depth));
  // Approximate horizontal flow around isobars, with a small component toward low pressure.
  const magnitude=Math.hypot(dx,dz),ref=p.climate?12/300000:Math.max(.000001,12/Math.max(1,Math.sqrt(p.width*p.depth)));
  const k=p.windSpeed/(ref*1.8),turn=p.climate?(p.climate.latitude-(p.centerZ+z*p.depth)/111195<0?-1:1):p.hemisphere==="south"?-1:1;
  const a=p.windDirection*Math.PI/180;
  const vx=(turn*dz-.25*dx)*k+Math.cos(a)*p.windSpeed;
  const vz=(-turn*dx-.25*dz)*k+Math.sin(a)*p.windSpeed;
  return {x:vx,z:vz,speed:Math.hypot(vx,vz),gradient:magnitude};
 }
 function vaporWorld(x,z,seed,base,variation,scale){
  return clamp(base+variation*(fbm(x/scale*2.1+41,z/scale*2.1-19,(seed|0)+7001)*2-1),0,30);
 }
 function vaporAt(x,z,p){
  // Optional metre-based texture stays fixed in world space when the map is resized.
  if(p.vaporFlow)return vaporWorld(p.centerX+x*p.width,p.centerZ+z*p.depth,p.seed,p.vapor,p.vaporVariation,p.vaporScale);
  const u=x,v=z;
  return clamp(p.vapor+p.vaporVariation*(fbm(u*2.1+41,v*2.1-19,(p.seed|0)+7001)*2-1),0,30);
 }
 function vapor(x,z,time,p){
  // Backtrace in the stationary wind field using midpoint integration.
  // The fixed upper bound keeps random frame access affordable.
  const duration=time*p.timeScale,steps=Math.min(12,Math.max(1,Math.ceil(Math.abs(duration)/120))),dt=duration/steps;
  for(let i=0;i<steps;i++){
   const a=wind(x,z,p),mx=x-a.x*dt/(2*p.width),mz=z-a.z*dt/(2*p.depth),b=wind(mx,mz,p);
   x-=b.x*dt/p.width;z-=b.z*dt/p.depth;
  }
  return vaporAt(x,z,p);
 }
 function sample(x,z,time,p){return {pressure:pressure(x,z,p),wind:wind(x,z,p),vapor:vapor(x,z,time,p)};}
 function settings(props,time=0){
  const physical=!!props.skyWeatherPhysical;
  const context=physical?(props._weatherClimate||climate.context(props,(props.skyTimeStart??720)*60+time*(props.skyTimeRate??1))):null;
  return {seed:props.skyWeatherSeed,pressure:props.skyWeatherPressure,pressureVariation:props.skyWeatherPressureVariation,
  vapor:props.skyWeatherVapor,vaporVariation:props.skyWeatherVaporVariation,windSpeed:props.skyWeatherWindSpeed,
  vaporFlow:props.skyWeatherVaporFlow===true,vaporScale:props.skyWeatherVaporScale??200000,
  windDirection:props.skyWeatherWindDirection,hemisphere:props.skyWeatherHemisphere,timeScale:props.skyWeatherTimeScale,
  windPressure:props.skyWeatherWindPressure!==false,windTerrain:props.skyWeatherWindTerrain!==false,
  windBelts:props.skyWeatherWindBelts===true,windBeltStrength:props.skyWeatherWindBeltStrength??100,
  windVertical:props.skyWeatherWindVertical!==false,windTerrainStrength:props.skyWeatherWindTerrainStrength??65,
  windAltitude:props.skyWeatherWindAltitude??0,
  width:props.skyWeatherWidth/100,depth:props.skyWeatherDepth/100,
  centerX:(props.skyWeatherX??0)/100,centerZ:(props.skyWeatherZ??0)/100,climate:context,
  synoptic:physical||!!props.skyWeatherSynoptic||props.skyWeatherView==="chart",storms:props.skyWeatherStorms??1,
  fronts:props.skyWeatherFronts!==false,synopticTime:time*(props.skyWeatherTimeScale??1)};}
 // Build a reusable grid. The wind is stationary, so midpoint advection can
 // interpolate it instead of evaluating four pressure derivatives per step.
 function grid(p,time,nx=49,nz=33){
  const count=nx*nz,press=new Float64Array(count),vx=new Float64Array(count),vz=new Float64Array(count),vy=new Float64Array(count),water=new Float64Array(count);
  for(let j=0;j<nz;j++)for(let i=0;i<nx;i++){
   const k=i+nx*j,x=i/(nx-1)-.5,z=j/(nz-1)-.5,w=wind(x,z,p);
   press[k]=pressure(x,z,p);vx[k]=w.x;vz[k]=w.z;vy[k]=w.y||0;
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
   water[i+nx*j]=vaporAt(x,z,p);
  }
  return {nx,nz,press,vx,vz,vy,water,interp};
 }
 // Trace short display paths through the wind grid. This is kinematic advection,
 // with no evaporation, condensation or fluid solver.
 function vaporPaths(g,p){
  const dt=Math.min(p.width,p.depth)/(24*Math.max(1,p.windSpeed));
  const paths=[];
  for(let j=0;j<5;j++)for(let i=0;i<8;i++){
   let x=(i+.2+.6*hash(i,j,p.seed))/8-.5,z=(j+.2+.6*hash(i+71,j-19,p.seed))/5-.5;
   const points=[];
   for(let n=0;n<13;n++){
    if(Math.abs(x)>.5||Math.abs(z)>.5)break;
    points.push({x,z,water:g.interp(g.water,x,z)});
    const vx=g.interp(g.vx,x,z),vz=g.interp(g.vz,x,z);
    const mx=x-vx*dt/(2*p.width),mz=z-vz*dt/(2*p.depth);
    x-=g.interp(g.vx,mx,mz)*dt/p.width;z-=g.interp(g.vz,mx,mz)*dt/p.depth;
   }
   if(points.length>1&&Math.hypot(points[0].x-x,points[0].z-z)>1e-8)
    paths.push({points,phase:hash(i-31,j+43,p.seed),dt});
  }
  return paths;
 }
 function sampleWorld(x,z,time,props){
  const p=settings(props,time),u=(x-props.skyWeatherX/100)/p.width,v=(z-props.skyWeatherZ/100)/p.depth;
  return sample(u,v,time,p);
 }
 function advectWorld(x,z,time,props){
  const p=settings(props,time),cx=props.skyWeatherX/100,cz=props.skyWeatherZ/100;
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
   const props=nearest.item.props,s=settings(props,time);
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
 // Saturation adjustment conserves total water and approximates latent heating.
 // q and liquid are in g/kg; temperature is in degrees Celsius.
 function equilibrate(q,temperature,liquid,pressureHPa){
  q=Math.max(0,q);liquid=clamp(liquid,0,q);
  const enthalpy=temperature-2.5*liquid;
  if(q<=saturation(enthalpy,pressureHPa))return {temperature:enthalpy,liquid:0,vapor:q};
  let lo=enthalpy,hi=enthalpy+2.5*q;
  for(let i=0;i<18;i++){
   const t=(lo+hi)/2,l=Math.max(0,q-saturation(t,pressureHPa));
   if(t-2.5*l>enthalpy)hi=t;else lo=t;
  }
  const t=(lo+hi)/2,l=Math.max(0,q-saturation(t,pressureHPa));
  return {temperature:t,liquid:l,vapor:q-l};
 }
 // A bounded, deterministic rising parcel. The environment is prescribed;
 // this is an entraining column approximation, not a fluid solver.
 function entrainingParcel(q,temperature,pressureHPa,updraft,liftSeconds,decaySeconds,options={}){
  if(![q,temperature,pressureHPa,updraft,liftSeconds,decaySeconds].every(Number.isFinite)||
     q<=0||pressureHPa<=0||updraft<=0||liftSeconds<=0)return null;
  const height=clamp(updraft*liftSeconds,0,10000);
  if(height<1)return null;
  const lapse=clamp(options.lapse??6.5,0,12)/1000;
  const mixing=clamp(options.mixing??0.8,0,5)/1000;
  const pressure=h=>pressureHPa*Math.exp(-h/8434);
  const ambient=h=>{
   const t=temperature-lapse*h;
   return {temperature:t,water:Math.min(q*Math.exp(-h/2200),.98*saturation(t,pressure(h)))};
  };
  // Keep samples anchored to ground as the column grows. Only the last
  // interval is partial. An evaporating cloud keeps its original coordinates.
  const spacing=50,steps=Math.ceil(height/spacing),threshold=.02;
  const profile=new Float64Array(steps+1);
  const replacement=smooth(clamp(options.replacement??0,0,1));
  const stationaryMix=1-(1-replacement)*Math.exp(-Math.max(0,decaySeconds)*(1/300+mixing*updraft));
  let water=q,t=temperature,liquid=0,base=null,top=0,peak=0,prev=0;
  for(let i=0;i<=steps;i++){
   const h=Math.min(i*spacing,height),dz=i===0?0:h-(i-1)*spacing;
   const env=ambient(h),fraction=1-Math.exp(-mixing*dz);
   t=mix(t-.0098*dz,env.temperature,fraction);
   water=mix(water,env.water,fraction);liquid*=1-fraction;
   const eq=equilibrate(water,t,liquid,pressure(h));t=eq.temperature;liquid=eq.liquid;
   // After the updraft ends, mix the cloud layer with its surroundings.
   const faded=stationaryMix===0?eq:equilibrate(mix(water,env.water,stationaryMix),mix(t,env.temperature,stationaryMix),liquid*(1-stationaryMix),pressure(h));
   profile[i]=Math.max(0,faded.liquid-threshold);
   peak=Math.max(peak,profile[i]);
   if(liquid>threshold){
    if(base===null)base=h-dz*(liquid-threshold)/(liquid-prev);
    top=h;
   }else if(prev>threshold){
    top=h-dz*(threshold-liquid)/(prev-liquid);
   }
   prev=liquid;
  }
  if(base===null||top<=base||peak<=0)return null;
  // A compact vertical profile drives both the camera and sunlight rays.
  const depth=top-base;
  const weights=Array.from({length:17},(_,k)=>{
   const h=base+depth*k/16,i=Math.min(steps-1,Math.floor(h/spacing));
   const f=clamp((h-i*spacing)/Math.min(spacing,height-i*spacing),0,1);
   return Math.sqrt(mix(profile[i],profile[i+1],f)/peak);
  });
  return {base,depth,liquid:peak,weights};
 }
 // Sample a coherent updraft field across one cloud. Each column follows its
 // own parcel history, while all columns share the same weather clock.
 function localCloudColumns(p,props,s,pos,q,temperature,pressureHPa,age,decay,replacement){
  const n=3,profiles=[],speeds=[],strength=props.skyWeatherUpdraftVariation/100;
  let base=Infinity,top=0,liquid=0;
  for(let z=0;z<n;z++)for(let x=0;x<n;x++){
   const px=pos.x+(x/(n-1)-.5)*p.skyCloudWidth/100;
   const pz=pos.z+(z/(n-1)-.5)*p.skyCloudDepth/100;
   const u=(px-props.skyWeatherX/100)/s.width,v=(pz-props.skyWeatherZ/100)/s.depth;
   const regional=fbm(u*3+71,v*3-28,s.seed+9109)*2-1;
   // Weather cells are much larger than a single cloud. Add a cloud-scale
   // coherent field so neighbouring parts can rise at different rates.
   const local=fbm(x/(n-1)*2.4+17,z/(n-1)*2.4-9,s.seed^p.skyCloudSeed^2741)*2-1;
   const variation=.30*regional+.70*local;
   const lift=s.climate&&s.windVertical?wind(u,v,s).y:0;
   const speed=clamp(props.skyWeatherUpdraft*clamp(1+variation*strength*1.8,.1,2.8)+lift,0,15);
   speeds.push(speed);
   const c=entrainingParcel(q,temperature,pressureHPa,speed,age,decay,
    {lapse:props.skyWeatherLapseRate,mixing:props.skyWeatherEntrainment,replacement});
   profiles.push(c);
   if(c&&c.depth>=1&&c.liquid>=.001){base=Math.min(base,c.base);top=Math.max(top,c.base+c.depth);liquid=Math.max(liquid,c.liquid);}
  }
  if(!Number.isFinite(base)||top<=base||liquid<=0)return null;
  const levels=33,weights=[];
  for(const c of profiles)for(let k=0;k<levels;k++){
   const h=base+(top-base)*k/(levels-1);
   if(!c||h<c.base||h>c.base+c.depth){weights.push(0);continue;}
   const last=c.weights.length-1,f=clamp((h-c.base)/c.depth*last,0,last),i=Math.min(last-1,Math.floor(f));
   const cap=smooth(clamp((c.base+c.depth-h)/Math.max(50,c.depth*.07),0,1));
   weights.push((c.weights[i]+(c.weights[i+1]-c.weights[i])*(f-i))*Math.sqrt(c.liquid/liquid)*cap);
  }
  return {base,depth:top-base,liquid,columns:{n,levels,weights},speeds};
 }
 function condensedCloud(row,p,time){
  const {props}=row.weatherCondensation;
  const pos=advectWorld(p.skyCloudX/100,p.skyCloudZ/100,time,props);
  const s=settings(props,time),u=(pos.x-props.skyWeatherX/100)/s.width,v=(pos.z-props.skyWeatherZ/100)/s.depth;
  const localTemperature=s.climate?synoptic.temperature(u,v,s):null;
  const temperature=s.climate?(row.weatherCondensation.temperatureOverride
   ?row.weatherCondensation.temperature+localTemperature-synoptic.temperature(0,0,s)
   :localTemperature+(s.climate.autoTemperature?0:props.skyWeatherSurfaceTemperature-20))
   :row.weatherCondensation.temperature+(s.synoptic?synoptic.temperature(u,v,s)-22:0);
  const q=vapor(u,v,time,s),pressureHPa=pressure(u,v,s);
  const variation=fbm(u*3+71,v*3-28,s.seed+9109)*2-1;
  const lift=s.climate&&s.windVertical?wind(u,v,s).y:0;
  const updraft=clamp(props.skyWeatherUpdraft*clamp(1+variation*props.skyWeatherUpdraftVariation/100*1.8,.1,2.8)+lift,0,15);
  const elapsed=props.skyWeatherCloudAge+Math.max(0,time)*s.timeScale;
  const duration=props.skyWeatherLiftDuration;
  let age=Math.min(duration,elapsed),dissipation=1,decay=Math.max(0,elapsed-duration),replacement=0;
  if(props.skyWeatherCloudCycles&&duration>0){
   // Give each rising parcel a deterministic phase within the weather field.
   const phase=noise(p.skyCloudX/100000,p.skyCloudZ/100000,s.seed+3181);
   const cycle=elapsed/duration+phase;
   const progress=cycle-Math.floor(cycle);
   if(props.skyWeatherPhysicalClouds){
    age=Math.min(progress,.65)*duration;
    decay=Math.max(0,progress-.65)*duration;
    // Flush the remaining parcel with ambient air before the next cycle.
    replacement=decay/(.35*duration);
   }else{
    const active=clamp(progress/.85,0,1);
    age=duration*Math.min(1,active/.58);
    const fade=clamp((active-.58)/.42,0,1);
    dissipation=1-smooth(fade);
    if(dissipation<.001)return {...p,skyCloudDensity:0};
    const formation=clamp(active/.12,0,1);
    dissipation*=smooth(formation);
   }
  }
  const local=props.skyWeatherPhysicalClouds&&props.skyWeatherUpdraftVariation>0;
  const c=local?localCloudColumns(p,props,s,pos,q,temperature,pressureHPa,age,decay,replacement):props.skyWeatherPhysicalClouds
   ?entrainingParcel(q,temperature,pressureHPa,updraft,age,decay,
      {lapse:props.skyWeatherLapseRate,mixing:props.skyWeatherEntrainment,replacement})
   :parcel(q,temperature,pressureHPa,updraft*age);
  if(!c||c.depth<1||c.liquid<.001)return {...p,skyCloudDensity:0};
  // For a parabolic updraft w(r)=w(0)*(1-r²), only the inner part
  // has reached the condensation level during early growth.
  const radius=Math.sqrt(c.depth/(c.base+c.depth));
  // Optical steps use cloud-height units. Limit opacity at first formation.
  if(c.weights||c.columns)dissipation=smooth(Math.min(1,c.depth/100));
  const particles=props.skyWeatherPhysicalClouds?{age,decay,base:c.base,depth:c.depth,
   period:Math.max(1,Math.min(300,duration)),speeds:c.speeds??[updraft]}:null;
  return {...p,skyCloudX:pos.x*100,skyCloudZ:pos.z*100,skyCloudWind:0,
   skyCloudBase:props.skyWeatherGround*100+c.base*100,skyCloudThickness:c.depth*100,
   skyCloudDensity:clamp(65*Math.sqrt(c.liquid/2)*dissipation,0,100),_condensation:true,
   ...(particles?{_cloudParticles:particles}:{}),
   ...(c.columns?{_cloudColumns:c.columns,skyCloudWidth:p.skyCloudWidth*radius,skyCloudDepth:p.skyCloudDepth*radius}:
    c.weights?{_cloudWater:c.weights,skyCloudWidth:p.skyCloudWidth*radius,skyCloudDepth:p.skyCloudDepth*radius}:{})};
 }
 const api={noise,fbm,pressure,windBelts,wind,vapor,vaporWorld,vaporPaths,sample,settings,grid,sampleWorld,advectWorld,cloudPosition,saturation,parcel,equilibrate,entrainingParcel,condensedCloud};
 if(typeof module==="object"&&module.exports)module.exports=api;else root.TokieWeatherField=api;
})(globalThis);
