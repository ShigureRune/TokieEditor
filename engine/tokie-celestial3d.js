/* Earth-centred, metre-scale analytic spheres. Mean circular orbits, not ephemerides.
   NASA/JPL: https://ssd.jpl.nasa.gov/astro_par.html
   https://nssdc.gsfc.nasa.gov/planetary/factsheet/moonfact.html
   https://nssdc.gsfc.nasa.gov/planetary/factsheet/sunfact.html */
const TokieCelestial3D=(()=>{
"use strict";
const AU=149597870700,MOON_DISTANCE=384400000,DAY=86400,TAU=2*Math.PI,YEAR=365.25636,MONTH=29.53059,INC=5.145*Math.PI/180;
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
const cache=new WeakMap();
function paint(canvas,ctx,row,rig,basis,width,height,w,h){
 const p=row.item.props,seconds=row.systemSeconds??0,system=bodies(seconds,p.systemPhase,p.systemDay),view=pose(system,p.systemView,rig);
 const f=height/(2*Math.tan(rig.fov*Math.PI/360))*rig.zoom/100;
 const scale=Math.min(1,800/Math.max(width,height)),sw=Math.max(1,Math.round(width*scale)),sh=Math.max(1,Math.round(height*scale));
 const key=JSON.stringify([sw,sh,width,height,f,basis,rig.x,rig.y,rig.z,p.systemView,p.systemPhase,p.systemDay,p.systemEclipses,seconds]);
 let entry=cache.get(canvas);
 if(!entry||entry.key!==key){
  const surface=entry?.surface||canvas.ownerDocument.createElement("canvas");surface.width=sw;surface.height=sh;
  const g=surface.getContext("2d");if(!g)return false;
  const image=g.createImageData(sw,sh),depth=new Float64Array(sw*sh);depth.fill(Infinity);
  const axes=[rayFor(basis,1,0,0,view.transform),rayFor(basis,0,1,0,view.transform),rayFor(basis,0,0,1,view.transform)];
  for(const body of system){
   const delta=sub(body.center,view.origin),distance=norm(delta);
   if(distance<=body.radius)continue;
   const [cx,cy,cz]=axes.map(a=>dot(delta,a)),R=body.radius;
   if(cz+R<=0)continue;
   let left=0,right=sw-1,top=0,bottom=sh-1;
   if(cz>R){
    const bounds=c=>{const v=[(c-R)/(cz-R),(c-R)/(cz+R),(c+R)/(cz-R),(c+R)/(cz+R)];return [Math.min(...v),Math.max(...v)];};
    const [x0,x1]=bounds(cx),[y0,y1]=bounds(cy);
    left=Math.max(0,Math.floor((width/2+f*x0)*sw/width)-1);right=Math.min(sw-1,Math.ceil((width/2+f*x1)*sw/width)+1);
    top=Math.max(0,Math.floor((height/2+f*y0)*sh/height)-1);bottom=Math.min(sh-1,Math.ceil((height/2+f*y1)*sh/height)+1);
   }
   for(let y=top;y<=bottom;y++)for(let x=left;x<=right;x++){
    const ray=rayFor(basis,(x+.5)*width/sw-width/2,(y+.5)*height/sh-height/2,f,view.transform),t=hit(view.origin,ray,body),i=y*sw+x;
    if(t===null||t>=depth[i])continue;
    depth[i]=t;const point=add(view.origin,mul(ray,t)),normal=unit(sub(point,body.center)),rgb=shade(body,normal,surfaceLight(point,normal,body,system,p.systemEclipses),ray);
    image.data.set([rgb[0],rgb[1],rgb[2],255],i*4);
   }
  }
  g.putImageData(image,0,0);entry={key,surface};cache.set(canvas,entry);
 }
 ctx.save();ctx.globalAlpha=clamp(p.systemOpacity/100,0,1);ctx.globalCompositeOperation="source-over";ctx.drawImage(entry.surface,0,0,w,h);ctx.restore();return true;
}
function incomingRotation(system){
 const v=mul(unit(system[0].center),-1);
 return {rotationX:Math.acos(clamp(v[1],-1,1))*180/Math.PI,rotationY:Math.atan2(v[0],v[2])*180/Math.PI,rotationZ:0};
}
return Object.freeze({AU,MOON_DISTANCE,DAY,YEAR,MONTH,radii,bodies,illuminatedFraction,hit,surfaceLight,pose,rayFor,paint,incomingRotation});
})();
if(typeof module!=="undefined"&&module.exports)module.exports=TokieCelestial3D;
