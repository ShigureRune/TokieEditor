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
 const system=calendarBodies(jd).map(b=>{const [x,y,z]=b.center;return {...b,center:local([x,y*ce-z*se,y*se+z*ce])};});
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
function shade(body,normal,light,ray){
 if(body.id==="sun"){const limb=.65+.35*Math.max(0,-dot(normal,ray));return [255,Math.round(245*limb),Math.round(195*limb)];}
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
function moonSkyPixel(light,daylight,occulting=false){
 const lit=Math.sqrt(clamp(light,0,1)),night=.008+.992*lit;
 const day=occulting?0:clamp(daylight,0,1),alpha=1-day+day*lit;
 const channels=[180,180,175],pale=[244,246,249];
 return [...channels.map((v,k)=>Math.round(((1-day)*v*night+day*lit*pale[k])/Math.max(alpha,1e-8))),alpha];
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
 const scale=Math.min(1,800/Math.max(width,height)),sw=Math.max(1,Math.round(width*scale)),sh=Math.max(1,Math.round(height*scale));
 const key=JSON.stringify([sw,sh,width,height,f,basis,frame?0:rig.x,frame?0:rig.y,frame?0:rig.z,p.systemView,p.systemPhase,p.systemDay,p.systemEclipses,seconds,!!frame,row.clockVisibility,row.clockCalendar,daylight]);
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
   const opacity=frame?(row.clockVisibility?.[body.id]??(body.id==="earth"?0:1)):1;
   if(opacity<=0)continue;
   const delta=sub(body.center,view.origin),distance=norm(delta);
   if(distance<=body.radius||(frame&&delta[1]>body.radius))continue;
   const [cx,cy,cz]=axes.map(a=>dot(delta,a)),R=body.radius;
   // Sphere against all four frustum planes, including near-plane crossings.
   if(cz+R<=0||Math.abs(cx)-kx*cz>R*planeX||Math.abs(cy)-ky*cz>R*planeY)continue;
   let left=0,right=sw-1,top=0,bottom=sh-1;
   if(cz>R){
    const bounds=c=>{const v=[(c-R)/(cz-R),(c-R)/(cz+R),(c+R)/(cz-R),(c+R)/(cz+R)];return [Math.min(...v),Math.max(...v)];};
    const [x0,x1]=bounds(cx),[y0,y1]=bounds(cy);
    left=Math.max(0,Math.floor((width/2+f*x0)*sw/width)-1);right=Math.min(sw-1,Math.ceil((width/2+f*x1)*sw/width)+1);
    top=Math.max(0,Math.floor((height/2+f*y0)*sh/height)-1);bottom=Math.min(sh-1,Math.ceil((height/2+f*y1)*sh/height)+1);
   }
   if(left>right||top>bottom)continue;
   dirty.push([left,top,right,bottom]);
   const [bx,by,bz]=delta,r2=R*R,sun=body.id==="sun",earth=body.id==="earth",alpha=Math.round(255*opacity),[sx,sy,sz]=system[0].center;
   const blocker=p.systemEclipses&&!sun?system.find(o=>o!==body&&o.id!=="sun"):null,bias=Math.max(.01,R*1e-9);
   for(let y=top;y<=bottom;y++){
    const py=(y+.5)*height/sh-height/2;
    for(let x=left;x<=right;x++){
     const px=(x+.5)*width/sw-width/2,n=Math.hypot(px,py,f)||1;
     const dx=(px*rightAxis[0]+py*downAxis[0]+f*frontAxis[0])/n,dy=(px*rightAxis[1]+py*downAxis[1]+f*frontAxis[1])/n,dz=(px*rightAxis[2]+py*downAxis[2]+f*frontAxis[2])/n;
     if(frame&&dy>0)continue;
     const t=hitScalar(bx,by,bz,dx,dy,dz,r2),i=y*sw+x;
     if(t>=depth[i])continue;
     const occulting=Number.isFinite(depth[i]);
     depth[i]=t;
     const hx=ox+dx*t,hy=oy+dy*t,hz=oz+dz*t;
     const nx0=hx-body.center[0],ny0=hy-body.center[1],nz0=hz-body.center[2],nn=Math.hypot(nx0,ny0,nz0)||1;
     const nx=nx0/nn,ny=ny0/nn,nz=nz0/nn,j=i*4;
     if(sun){
      const limb=.65+.35*Math.max(0,-(nx*dx+ny*dy+nz*dz));
      data[j]=255;data[j+1]=Math.round(245*limb);data[j+2]=Math.round(195*limb);
     }else{
      const lx=sx-hx,ly=sy-hy,lz=sz-hz,dist=Math.hypot(lx,ly,lz),ux=lx/dist,uy=ly/dist,uz=lz/dist;
      let light=Math.max(0,nx*ux+ny*uy+nz*uz)*(AU/dist)**2;
      if(blocker&&light>0){
       const cx=blocker.center[0]-(hx+nx*bias),cy=blocker.center[1]-(hy+ny*bias),cz=blocker.center[2]-(hz+nz*bias);
       if(hitScalar(cx,cy,cz,ux,uy,uz,blocker.radius**2)<dist)light=0;
      }
      if(!earth&&daylight>0){
       const pixel=moonSkyPixel(light,daylight,occulting);
       data[j]=pixel[0];data[j+1]=pixel[1];data[j+2]=pixel[2];data[j+3]=Math.round(alpha*pixel[3]);
       continue;
      }
      const gain=.008+.992*Math.sqrt(clamp(light,0,1));
      data[j]=Math.round((earth?66:180)*gain);data[j+1]=Math.round((earth?140:180)*gain);data[j+2]=Math.round((earth?211:175)*gain);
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
return Object.freeze({AU,MOON_DISTANCE,DAY,YEAR,MONTH,SIDEREAL_DAY,LUNAR_ORBIT,radii,bodies,clockFrame,calendarBodies,calendarFrame,rotationForDirection,illuminatedFraction,hit,surfaceLight,pose,rayFor,paint,moonSkyPixel,incomingRotation});
})();
if(typeof module!=="undefined"&&module.exports)module.exports=TokieCelestial3D;
