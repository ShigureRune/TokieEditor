/* World-space heterogeneous fog. CPU ray integration for a bounded preview.
   Sky light is supplied once per volume; scattering uses a bounded angular phase.
   Overlay compositing does not yet consume scene depth or light shadow maps. */
(function(root){
"use strict";
function cloudRenderer(){
 return typeof module==="object"&&module.exports?require("./tokie-cumulus.js"):globalThis.TokieCumulus;
}
const clamp=(n,a,b)=>Math.max(a,Math.min(b,n)),lerp=(a,b,t)=>a+(b-a)*t,smooth=t=>t*t*(3-2*t);
const qualities={1:[96,12],2:[160,24],3:[240,40]},MAX_VOLUMES=4;
const cache=new WeakMap();
function hash(x,y,z,seed){
 let h=(Math.imul(x,0x9e3779b1)^Math.imul(y,0x85ebca6b)^Math.imul(z,0xc2b2ae35)^seed)>>>0;
 h=Math.imul(h^(h>>>16),0x7feb352d);h=Math.imul(h^(h>>>15),0x846ca68b);return ((h^(h>>>16))>>>0)/4294967295;
}
function noise(x,y,z,seed){
 const i=Math.floor(x),j=Math.floor(y),k=Math.floor(z),a=smooth(x-i),b=smooth(y-j),c=smooth(z-k);
 const h0=lerp(lerp(hash(i,j,k,seed),hash(i+1,j,k,seed),a),lerp(hash(i,j+1,k,seed),hash(i+1,j+1,k,seed),a),b);
 const h1=lerp(lerp(hash(i,j,k+1,seed),hash(i+1,j,k+1,seed),a),lerp(hash(i,j+1,k+1,seed),hash(i+1,j+1,k+1,seed),a),b);
 return lerp(h0,h1,c);
}
function prepare(row,rig){
 const p=row.volume,center=[p.fogX,p.fogY,p.fogZ],half=[p.fogWidth/2,p.fogHeight/2,p.fogDepth/2],t=row.time||0;
 const origin=[rig.x,rig.y,rig.z],angles=[rig.rotationX,rig.rotationY,rig.rotationZ].map(v=>(v%360)*Math.PI/180);
 const [x,y,z]=angles,cx=Math.cos(x),sx=Math.sin(x),cy=Math.cos(y),sy=Math.sin(y),cz=Math.cos(z),sz=Math.sin(z);
 // Three.js camera Euler order ZYX: world = Rz * Ry * Rx * local.
 const rotate=(a,b,c)=>{const b1=b*cx-c*sx,c1=b*sx+c*cx,a2=a*cy+c1*sy,c2=-a*sy+c1*cy;return [a2*cz-b1*sz,a2*sz+b1*cz,c2];};
 return {p,center,half,min:center.map((v,i)=>v-half[i]),max:center.map((v,i)=>v+half[i]),wind:[p.fogWindX*t,p.fogWindY*t,p.fogWindZ*t],seed:p.fogSeed>>>0,
  strength:row.item.props.intensity/450/2000, color:[1,3,5].map(i=>parseInt(row.item.props.color.slice(i,i+2),16)),
  cloudShadow:row.cloudShadows?.length?cloudRenderer().shadowSampler(row.cloudShadows):null,
  illumination:row.skyIllumination||null,tubes:row.tubeIllumination||[],origin,rotate,forward:rotate(0,0,-1),rig,steps:qualities[p.fogQuality]?.[1]||24};
}
function ray(v,u,w,projectWidth,projectHeight){
 const r=v.rig,zoom=r.zoom/100;
 if(r.projection==="orthographic"){
  const offset=v.rotate((u-.5)*projectWidth/zoom,(.5-w)*projectHeight/zoom,0);
  return {origin:v.origin.map((x,i)=>x+offset[i]),direction:v.forward,near:r.near,far:r.far};
 }
 const span=Math.tan(r.fov*Math.PI/360)/zoom,a=(2*u-1)*span*projectWidth/projectHeight,b=(1-2*w)*span,n=Math.hypot(a,b,1);
 return {origin:v.origin,direction:v.rotate(a/n,b/n,-1/n),near:r.near*n,far:r.far*n};
}
function intersect(origin,direction,min,max,near=0,far=Infinity){
 let lo=near,hi=far;
 for(let i=0;i<3;i++){
  const o=origin[i],d=direction[i];
  if(Math.abs(d)<1e-10){if(o<min[i]||o>max[i])return null;continue;}
  const a=(min[i]-o)/d,b=(max[i]-o)/d;lo=Math.max(lo,Math.min(a,b));hi=Math.min(hi,Math.max(a,b));
  if(hi<=lo)return null;
 }
 return [lo,hi];
}
function density(v,x,y,z){
 const {p,center,half,wind,seed}=v;
 const a=Math.abs(x-center[0])/half[0],b=Math.abs(y-center[1])/half[1],c=Math.abs(z-center[2])/half[2],edge=Math.max(a,b,c);
 if(edge>=1)return 0;
 const fade=p.fogEdge>0?smooth(clamp((1-edge)/(p.fogEdge/50),0,1)):1;
 if(!p.fogNoise)return fade;
 const s=p.fogNoiseScale,nx=(x-wind[0])/s,ny=(y-wind[1])/s,nz=(z-wind[2])/s;
 const n=.72*noise(nx,ny,nz,seed)+.28*noise(nx*2.03+17,ny*2.03-9,nz*2.03+31,seed^0x5bd1e995);
 // Preserve nonnegative density and provide strong variations at 100%.
 const field=smooth(clamp((n-.15)/.7,0,1))*2;
 return fade*lerp(1,field,p.fogNoise/100);
}
// Bounded line-segment distance approximation; independent of the emitter visibility.
function tubeGain(l,x,y,z){
 const dx=x-l.origin[0],dy=y-l.origin[1],dz=z-l.origin[2];
 const u=clamp(dx*l.axis[0]+dy*l.axis[1]+dz*l.axis[2],-l.halfLength,l.halfLength);
 const dist=Math.hypot(dx-u*l.axis[0],dy-u*l.axis[1],dz-u*l.axis[2]);
 return dist>=l.range?0:l.gain*Math.pow(1-dist/l.range,l.falloff);
}
function integrate(v,r,steps=v.steps,scatter=null){
 const bounds=intersect(r.origin,r.direction,v.min,v.max,r.near,r.far);
 if(!bounds||v.strength<=0)return 0;
 const [a,b]=bounds,step=(b-a)/steps;let optical=0;
 for(let i=0;i<steps;i++){
  const t=a+(i+.5)*step;
  const x=r.origin[0]+r.direction[0]*t,y=r.origin[1]+r.direction[1]*t,z=r.origin[2]+r.direction[2]*t;
  const delta=density(v,x,y,z)*step*v.strength;
  if(scatter&&delta>0){
   const weight=Math.exp(-optical)*(-Math.expm1(-delta));
   if(v.cloudShadow&&v.illumination){
    const point=[x,-y,z];
    for(const l of v.illumination.direct){
     const direction=[l.direction[0],-l.direction[1],l.direction[2]];
     const transmission=v.cloudShadow(point,direction);
     const mu=clamp(r.direction.reduce((sum,d,k)=>sum+d*l.direction[k],0),-1,1);
     const phase=Math.min(4,(1-.65**2)/Math.pow(1+.65**2-2*.65*mu,1.5));
     for(let k=0;k<3;k++)scatter[k]+=weight*l.color[k]*phase*.5*transmission;
    }
   }
   for(const l of v.tubes){
    const g=tubeGain(l,x,y,z)*weight;
    for(let k=0;k<3;k++)scatter[k]+=g*l.color[k];
   }
  }
  optical+=delta;
  if(optical>=16)return 1;
 }
 return -Math.expm1(-optical);
}
// Relative Henyey-Greenstein phase (isotropic = 1); cap the forward lobe
// for the low-resolution preview. Work per ray, never per density sample.
function scatterColor(v,direction){
 const light=v.illumination;if(!light)return v.color;
 const energy=light.ambient.slice(),g=.65;
 for(const l of light.direct){
  const cos=clamp(direction[0]*l.direction[0]+direction[1]*l.direction[1]+direction[2]*l.direction[2],-1,1);
  const phase=Math.min(4,(1-g*g)/Math.pow(1+g*g-2*g*cos,1.5));
  for(let k=0;k<3;k++)energy[k]+=l.color[k]*phase*.5;
 }
 return v.color.map((c,k)=>clamp(c*Math.pow(Math.max(0,energy[k]),1/2.2),0,255));
}
// Premultiplied source-over, in the timeline's existing order. No shared depth yet.
function raster(volumes,width,height,projectWidth,projectHeight){
 const out=new Uint8ClampedArray(width*height*4);
 for(let y=0;y<height;y++)for(let x=0;x<width;x++){
  let alpha=0,r=0,g=0,b=0;
  for(const v of volumes){
   const view=ray(v,(x+.5)/width,(y+.5)/height,projectWidth,projectHeight),scatter=v.tubes?.length||v.cloudShadow?[0,0,0]:null,a=integrate(v,view,v.steps,scatter),k=1-a;
   if(a<=0)continue;
   let color=scatterColor(v,view.direction);
   if(v.cloudShadow&&v.illumination){
    color=v.color.map((c,i)=>clamp(c*Math.pow(Math.max(0,v.illumination.ambient[i]+scatter[i]/a),1/2.2),0,255));
    for(let i=0;i<3;i++)scatter[i]=0;
   }
   // Visual radiance approximation: bounded screen blend, preserving optical alpha.
   if(scatter)color=color.map((c,i)=>c+(255-c)*(-Math.expm1(-Math.max(0,scatter[i]/a))));
   r=r*k+color[0]*a;g=g*k+color[1]*a;b=b*k+color[2]*a;alpha=alpha*k+a;
  }
  const i=(y*width+x)*4;if(alpha>0){out[i]=r/alpha;out[i+1]=g/alpha;out[i+2]=b/alpha;out[i+3]=alpha*255;}
 }
 return out;
}
function paint(canvas,rows,rigFor,projectWidth,projectHeight){
 const all=rows.filter(r=>r.volume),chosen=all.slice(-MAX_VOLUMES);
 if(!chosen.length){
  // The export target is reused across frames, unlike a removed DOM veil.
  // Clear old pixels even when callers retain the canvas.
  cache.delete(canvas);
  const ctx=canvas.getContext("2d");
  if(ctx){ctx.save();try{ctx.setTransform(1,0,0,1,0,0);ctx.clearRect(0,0,canvas.width,canvas.height);}finally{ctx.restore();}}
  return false;
 }
 const pairs=chosen.map(row=>[row,rigFor(row)]);
 const signature=JSON.stringify([projectWidth,projectHeight,pairs]);
 const q=Math.max(...chosen.map(r=>r.volume.fogQuality)),edge=qualities[q]?.[0]||160,ratio=Math.min(1,edge/Math.max(projectWidth,projectHeight)/Math.sqrt(chosen.length));
 const w=Math.max(1,Math.round(projectWidth*ratio)),h=Math.max(1,Math.round(projectHeight*ratio));
 if(cache.get(canvas)===signature&&canvas.width===w&&canvas.height===h)return true;
 if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h;}
 const ctx=canvas.getContext("2d");if(!ctx)throw Error("3D霧のCanvasを初期化できません。");
 const pixels=ctx.createImageData(w,h);pixels.data.set(raster(pairs.map(([row,rig])=>prepare(row,rig)),w,h,projectWidth,projectHeight));ctx.putImageData(pixels,0,0);
 cache.set(canvas,signature);return true;
}
const api={tubeGain,hash,noise,prepare,ray,intersect,density,integrate,scatterColor,raster,paint,MAX_VOLUMES};if(typeof module==="object"&&module.exports)module.exports=api;else root.TokieVolumeFog=api;
})(globalThis);
