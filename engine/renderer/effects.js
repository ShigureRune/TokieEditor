/* Shared deterministic effect planning, used by preview and fixed-frame export. */
const TokieRenderEffects=(()=>{
"use strict";
function particlePlan(active,settings,allowed,api){
 let budget=2400;
 return active.filter(c=>c.kind==="particle"&&allowed(c.particle)).map(c=>({c,p:settings(c)})).filter(({p})=>p.type!=="none"&&p.type!=="fog").reverse().slice(0,6).map(({c,p})=>{
  const cost=api.cost(p.type),n=Math.min(api.particleChainRenderCount(p),Math.floor(budget/cost));budget-=n*cost;
  return {c,p,n};
 });
}
function lowerMask(scopes,layer,api){
 const targets=scopes.filter(x=>x.layer>layer&&x.progress>0);
 if(!targets.length)return null;
 if(targets.some(x=>x.progress>=1))return [];
 const points=[[0,0],[1,0]];
 for(let j=32;j>=0;j--){const x=j/32,y=Math.min(...targets.map(v=>Math.max(0,Math.min(1,api.burnEdge(v.p.seed,x,v.progress)))));points.push([x,Number(y.toFixed(5))]);}
 return points;
}
function clip(ctx,points,w,h){
 if(points===null||points===undefined)return true;
 if(!points.length)return false;
 ctx.beginPath();points.forEach(([x,y],i)=>i?ctx.lineTo(x*w,y*h):ctx.moveTo(x*w,y*h));ctx.closePath();ctx.clip();return true;
}
// Shared per-source alpha, clipping modes and deterministic attached passes.
function drawAttached({ctx,mc,pc,maskCanvas,passCanvas,original,r,pw,ph,px,t,entries,wind,api}){
 const unit=ph/1080;
 const accept=(nx,ny)=>{const x=Math.max(0,Math.min(pw-1,Math.floor(r.x+nx*r.w))),y=Math.max(0,Math.min(ph-1,Math.floor(r.y+ny*r.h)));return original.data[(y*pw+x)*4+3]>8;};
 let budget=1200;
 for(const e of entries){
  const base=api.normalize(e.particle);
  if(e.key==="@burn"&&t>=base.lifetime)continue;
  const config={...e.clip,defaults:api.clipParts(e.type)};
  const p={...api.withSkyWind(base,wind)};
  // Convert 1080p effect sizes to the preview-local drawing scale.
  for(const key of ["size","spread","speed","wind","gravity","depth","turbulence","roam","flameHeight","skyWindX","skyWindY","skyWindZ"])if(typeof p[key]==="number")p[key]*=px/unit;
  if("sourceX" in p){p.sourceX=(r.x+r.w*(base.sourceX/100))/pw*100;p.sourceY=(r.y+r.h*(base.sourceY/100))/ph*100;}
  if("sourceWidth" in p){p.sourceWidth=r.w/unit;p.sourceHeight=r.h/unit;}
  if(e.type==="dissolveBurn"){p.sourceX=(r.x+r.w/2)/pw*100;p.sourceY=(r.y+r.h/2)/ph*100;p.depth=0;if(config.inverse&&config.mode!=="none"){p.sourceWidth=pw/unit;p.sourceHeight=ph/unit;p.sourceX=50;p.sourceY=50;}}
  const parts=Object.keys(config.defaults),cost=api.cost(e.type)*parts.length;
  const count=Math.min(p.count,Math.floor(budget/cost));if(count<1)continue;budget-=count*cost;
  if(parts.some(part=>api.clipEnabled(config,part))){
   const mask=mc.createImageData(pw,ph);mask.data.set(original.data);
   api.expandAlphaMask(mask.data,pw,ph,config.expansion*px,config.feather*px);mc.putImageData(mask,0,0);
  }
  for(const part of parts){
   const originTest=e.type==="dissolveBurn"&&config.inverse&&config.mode!=="none"?(nx,ny)=>{const x=Math.max(0,Math.min(pw-1,Math.floor(nx*pw))),y=Math.max(0,Math.min(ph-1,Math.floor(ny*ph)));return original.data[(y*pw+x)*4+3]<=8;}:accept;
   api.drawAttachedPass(pc,p,t,pw,ph,count,part,originTest);
   if(api.clipEnabled(config,part)){pc.save();pc.globalCompositeOperation=api.clipComposite(config);pc.drawImage(maskCanvas,0,0);pc.restore();}
   ctx.drawImage(passCanvas,0,0);
  }
 }

}
function burnMask(burn,config,time,api){
 if(!burn||!api.burnSourceHidden(config))return null;
 const progress=api.burnProgress(time,burn.duration,burn.stagger);
 return lowerMask([{layer:1,progress,p:{seed:burn.seed}}],0,api);
}
return Object.freeze({particlePlan,lowerMask,clip,drawAttached,burnMask});
})();
if(typeof module!=="undefined"&&module.exports)module.exports=TokieRenderEffects;
