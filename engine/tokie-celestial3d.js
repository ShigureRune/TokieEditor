/* Earth-centred, metre-scale analytic spheres. Mean circular orbits, not ephemerides.
   NASA/JPL: https://ssd.jpl.nasa.gov/astro_par.html
   https://nssdc.gsfc.nasa.gov/planetary/factsheet/moonfact.html
   https://nssdc.gsfc.nasa.gov/planetary/factsheet/sunfact.html */
const TokieCelestial3D=(()=>{
"use strict";
const AU=149597870700,MOON_DISTANCE=384400000,DAY=86400,TAU=2*Math.PI,YEAR=365.25636,MONTH=29.53059,INC=5.145*Math.PI/180,SIDEREAL_DAY=DAY/(1+1/YEAR),LUNAR_ORBIT=1/(1/MONTH+1/YEAR);
const radii=Object.freeze({sun:695700000,earth:6371000,moon:1737400});
const add=(a,b)=>a.map((v,i)=>v+b[i]),sub=(a,b)=>a.map((v,i)=>v-b[i]),mul=(a,s)=>a.map(v=>v*s);
const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2],norm=a=>Math.hypot(...a),unit=a=>mul(a,1/(norm(a)||1));
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
function bodies(seconds,phase=50,dayOffset=0){
 const days=seconds/DAY+dayOffset,a=TAU*(days%YEAR)/YEAR,m=TAU*((phase/100+days/MONTH)%1);
 const longitude=a+m,sunDir=[Math.cos(a),0,Math.sin(a)],moonDir=[Math.cos(longitude)*Math.cos(INC),Math.cos(longitude)*Math.sin(INC),Math.sin(longitude)];
 return [{id:"sun",center:mul(sunDir,AU),radius:radii.sun},{id:"earth",center:[0,0,0],radius:radii.earth},{id:"moon",center:mul(moonDir,MOON_DISTANCE),radius:radii.moon}];
}
// Equatorial observer, zero obliquity for now. The same inertial system
// drives the visible spheres, directional lighting and stellar rotation.
function clockFrame(seconds,phase=50,dayOffset=0){
 const days=seconds/DAY+dayOffset,theta=TAU*((seconds/SIDEREAL_DAY+dayOffset/YEAR-.5)%1);
 const c=Math.cos(theta),s=Math.sin(theta);
 const toLocal=v=>[v[1],-c*v[0]-s*v[2],-s*v[0]+c*v[2]];
 const system=bodies(seconds,phase,dayOffset).map(b=>({...b,center:toLocal(b.center)}));
 const origin=[0,-radii.earth-2,0];
 const sun=unit(sub(system[0].center,origin)),moon=unit(sub(system[2].center,origin));
 return {system,origin,sun,moon,starPitch:theta*180/Math.PI,moonLight:illuminatedFraction(system[2],system[0],origin)};
}
// Calendar model: low-order osculating elements and leading lunar perturbations.
// Reference: P. Schlyter, https://www.stjarnhimlen.se/comp/ppcomp.html
// GMST: https://aa.usno.navy.mil/faq/GAST ; UTC approximates UT1.
const DEG=Math.PI/180, sinD=a=>Math.sin(a*DEG),cosD=a=>Math.cos(a*DEG);
function kepler(mean,e){
 const m=((mean%360)+360)%360*DEG;
 let E=m;
 for(let i=0;i<8;i++)E-=(E-e*Math.sin(E)-m)/(1-e*Math.cos(E));
 return [Math.atan2(Math.sqrt(1-e*e)*Math.sin(E),Math.cos(E)-e)/DEG,1-e*Math.cos(E)];
}
function calendarBodies(jd){
 const d=jd-2451543.5;
 const sw=282.9404+4.70935e-5*d,sm=356.0470+.9856002585*d;
 const [sv,sr]=kepler(sm,.016709-1.151e-9*d),sl=sv+sw;
 const node=125.1228-.0529538083*d,peri=318.0634+.1643573223*d,mm=115.3654+13.0649929509*d,inc=5.1454;
 const [mv,mr]=kepler(mm,.0549),u=mv+peri;
 const mx=cosD(node)*cosD(u)-sinD(node)*sinD(u)*cosD(inc);
 const my=sinD(node)*cosD(u)+cosD(node)*sinD(u)*cosD(inc);
 let ml=Math.atan2(my,mx)/DEG,mb=Math.asin(sinD(u)*sinD(inc))/DEG;
 const lm=node+peri+mm,D=lm-(sw+sm),F=lm-node;
 ml+=-1.274*sinD(mm-2*D)+.658*sinD(2*D)-.186*sinD(sm)-.059*sinD(2*mm-2*D)-.057*sinD(mm-2*D+sm)+.053*sinD(mm+2*D)+.046*sinD(2*D-sm)+.041*sinD(mm-sm)-.035*sinD(D)-.031*sinD(mm+sm)-.015*sinD(2*F-2*D)+.011*sinD(mm-4*D);
 mb+=-.173*sinD(F-2*D)-.055*sinD(mm-F-2*D)-.046*sinD(mm+F-2*D)+.033*sinD(F+2*D)+.017*sinD(2*mm+F);
 const distance=(60.2666*mr-.58*cosD(mm-2*D)-.46*cosD(2*D))*6378137;
 const xyz=(lon,lat,r)=>[r*cosD(lon)*cosD(lat),r*sinD(lon)*cosD(lat),r*sinD(lat)];
 return [{id:"sun",center:xyz(sl,0,sr*AU),radius:radii.sun},{id:"earth",center:[0,0,0],radius:radii.earth},{id:"moon",center:xyz(ml,mb,distance),radius:radii.moon}];
}
// JPL approximate planetary positions, Table 2a/2b (3000 BC–3000 AD).
// https://ssd.jpl.nasa.gov/planets/approx_pos.html
// [a,e,I,L,perihelion longitude,node], then rates per Julian century.
const planetElements={
 mercury:[[.38709843,.20563661,7.00559432,252.25166724,77.45771895,48.33961819],[0,.00002123,-.00590158,149472.67486623,.15940013,-.12214182]],
 venus:[[.72332102,.00676399,3.39777545,181.97970850,131.76755713,76.67261496],[-.00000026,-.00005107,.00043494,58517.81560260,.05679648,-.27274174]],
 earth:[[1.00000018,.01673163,-.00054346,100.46691572,102.93005885,-5.11260389],[-.00000003,-.00003661,-.01337178,35999.37306329,.31795260,-.24123856]],
 mars:[[1.52371243,.09336511,1.85181869,-4.56813164,-23.91744784,49.71320984],[.00000097,.00009149,-.00724757,19140.29934243,.45223625,-.26852431]],
 jupiter:[[5.20248019,.04853590,1.29861416,34.33479152,14.27495244,100.29282654],[-.00002864,.00018026,-.00322699,3034.90371757,.18199196,.13024619],[-.00012452,.06064060,-.35635438,38.35125]],
 saturn:[[9.54149883,.05550825,2.49424102,50.07571329,92.86136063,113.63998702],[-.00003065,-.00032044,.00451969,1222.11494724,.54179478,-.25015002],[.00025899,-.13434469,.87320147,38.35125]],
 uranus:[[19.18797948,.04685740,.77298127,314.20276625,172.43404441,73.96250215],[-.00020455,-.00001550,-.00180155,428.49512595,.09266985,.05739699],[.00058331,-.97731848,.17689245,7.67025]],
 neptune:[[30.06952752,.00895439,1.77005520,304.22289287,46.68158724,131.78635853],[.00006447,.00000818,.00022400,218.46515314,.01009938,-.00606302],[-.00041348,.68346318,-.10162547,7.67025]]
};
const planetStyle={
 mercury:{radius:2439700,color:[170,163,155],mag:-.42},
 venus:{radius:6051800,color:[255,235,190],mag:-4.4},
 mars:{radius:3389500,color:[230,126,78],mag:-1.52},
 jupiter:{radius:69911000,color:[231,201,166],mag:-9.4},
 saturn:{radius:58232000,color:[237,216,166],mag:-8.88},
 uranus:{radius:25362000,color:[155,224,230],mag:-7.19},
 neptune:{radius:24622000,color:[110,151,231],mag:-6.87}
};
function heliocentric(id,jd){
 const T=(jd-2451545)/36525,model=planetElements[id];
 if(!model||!Number.isFinite(T)||jd<625000||jd>2817152.5)return null;
 const [base,rates,extra]=model,[a,e,i,L,peri,node]=base.map((v,k)=>v+rates[k]*T);
 const [b,c,s,f]=extra||[0,0,0,0],M=L-peri+b*T*T+c*cosD(f*T)+s*sinD(f*T);
 const [v,rr]=kepler(M,e),u=v+peri-node,R=a*rr*AU;
 return [R*(cosD(node)*cosD(u)-sinD(node)*sinD(u)*cosD(i)),R*(sinD(node)*cosD(u)+cosD(node)*sinD(u)*cosD(i)),R*sinD(u)*sinD(i)];
}
// Precess J2000 equatorial vectors to the date used by the existing sidereal matrix.
function precessPlanet(v,jd){
 const T=(jd-2451545)/36525,sec=DEG/3600;
 const zeta=(2306.2181*T+.30188*T*T+.017998*T*T*T)*sec,z=(2306.2181*T+1.09468*T*T+.018203*T*T*T)*sec,th=(2004.3109*T-.42665*T*T-.041833*T*T*T)*sec;
 const rz=(p,a)=>[Math.cos(a)*p[0]-Math.sin(a)*p[1],Math.sin(a)*p[0]+Math.cos(a)*p[1],p[2]];
 const p=rz(v,zeta);return rz([Math.cos(th)*p[0]-Math.sin(th)*p[2],p[1],Math.sin(th)*p[0]+Math.cos(th)*p[2]],z);
}
function planetBodies(jd,moonDate,tilt){
 const emb=heliocentric("earth",jd);if(!emb)return [];
 const eps=23.43928,ce=cosD(eps),se=sinD(eps),ct=cosD(tilt),st=sinD(tilt);
 const toDate=v=>{const [x,y,z]=precessPlanet([v[0],v[1]*ce-v[2]*se,v[1]*se+v[2]*ce],jd);return [x,y*ct+z*st,-y*st+z*ct];};
 const earthDate=sub(toDate(emb),mul(moonDate,.0121505856));
 return Object.entries(planetStyle).map(([id,style])=>{
  const now=toDate(heliocentric(id,jd)),delay=norm(sub(now,earthDate))/299792458/DAY;
  const center=sub(toDate(heliocentric(id,jd-delay)||heliocentric(id,jd)),earthDate);
  return {id,center,radius:style.radius};
 });
}
// Approximate visual magnitude with Lambert phase; no scientific photometry claim.
function planetVisual(body,sun,observer){
 const r=norm(sub(body.center,sun.center))/AU,d=norm(sub(body.center,observer))/AU;
 const angle=Math.acos(clamp(dot(unit(sub(sun.center,body.center)),unit(sub(observer,body.center))),-1,1));
 const phase=Math.max(1e-8,(Math.sin(angle)+(Math.PI-angle)*Math.cos(angle))/Math.PI);
 const magnitude=planetStyle[body.id].mag+5*Math.log10(r*d)-2.5*Math.log10(phase);
 return {magnitude,phase,angularRadius:Math.asin(clamp(body.radius/(d*AU),0,1))};
}
function calendarFrame(seconds,p){
 const jd=Date.parse(p.skyDate+"T00:00:00Z")/86400000+2440587.5+(seconds-p.skyUtcOffset*3600)/DAY;
 const d=jd-2451545,T=d/36525,theta=(280.46061837+360.98564736629*d+.000387933*T*T-T*T*T/38710000+p.skyLongitude)%360;
 const c=cosD(theta),s=sinD(theta),cl=cosD(p.skyLatitude),sl=sinD(p.skyLatitude);
 const tilt=p.skyAxialTilt-3.563e-7*(jd-2451543.5);
 const ce=cosD(tilt),se=sinD(tilt);
 // Legacy renderer: +X screen-right, +Y down, -Z forward.
 // Default camera looks south; west is on its right, east on its left.
 // East/down/north would mirror the visible sky.
 const matrix=[[s,-c,0],[-cl*c,-cl*s,-sl],[-sl*c,-sl*s,cl]];
 const local=v=>matrix.map(axis=>dot(axis,v));
 const base=calendarBodies(jd);
 const system=[...base,...planetBodies(jd,base[2].center,23.4393-3.563e-7*(jd-2451543.5))].map(b=>{const [x,y,z]=b.center;const out={...b,center:local([x,y*ce-z*se,y*se+z*ce])};if(b.id==="saturn"){const ra=40.589,dec=83.537;out.ringPole=local(precessPlanet([cosD(dec)*cosD(ra),cosD(dec)*sinD(ra),sinD(dec)],jd));}return out;});
 const origin=[0,-radii.earth-2,0],sun=unit(sub(system[0].center,origin)),moon=unit(sub(system[2].center,origin));
 return {system,origin,sun,moon,starMatrix:matrix,starPitch:theta,moonLight:illuminatedFraction(system[2],system[0],origin),jd};
}
function rotationForDirection(direction){
 const v=mul(direction,-1);
 return {rotationX:Math.acos(clamp(v[1],-1,1))*180/Math.PI,rotationY:Math.atan2(v[0],v[2])*180/Math.PI,rotationZ:0};
}
function illuminatedFraction(body,sun,observer){
 return clamp((1+dot(unit(sub(sun.center,body.center)),unit(sub(observer,body.center))))/2,0,1);
}
// Closest approach avoids subtracting two nearly equal AU-scale squared distances.
function hit(origin,ray,body){
 const c=sub(body.center,origin),along=dot(c,ray),perp=sub(c,mul(ray,along)),h2=body.radius**2-dot(perp,perp);
 if(h2<0)return null;
 const half=Math.sqrt(h2),near=along-half,far=along+half;
 return near>0?near:far>0?far:null;
}
function surfaceLight(point,normal,body,system,eclipses=true){
 if(body.id==="sun")return 1;
 const delta=sub(system[0].center,point),distance=norm(delta),ray=unit(delta);
 let light=Math.max(0,dot(normal,ray))*(AU/distance)**2;
 if(eclipses&&light>0){
  const origin=add(point,mul(normal,Math.max(.01,body.radius*1e-9)));
  for(const other of system)if(other!==body&&other.id!=="sun"){
   const t=hit(origin,ray,other);if(t!==null&&t<distance){light=0;break;}
  }
 }
 return light;
}
function pose(system,view,rig){
 const earth=system[1],moon=system[2],sun=system[0];
 let origin,forward=[0,0,-1],right=[1,0,0],down=[0,1,0];
 if(view==="earthMoon"||view==="earthSun"){
  const target=view==="earthMoon"?moon:sun;
  forward=unit(sub(target.center,earth.center));right=unit(cross([0,-1,0],forward));down=unit(cross(right,forward));
  origin=add(earth.center,mul(forward,earth.radius+10000));
 }else{
  const target=system.find(b=>b.id===view)||earth;origin=add(target.center,[0,0,target.radius*3]);
 }
 const transform=v=>add(add(mul(right,v[0]),mul(down,v[1])),mul(forward,-v[2]));
 origin=add(origin,transform([rig.x,-rig.y,rig.z]));
 return {origin,transform};
}
function rayFor(basis,x,y,f,transform){
 const n=Math.hypot(x,y,f)||1;
 return transform(basis.map(b=>(x*b.x+y*b.y+f*b.distance)/n));
}
// Keep the exposed photosphere near white. Limb darkening is confined to
// the edge; atmospheric warmth and camera bloom are rendered separately.
function solarSurfaceColor(mu){
 const edge=1-clamp(mu,0,1);
 return [255,Math.round(255-22*edge),Math.round(250-58*edge)];
}
function shade(body,normal,light,ray){
 if(body.id==="sun")return solarSurfaceColor(-dot(normal,ray));
 const base=body.id==="earth"?[66,140,211]:[180,180,175],gain=.008+.992*Math.sqrt(clamp(light,0,1));
 return base.map(v=>Math.round(v*gain));
}
// Scalar closest approach avoids subtracting AU-scale squared distances.
function hitScalar(cx,cy,cz,dx,dy,dz,r2){
 const along=cx*dx+cy*dy+cz*dz,px=cx-dx*along,py=cy-dy*along,pz=cz-dz*along;
 const h2=r2-(px*px+py*py+pz*pz);
 if(h2<0)return Infinity;
 const half=Math.sqrt(h2),near=along-half,far=along+half;
 return near>0?near:far>0?far:Infinity;
}
// Atmospheric path radiance lies in front of the Moon. Keep the old night
// shading and fade in a pale sunlit contribution over the daylight sky.
function moonSkyPixel(light,daylight,occulting=false,base=[180,180,175]){
 const lit=Math.sqrt(clamp(light,0,1)),night=.008+.992*lit;
 const day=occulting?0:clamp(daylight,0,1),alpha=1-day+day*lit;
 const channels=base,pale=[244,246,249];
 return [...channels.map((v,k)=>Math.round(((1-day)*v*night+day*lit*pale[k]*clamp(v/[180,180,175][k],0,1))/Math.max(alpha,1e-8))),alpha];
}
// Observation-derived surface/cloud texture pack. Explicit user-initiated download.
// Credits, original source URLs and limitations are carried by the asset manifest.
const textureIds=["mercury","venus","earth","mars","jupiter","saturn","uranus","neptune","moon"];
const textureRoot="https://raw.githubusercontent.com/ShigureRune/TokieEditor/planet-assets/";
let planetTextures=new Map(),textureVersion=0,textureLoading=false,textureErrors=[];
function planetTextureStatus(){return {loading:textureLoading,ready:planetTextures.size===textureIds.length,count:planetTextures.size,errors:[...textureErrors]};}
async function decodePlanetTexture(blob){
 if(blob.size>24*1024*1024)throw Error("惑星画像が大きすぎます。");
 let img,url;
 try{
  if(typeof createImageBitmap==="function")img=await createImageBitmap(blob);
  else{
   url=URL.createObjectURL(blob);
   img=await new Promise((resolve,reject)=>{const image=new Image();image.onload=()=>resolve(image);image.onerror=()=>reject(Error("惑星画像の読込失敗"));image.src=url;});
  }
  const w=img.width,h=img.height;
  if(w<256||w>4096||w!==2*h)throw Error("惑星画像は2:1の全球地図である必要があります。");
  const canvas=document.createElement("canvas");canvas.width=w;canvas.height=h;
  const ctx=canvas.getContext("2d",{willReadFrequently:true});if(!ctx)throw Error("Canvasを利用できません。");
  ctx.drawImage(img,0,0);return {width:w,height:h,data:ctx.getImageData(0,0,w,h).data};
 }finally{if(img&&typeof img.close==="function")img.close();if(url)URL.revokeObjectURL(url);}
}
async function downloadPlanetTextures(fetcher=fetch,decoder=decodePlanetTexture){
 if(textureLoading)throw Error("惑星画像の取得中です。");
 textureLoading=true;textureErrors=[];
 const next=new Map(planetTextures),quality=typeof matchMedia==="function"&&matchMedia("(pointer: coarse)").matches?"mobile":"pc";
 try{
  for(const id of textureIds){
   if(next.has(id))continue;
   try{
    const response=await fetcher(textureRoot+id+"-"+quality+".webp",{mode:"cors",credentials:"omit"});
    if(!response.ok)throw Error("HTTP "+response.status);
    next.set(id,await decoder(await response.blob()));
   }catch(e){textureErrors.push(id+": "+(e.message||String(e)));}
  }
  planetTextures=next;textureVersion++;
 }finally{textureLoading=false;}
 return planetTextureStatus();
}
// Fixed-pole, approximate IAU rotation angles at J2000; map prime meridians
// and east/west convention are visual approximations for historic mosaics.
// [right ascension, declination, W0, degrees/day, map offset, longitude sign].
const textureRotation={
 mercury:[281.01,61.45,329.5988,6.1385108,0,1],
 venus:[272.76,67.16,160.20,-1.4813688,.5,1],
 earth:[0,90,190.147,360.9856235,.5,1],
 mars:[317.681,52.887,176.63,350.89198226,.5,1],
 jupiter:[268.057,64.495,284.95,870.536,.5,-1],
 saturn:[40.589,83.537,38.90,810.7939024,.5,-1],
 uranus:[257.311,-15.175,203.81,-501.1600928,.5,1],
 neptune:[299.36,43.46,249.978,541.1397757,.5,-1],
 moon:[269.9949,66.5392,38.3213,13.17635815,.5,1]
};
function planetTextureAxes(id,frame,seconds){
 const model=textureRotation[id];if(!model)return null;
 const [ra,dec,w0,rate,offset,sign]=model,jd=frame?.jd??2451545+seconds/DAY,W=((w0+rate*(jd-2451545))%360+360)%360;
 const a=[-sinD(ra),cosD(ra),0],b=[-cosD(ra)*sinD(dec),-sinD(ra)*sinD(dec),cosD(dec)],pole=[cosD(ra)*cosD(dec),sinD(ra)*cosD(dec),sinD(dec)];
 const transform=v=>frame?.starMatrix?frame.starMatrix.map(axis=>dot(axis,precessPlanet(v,jd))):[v[0],-v[2],v[1]];
 return {x:transform(add(mul(a,cosD(W)),mul(b,sinD(W)))),y:transform(add(mul(a,-sinD(W)),mul(b,cosD(W)))),z:transform(pole),offset,sign};
}
// For legacy mean-orbit/standalone modes, keep the lunar near side facing Earth.
function lunarTextureAxes(body,system,frame,seconds){
 if(frame?.starMatrix)return planetTextureAxes("moon",frame,seconds);
 const face=unit(sub(system.find(b=>b.id==="earth").center,body.center));
 const north=frame?[1,0,0]:[0,-1,0];
 let y=cross(north,face);
 if(Math.hypot(...y)<1e-8)y=cross([0,0,1],face);
 y=unit(y);
 return {x:face,y,z:unit(cross(face,y)),offset:.5,sign:1};
}
function planetTextureUV(normal,axes){
 const lon=Math.atan2(dot(normal,axes.y),dot(normal,axes.x)),lat=Math.asin(clamp(dot(normal,axes.z),-1,1));
 return [((axes.sign*lon/TAU+axes.offset)%1+1)%1,.5-lat/Math.PI];
}
// Bilinear sampling, wrapping across longitude; transparent observation gaps
// retain the procedural base rather than claiming invented observation data.
function samplePlanetTexture(map,u,v,out){
 const w=map.width,h=map.height,x=((u%1+1)%1)*w-.5,y=clamp(v*h-.5,0,h-1),ix=Math.floor(x),iy=Math.floor(y),dx=x-ix,dy=y-iy;
 const x0=(ix+w)%w,x1=(x0+1)%w,y1=Math.min(h-1,iy+1),d=map.data;
 const indexes=[(iy*w+x0)*4,(iy*w+x1)*4,(y1*w+x0)*4,(y1*w+x1)*4],weights=[(1-dx)*(1-dy),dx*(1-dy),(1-dx)*dy,dx*dy];
 let alpha=0;out[0]=out[1]=out[2]=0;
 for(let k=0;k<4;k++){const at=indexes[k],a=weights[k]*d[at+3]/255;alpha+=a;for(let c=0;c<3;c++)out[c]+=a*d[at+c];}
 if(alpha>0)for(let c=0;c<3;c++)out[c]/=alpha;
 return alpha;
}
// A virtual telescope aims directly at a body in the exact frame being rendered.
// Basis columns match rayFor/atmosphereRay; avoid Euler singularities at zenith.
function telescopeAim(frame,settings,aspect=1){
 if(!frame||!settings||!Number.isFinite(aspect)||aspect<=0)return null;
 const body=frame.system.find(b=>b.id===settings.target);
 if(!body)return null;
 const space=settings.mode==="space";
 if(body.id==="earth"&&!space)return null;
 let origin=frame.origin;
 if(body.id==="earth"){
  const moon=frame.system.find(b=>b.id==="moon");if(!moon)return null;
  origin=add(moon.center,mul(unit(sub(body.center,moon.center)),moon.radius+10000));
 }
 const delta=sub(body.center,origin),distance=norm(delta);
 if(distance<=body.radius)return null;
 const forward=unit(delta),reference=Math.abs(forward[1])>.99999?[0,0,1]:[0,-1,0];
 const right=unit(cross(reference,forward)),down=unit(cross(right,forward));
 // Keep normal camera handedness: forward -Z gives right +X and down +Y.
 const basis=[0,1,2].map(i=>({x:right[i],y:down[i],distance:forward[i]}));
 const diameter=2*Math.asin(clamp((body.ringPole?2.4:1)*body.radius/distance,0,1))/DEG;
 const fov=settings.fov||clamp(diameter*1.45*Math.max(1,1/aspect),.001,10);
 return {frame:origin===frame.origin?frame:{...frame,origin},basis,fov,space,target:body.id,altitude:Math.asin(clamp(-forward[1],-1,1))/DEG};
}
const cache=new WeakMap();
function paint(canvas,ctx,row,rig,basis,width,height,w,h,atmosphereOpacity=0){
 const p=row.item.props,seconds=row.systemSeconds??0,frame=row.clockSurface?(row.clockFrameData||(row.clockCalendar?calendarFrame(seconds,row.clockCalendar):clockFrame(seconds,p.systemPhase,p.systemDay))):null;
 const t=frame?clamp((-frame.sun[1]+.08)/.16,0,1):0;
 const daylight=frame?t*t*(3-2*t)*clamp(atmosphereOpacity,0,1):0;
 const system=frame?frame.system:(row.systemFrameData||bodies(seconds,p.systemPhase,p.systemDay));
 // Ground sky is orientation-only: scene camera translations are not metre offsets.
 const view=frame?{origin:frame.origin,transform:v=>v}:pose(system,p.systemView,rig);
 const f=height/(2*Math.tan(rig.fov*Math.PI/360))*rig.zoom/100;
 const scale=Math.min(1,(row.telescopeTarget||row.telescopeGround?Math.min(1920,Math.max(w,h)):800)/Math.max(width,height)),sw=Math.max(1,Math.round(width*scale)),sh=Math.max(1,Math.round(height*scale));
 const key=JSON.stringify([sw,sh,width,height,f,basis,frame?0:rig.x,frame?0:rig.y,frame?0:rig.z,p.systemView,p.systemPhase,p.systemDay,p.systemEclipses,seconds,!!frame,row.clockVisibility,row.clockCalendar,daylight,row.telescopeTarget,row.telescopeGround,frame?.origin,p.skyPlanetTextures,p.skyVenusRadar,textureVersion]);
 let entry=cache.get(canvas);
 if(!entry||entry.key!==key){
  if(!entry||entry.sw!==sw||entry.sh!==sh){
   const surface=canvas.ownerDocument.createElement("canvas");surface.width=sw;surface.height=sh;
   const g=surface.getContext("2d");if(!g)return false;
   const image=g.createImageData(sw,sh),depth=new Float64Array(sw*sh);depth.fill(Infinity);
   entry={surface,g,image,depth,sw,sh,dirty:[]};cache.set(canvas,entry);
  }
  const {g,image,depth}=entry,data=image.data,previous=entry.dirty,dirty=[];
  for(const [l,t,r,b] of previous)for(let y=t;y<=b;y++){
   const start=y*sw+l,end=y*sw+r+1;depth.fill(Infinity,start,end);data.fill(0,start*4,end*4);
  }
  const axes=[rayFor(basis,1,0,0,view.transform),rayFor(basis,0,1,0,view.transform),rayFor(basis,0,0,1,view.transform)];
  const [rightAxis,downAxis,frontAxis]=axes,[ox,oy,oz]=view.origin;
  const kx=width/(2*f),ky=height/(2*f),planeX=Math.hypot(1,kx),planeY=Math.hypot(1,ky);
  for(const body of system){
   if(row.telescopeTarget&&body.id!==row.telescopeTarget)continue;
   const opacity=frame?(row.clockVisibility?.[body.id]??(body.id==="earth"?0:1)):1;
   if(opacity<=0||planetStyle[body.id]&&row.clockVisibility?.planets===false)continue;
   const delta=sub(body.center,view.origin),distance=norm(delta);
   if(distance<=body.radius||(frame&&!row.telescopeTarget&&delta[1]>body.radius))continue;
   const [cx,cy,cz]=axes.map(a=>dot(delta,a)),R=body.radius,style=planetStyle[body.id],ring=body.ringPole,B=ring?R*2.4:R;
   let planetFade=1;
   if(style&&frame&&!row.telescopeTarget){
    const altitude=Math.asin(clamp(-delta[1]/distance,-1,1))/DEG,sunAlt=Math.asin(clamp(-frame.sun[1],-1,1))/DEG;
    const twilight=clamp((-sunAlt+2)/14,0,1);
    planetFade=(1-clamp(atmosphereOpacity,0,1)*(1-twilight*twilight*(3-2*twilight)))*Math.exp(-.12/Math.max(.035,Math.sin(Math.max(0,altitude)*DEG)));
    if(planetFade<.0001)continue;
   }
   // At ordinary camera FOV planets are subpixel objects, not oversized spheres.
   if(style&&cz>0&&B*f/cz*sw/width<1.5){
    const px=(width/2+f*cx/cz)*sw/width-.5,py=(height/2+f*cy/cz)*sh/height-.5;
    const l=Math.max(0,Math.floor(px-2)),r=Math.min(sw-1,Math.ceil(px+2)),t=Math.max(0,Math.floor(py-2)),b=Math.min(sh-1,Math.ceil(py+2));
    if(l>r||t>b)continue;
    const v=planetVisual(body,system[0],view.origin);
    const flux=10**(-.4*v.magnitude),a=opacity*planetFade*(1-Math.exp(-.8*flux*Math.min(64,Math.max(1,(rig.zoom/100)**2))));
    if(a<1/255)continue;
    dirty.push([l,t,r,b]);
    for(let y=t;y<=b;y++)for(let x=l;x<=r;x++){
     const i=y*sw+x,j=i*4,weight=Math.exp(-((x-px)**2+(y-py)**2)/.65),alpha=Math.round(255*a*weight);
     if(!alpha||distance>=depth[i])continue;
     depth[i]=distance;data[j]=style.color[0];data[j+1]=style.color[1];data[j+2]=style.color[2];data[j+3]=alpha;
    }
    continue;
   }
   // Sphere against all four frustum planes, including near-plane crossings.
   if(cz+B<=0||Math.abs(cx)-kx*cz>B*planeX||Math.abs(cy)-ky*cz>B*planeY)continue;
   let left=0,right=sw-1,top=0,bottom=sh-1;
   if(cz>B){
    const bounds=c=>{const v=[(c-B)/(cz-B),(c-B)/(cz+B),(c+B)/(cz-B),(c+B)/(cz+B)];return [Math.min(...v),Math.max(...v)];};
    const [x0,x1]=bounds(cx),[y0,y1]=bounds(cy);
    left=Math.max(0,Math.floor((width/2+f*x0)*sw/width)-1);right=Math.min(sw-1,Math.ceil((width/2+f*x1)*sw/width)+1);
    top=Math.max(0,Math.floor((height/2+f*y0)*sh/height)-1);bottom=Math.min(sh-1,Math.ceil((height/2+f*y1)*sh/height)+1);
   }
   if(left>right||top>bottom)continue;
   dirty.push([left,top,right,bottom]);
   const texture=p.skyPlanetTextures&&(body.id!=="venus"||p.skyVenusRadar)?planetTextures.get(body.id):null;
   const texAxes=texture?(body.id==="moon"?lunarTextureAxes(body,system,frame,seconds):planetTextureAxes(body.id,frame,seconds)):null,texColor=[0,0,0];
   const [bx,by,bz]=delta,r2=R*R,sun=body.id==="sun",earth=body.id==="earth",alpha=Math.round(255*opacity*planetFade),[sx,sy,sz]=system[0].center;
   const blocker=p.systemEclipses&&!sun&&!row.telescopeTarget?system.find(o=>o!==body&&o.id!=="sun"):null,bias=Math.max(.01,R*1e-9);
   for(let y=top;y<=bottom;y++){
    const py=(y+.5)*height/sh-height/2;
    for(let x=left;x<=right;x++){
     const px=(x+.5)*width/sw-width/2,n=Math.hypot(px,py,f)||1;
     const dx=(px*rightAxis[0]+py*downAxis[0]+f*frontAxis[0])/n,dy=(px*rightAxis[1]+py*downAxis[1]+f*frontAxis[1])/n,dz=(px*rightAxis[2]+py*downAxis[2]+f*frontAxis[2])/n;
     if(frame&&!row.telescopeTarget&&dy>0)continue;
     const t=hitScalar(bx,by,bz,dx,dy,dz,r2),i=y*sw+x;
     if(ring){
      const ray=[dx,dy,dz],den=dot(ray,ring),rt=Math.abs(den)>1e-8?dot(delta,ring)/den:Infinity;
      if(rt>0&&rt<t&&rt<depth[i]){
       const rr=norm(sub(mul(ray,rt),delta))/R;
       if(rr>=1.25&&rr<=2.4&&!(rr>1.97&&rr<2.06)){
        const lit=.22+.78*Math.sqrt(Math.abs(dot(unit(sub(system[0].center,body.center)),ring)));
        const stripe=(.72+.28*Math.cos(rr*54)**2)*lit,j=i*4;
        depth[i]=rt;data[j]=Math.round(235*stripe);data[j+1]=Math.round(215*stripe);data[j+2]=Math.round(177*stripe);data[j+3]=alpha;continue;
       }
      }
     }
     if(t>=depth[i])continue;
     const occulting=Number.isFinite(depth[i]);
     depth[i]=t;
     const hx=ox+dx*t,hy=oy+dy*t,hz=oz+dz*t;
     const nx0=hx-body.center[0],ny0=hy-body.center[1],nz0=hz-body.center[2],nn=Math.hypot(nx0,ny0,nz0)||1;
     const nx=nx0/nn,ny=ny0/nn,nz=nz0/nn,j=i*4;
     if(sun){
      const color=solarSurfaceColor(-(nx*dx+ny*dy+nz*dz));
      data[j]=color[0];data[j+1]=color[1];data[j+2]=color[2];
     }else{
      const lx=sx-hx,ly=sy-hy,lz=sz-hz,dist=Math.hypot(lx,ly,lz),ux=lx/dist,uy=ly/dist,uz=lz/dist;
      let light=Math.max(0,nx*ux+ny*uy+nz*uz)*(AU/dist)**2;
      if(blocker&&light>0){
       const cx=blocker.center[0]-(hx+nx*bias),cy=blocker.center[1]-(hy+ny*bias),cz=blocker.center[2]-(hz+nz*bias);
       if(hitScalar(cx,cy,cz,ux,uy,uz,blocker.radius**2)<dist)light=0;
      }
      const uv=texAxes?planetTextureUV([nx,ny,nz],texAxes):null,coverage=uv?samplePlanetTexture(texture,uv[0],uv[1],texColor):0;
      if(!earth&&!style&&daylight>0){
       const moonBase=[180,180,175].map((v,c)=>v*(1-coverage)+texColor[c]*coverage);
       const pixel=moonSkyPixel(light,daylight,occulting,moonBase);
       data[j]=pixel[0];data[j+1]=pixel[1];data[j+2]=pixel[2];data[j+3]=Math.round(alpha*pixel[3]);
       continue;
      }
      const gain=.008+.992*Math.sqrt(clamp(style?Math.max(0,nx*ux+ny*uy+nz*uz):light,0,1));
      const base=style?style.color:earth?[66,140,211]:[180,180,175];
      const band=body.id==="jupiter"?.87+.13*Math.cos(ny*24):body.id==="saturn"?.93+.07*Math.cos(ny*18):1;
      for(let c=0;c<3;c++)data[j+c]=Math.round(gain*(base[c]*band*(1-coverage)+texColor[c]*coverage));
     }
     data[j+3]=alpha;
    }
   }
  }
  // Upload both old and new bounds to erase trails; retain full-size sampling.
  for(const [l,t,r,b] of [...previous,...dirty])g.putImageData(image,0,0,l,t,r-l+1,b-t+1);
  entry.key=key;entry.dirty=dirty;
 }
 if(!entry.dirty.length)return true;
 ctx.save();ctx.globalAlpha=clamp(p.systemOpacity/100,0,1);ctx.globalCompositeOperation="source-over";ctx.drawImage(entry.surface,0,0,w,h);ctx.restore();return true;
}
function incomingRotation(system){
 return rotationForDirection(unit(system[0].center));
}
return Object.freeze({AU,MOON_DISTANCE,DAY,YEAR,MONTH,SIDEREAL_DAY,LUNAR_ORBIT,radii,bodies,clockFrame,calendarBodies,calendarFrame,telescopeAim,heliocentric,planetBodies,planetVisual,planetTextureStatus,downloadPlanetTextures,planetTextureAxes,lunarTextureAxes,planetTextureUV,samplePlanetTexture,rotationForDirection,illuminatedFraction,hit,surfaceLight,solarSurfaceColor,pose,rayFor,paint,moonSkyPixel,incomingRotation});
})();
if(typeof module!=="undefined"&&module.exports)module.exports=TokieCelestial3D;
