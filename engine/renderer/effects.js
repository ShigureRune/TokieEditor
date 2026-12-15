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
return Object.freeze({particlePlan,lowerMask,clip});
})();
if(typeof module!=="undefined"&&module.exports)module.exports=TokieRenderEffects;
