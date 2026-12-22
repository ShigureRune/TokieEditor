/* Deterministic, bounded world-space cumulus volume. Coordinates use legacy Y-down. */
(function(root){
"use strict";
const noiseApi=typeof module==="object"&&module.exports?require("./tokie-volume-fog.js"):root.TokieVolumeFog;
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x)),smooth=x=>{x=clamp(x,0,1);return x*x*(3-2*x);};
const NX=80,NY=56,NZ=64,COUNT=NX*NY*NZ,volumes=new Map(),surfaces=new WeakMap();
const idx=(x,y,z)=>x+NX*(y+NY*z);
function random(seed){let s=seed>>>0;return ()=>{s=(Math.imul(s,1664525)+1013904223)>>>0;return s/4294967296;};}
function lobes(seed,height){
 const rnd=random(seed),balls=[];
 // A common condensation level supports unequal, overlapping rising turrets.
 for(let i=0;i<4;i++)balls.push([.19+i*.205,.15,.39+rnd()*.20,.19+rnd()*.035,.15+rnd()*.045,.27+rnd()*.06]);
 const peakX=.36+rnd()*.22;
 const towers=[[.19,.35,.14],[peakX,.47+height*.25,.22],[.69,.34+height*.18,.18],[.83,.29,.13]];
 for(const [x,top,rx] of towers){
  const z=.36+rnd()*.25,rz=.19+rnd()*.07,cy=top*.56,ry=top*.44;
  balls.push([x,cy,z,rx,ry,rz]);
  for(let j=0;j<6;j++){
   const a=j*Math.PI/3+rnd()*.55,vertical=.15+rnd()*.75,side=Math.sqrt(1-vertical*vertical),s=.38+rnd()*.22;
   balls.push([x+Math.cos(a)*rx*side*.8,cy+ry*vertical*.83,z+Math.sin(a)*rz*side*.8,rx*s,ry*s,rz*s]);
  }
 }
 return balls;
}
function sample(grid,x,y,z){
 if(x<0||x>1||y<0||y>1||z<0||z>1)return 0;
 const ax=x*(NX-1),ay=y*(NY-1),az=z*(NZ-1),ix=Math.min(NX-2,Math.floor(ax)),iy=Math.min(NY-2,Math.floor(ay)),iz=Math.min(NZ-2,Math.floor(az));
 const u=ax-ix,v=ay-iy,w=az-iz,i=idx(ix,iy,iz),dy=NX,dz=NX*NY;
 const a=(grid[i]*(1-u)+grid[i+1]*u)*(1-v)+(grid[i+dy]*(1-u)+grid[i+dy+1]*u)*v;
 const b=(grid[i+dz]*(1-u)+grid[i+dz+1]*u)*(1-v)+(grid[i+dz+dy]*(1-u)+grid[i+dz+dy+1]*u)*v;
 return a*(1-w)+b*w;
}
function densityGrid(seed,detail,height){
 const balls=lobes(seed,height),grid=new Float32Array(COUNT),noise=noiseApi.noise;
 for(let z=1;z<NZ-1;z++)for(let y=1;y<NY-1;y++)for(let x=1;x<NX-1;x++){
  const u=x/(NX-1),v=y/(NY-1),w=z/(NZ-1);let shape=-10;
  for(const [a,b,c,rx,ry,rz] of balls){
   const dx=(u-a)/rx,dy=(v-b)/ry,dz=(w-c)/rz;
   shape=Math.max(shape,1-Math.sqrt(dx*dx+dy*dy+dz*dz));
  }
  if(shape<-.5)continue;
  const n=noise(u*8,v*6,w*7,seed)*.51+noise(u*17+9,v*13,w*15,seed)*.27+noise(u*35,v*27+4,w*31,seed)*.15+noise(u*63+4,v*49,w*55,seed)*.07;
  const d=smooth((shape+(n-.5)*(.30+detail*1.15)+.045)/.11)*smooth(v/.045)*smooth((1-v)/.045);
  grid[idx(x,y,z)]=d*smooth(u/.035)*smooth((1-u)/.035)*smooth(w/.035)*smooth((1-w)/.035);
 }
 return grid;
}
function exitDistance(x,y,z,dx,dy,dz){
 let t=Infinity;
 for(const [p,d] of [[x,dx],[y,dy],[z,dz]])if(d>1e-15)t=Math.min(t,(1-p)/d);else if(d< -1e-15)t=Math.min(t,-p/d);
 return Math.max(0,t);
}
function volume(p,sun){
 const width=p.skyCloudWidth,depth=p.skyCloudDepth,height=p.skyCloudThickness,density=p.skyCloudDensity/65;
 const key=JSON.stringify([p.skyCloudSeed,p.skyCloudDetail,p.skyCloudHeight,width,height,depth,density,sun]);
 if(volumes.has(key)){const v=volumes.get(key);volumes.delete(key);volumes.set(key,v);return v;}
 const grid=densityGrid(p.skyCloudSeed,p.skyCloudDetail/100,p.skyCloudHeight/100),light=new Float32Array(COUNT);
 // The march parameter is in cloud-height units, so extinction scales with size.
 const dx=sun[0]*height/width,dy=-sun[1],dz=sun[2]*height/depth;
 for(let z=0;z<NZ;z++)for(let y=0;y<NY;y++)for(let x=0;x<NX;x++){
  const i=idx(x,y,z);if(grid[i]===0){light[i]=1;continue;}
  const u=x/(NX-1),v=y/(NY-1),w=z/(NZ-1),end=exitDistance(u,v,w,dx,dy,dz),step=end/8;let tau=0;
  for(let k=0;k<8;k++){const t=(k+.5)*step;tau+=sample(grid,u+dx*t,v+dy*t,w+dz*t)*step;}
  light[i]=Math.exp(-tau*3.8*density);
 }
 const value={grid,light};volumes.set(key,value);if(volumes.size>6)volumes.delete(volumes.keys().next().value);return value;
}
function intersect(o,d,lo,hi){
 let a=0,b=Infinity;
 for(let i=0;i<3;i++){
  if(Math.abs(d[i])<1e-12){if(o[i]<lo[i]||o[i]>hi[i])return null;continue;}
  const x=(lo[i]-o[i])/d[i],y=(hi[i]-o[i])/d[i];a=Math.max(a,Math.min(x,y));b=Math.min(b,Math.max(x,y));if(b<=a)return null;
 }
 return [a,b];
}
function bounds(p,time){
 const x=p.skyCloudX+p.skyCloudWind*100*time,z=p.skyCloudZ,base=p.skyCloudBase;
 return {lo:[x-p.skyCloudWidth/2,-base-p.skyCloudThickness,z-p.skyCloudDepth/2],hi:[x+p.skyCloudWidth/2,-base,z+p.skyCloudDepth/2]};
}
function screenBounds(box,origin,basis,f,width,height,w,h){
 let minX=Infinity,minY=Infinity,maxX=-Infinity,maxY=-Infinity,front=0;
 for(let i=0;i<8;i++){
  const p=origin.map((v,k)=>(i&(1<<k)?box.hi[k]:box.lo[k])-v);
  const q=[0,1,2].map(k=>basis[0][k]*p[0]+basis[1][k]*p[1]+basis[2][k]*p[2]);
  if(q[2]<=1e-6)continue;front++;
  const scale=f/q[2],x=(width/2+scale*q[0])*w/width,y=(height/2+scale*q[1])*h/height;
  minX=Math.min(minX,x);maxX=Math.max(maxX,x);minY=Math.min(minY,y);maxY=Math.max(maxY,y);
 }
 if(!front)return null;if(front<8)return [0,0,w,h];
 const rect=[clamp(Math.floor(minX)-2,0,w),clamp(Math.floor(minY)-2,0,h),clamp(Math.ceil(maxX)+2,0,w),clamp(Math.ceil(maxY)+2,0,h)];
 return rect[0]<rect[2]&&rect[1]<rect[3]?rect:null;
}
function raster(p,time,origin,basis,f,width,height,w,h,sun,fade=1){
 const out=new Uint8ClampedArray(w*h*4);if(p.skyCloudDensity<=0||fade<=0)return out;
 const box=bounds(p,time),rect=screenBounds(box,origin,basis,f,width,height,w,h);if(!rect)return out;
 const {lo,hi}=box,size=hi.map((v,i)=>v-lo[i]),v=volume(p,sun),density=p.skyCloudDensity/65;
 const phase=time*p.skyCloudSpeed*.012,amp=Math.sin(phase)*.014,amp2=Math.sin(phase*.73)*.012;
 const sunset=p.skyCloudSunset/100,tint=[1,1-.30*sunset,1-.55*sunset];
 for(let py=rect[1];py<rect[3];py++)for(let px=rect[0];px<rect[2];px++){
  const sx=(px+.5)*width/w-width/2,sy=(py+.5)*height/h-height/2,a=sx/f,b=sy/f,n=Math.hypot(a,b,1);
  const d=[0,1,2].map(i=>(a*basis[i][0]+b*basis[i][1]+basis[i][2])/n),hit=intersect(origin,d,lo,hi);if(!hit)continue;
  const step=(hit[1]-hit[0])/40,dt=step/size[1];let trans=1,r=0,g=0,bl=0;
  for(let k=0;k<40&&trans>.012;k++){
   const t=hit[0]+(k+.5)*step,x=(origin[0]+d[0]*t-lo[0])/size[0],y=(hi[1]-(origin[1]+d[1]*t))/size[1],z=(origin[2]+d[2]*t-lo[2])/size[2];
   const u=x+amp*Math.sin(y*9+z*5),q=z+amp2*Math.sin(x*8+y*6);
   const rho=sample(v.grid,u,y,q);if(rho<.001)continue;
   const alpha=1-Math.exp(-rho*dt*3.8*density),lit=sample(v.light,u,y,q),weight=trans*alpha;
   const direct=.09+.91*lit,ambient=.075+.075*y;
   r+=weight*(ambient+direct*tint[0]*.82);g+=weight*(ambient+direct*tint[1]*.82);bl+=weight*(ambient+direct*tint[2]*.82);trans*=1-alpha;
  }
  const alpha=1-trans;if(alpha<.001)continue;const i=(py*w+px)*4;
  out[i]=255*Math.sqrt(clamp(r/alpha,0,1));out[i+1]=255*Math.sqrt(clamp(g/alpha,0,1));out[i+2]=255*Math.sqrt(clamp(bl/alpha,0,1));out[i+3]=255*alpha*clamp(fade,0,1);
 }
 return out;
}
function paint(canvas,ctx,rows,cameraFor,basisFor,width,height,w,h,sunFor){
 if(!rows.length)return false;
 let cached=surfaces.get(canvas);
 const rw=Math.max(1,Math.round(w*Math.min(1,800/Math.max(w,h)))),rh=Math.max(1,Math.round(h*Math.min(1,800/Math.max(w,h))));
 if(!cached){cached={surface:canvas.ownerDocument.createElement("canvas")};surfaces.set(canvas,cached);}
 const surface=cached.surface;
 if(surface.width!==rw||surface.height!==rh){surface.width=rw;surface.height=rh;}
 const g=surface.getContext("2d");if(!g)return false;
 const ordered=rows.map(row=>{const rig=cameraFor(row),p=row.item.props,t=row.time||0,b=bounds(p,t);return {row,rig,p,t,b,dist:Math.hypot(...b.lo.map((v,i)=>(v+b.hi[i])/2-[rig.x,-rig.y,rig.z][i]))};}).sort((a,b)=>b.dist-a.dist||a.row.id-b.row.id);
 let painted=false;
 for(const {row,rig,p,t} of ordered){
  const basis=basisFor(rig).map(b=>[b.x,b.y,b.distance]),f=height/(2*Math.tan(rig.fov*Math.PI/360))*rig.zoom/100;
  const elev=p.skyCloudSun/100*Math.PI/2,raw=sunFor(row)||[Math.cos(elev)*.7071,-Math.sin(elev),Math.cos(elev)*.7071],len=Math.hypot(...raw)||1,sun=raw.map(v=>v/len);
  // Sky layers use the same perspective ray convention as the atmosphere and celestial disks.
  const origin=[rig.x,-rig.y,rig.z],fade=row.envFade??1,key=JSON.stringify([p,t,origin,basis,f,width,height,rw,rh,sun,fade]);
  if(cached.key!==key){const pixels=g.createImageData(rw,rh);pixels.data.set(raster(p,t,origin,basis,f,width,height,rw,rh,sun,fade));g.putImageData(pixels,0,0);cached.key=key;}
  ctx.save();ctx.globalCompositeOperation="source-over";ctx.imageSmoothingEnabled=true;ctx.drawImage(surface,0,0,w,h);ctx.restore();painted=true;
 }
 return painted;
}
const api={sample,densityGrid,bounds,intersect,raster,paint};if(typeof module==="object"&&module.exports)module.exports=api;else root.TokieCumulus=api;
})(globalThis);
