/* Stable, illustrative biome classification from climate normals and terrain. */
(function(root,factory){const api=factory();if(typeof module==="object"&&module.exports)module.exports=api;else root.TokieBiomes=api;})(globalThis,()=>{
 "use strict";
 const clamp=x=>Math.max(0,Math.min(1,x)),smooth=(a,b,x)=>{const t=clamp((x-a)/(b-a));return t*t*(3-2*t);};
 const types=Object.freeze({
  desert:{color:[.75,.62,.39],trees:0},grassland:{color:[.43,.53,.24],trees:.13},
  temperate:{color:[.19,.39,.17],trees:1},tropical:{color:[.12,.34,.15],trees:1},
  boreal:{color:[.19,.32,.23],trees:.85},tundra:{color:[.43,.45,.34],trees:.02},
  alpine:{color:[.80,.84,.85],trees:0}
 });
 function classify({temperature,moisture,elevation=0,slope=0}){
  const cold=1-smooth(-5,4,temperature),alpine=Math.max(smooth(1800,3200,elevation)*(1-smooth(2,14,temperature)),smooth(.9,1.8,slope));
  const desert=(1-cold)*(1-smooth(.22,.44,moisture))*smooth(8,22,temperature);
  const forest=smooth(.40,.68,moisture),boreal=(1-smooth(5,13,temperature))*forest;
  const rest=1-alpine,land=rest*(1-cold)*(1-desert),
   weights={alpine, tundra:rest*cold,desert:rest*(1-cold)*desert,
    boreal:land*boreal,grassland:land*(1-boreal)*(1-forest),
    tropical:land*(1-boreal)*forest*smooth(20,26,temperature),
    temperate:land*(1-boreal)*forest*(1-smooth(20,26,temperature))};
  let name="grassland",trees=0,color=[0,0,0];
  for(const [k,v] of Object.entries(weights)){
   if(v>weights[name])name=k;
   trees+=v*types[k].trees;for(let i=0;i<3;i++)color[i]+=v*types[k].color[i];
  }
  return {name,weights,trees,color};
 }
 function climate(z,elevation,soil,vapor,latitude,weatherWeight=65){
  const lat=Math.max(-89.9,Math.min(89.9,latitude-z/111195)),a=Math.abs(lat);
  const temperature=29.5-.12*a-.0045*a*a-.0065*Math.max(0,elevation);
  const t=Math.max(-60,Math.min(60,temperature)),e=Math.min(1000,6.112*Math.exp(17.67*t/(t+243.5)));
  const saturation=621.97*e/(1013.25-e),relative=clamp(vapor/Math.max(1,saturation));
  const ground=clamp((soil-.25)/.5),w=clamp(weatherWeight/100)*.65;
  return {temperature,moisture:clamp(ground*(1-w)+relative*w)};
 }
 return Object.freeze({types,classify,climate});
});
