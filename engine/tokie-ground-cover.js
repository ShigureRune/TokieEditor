/* Deterministic, camera-local grass geometry on the terrain's triangle surface. */
(function(root,factory){
 const api=factory(typeof module==="object"&&module.exports?require("./tokie-biomes.js"):root.TokieBiomes);
 if(typeof module==="object"&&module.exports)module.exports=api;else root.TokieGroundCover=api;
})(globalThis,biomes=>{
 "use strict";
 const clamp=x=>Math.max(0,Math.min(1,x)),smooth=(a,b,x)=>{const t=clamp((x-a)/(b-a));return t*t*(3-2*t);};
 function hash(x,z,seed){
  let h=Math.imul(x|0,374761393)^Math.imul(z|0,668265263)^(seed|0);
  h=Math.imul(h^(h>>>13),1274126177);return ((h^(h>>>16))>>>0)/4294967296;
 }
 function noise(x,z,seed){
  const i=Math.floor(x),j=Math.floor(z),u=smooth(0,1,x-i),v=smooth(0,1,z-j);
  const a=hash(i,j,seed),b=hash(i+1,j,seed),c=hash(i,j+1,seed),d=hash(i+1,j+1,seed);
  return (a+(b-a)*u)*(1-v)+(c+(d-c)*u)*v;
 }
 const linear=x=>x<=.04045?x/12.92:Math.pow((x+.055)/1.055,2.4);
 function buildGrass(world,p,cx,cz,origin){
  const positions=[],normals=[],colors=[],tips=[],indices=[];
  if(!p.worldGrass||!p.worldGrassDensity)return {positions,normals,colors,tips,indices};
  const step=world.tileSize(p)/p.worldResolution,heights=new Map(),spacing=45,radius=3000;
  function height(i,j){
   const key=i+","+j;if(!heights.has(key))heights.set(key,world.surface(i*step,j*step,p).height);
   return heights.get(key);
  }
  function ground(x,z){
   const i=Math.floor(x/step),j=Math.floor(z/step),u=x/step-i,v=z/step-j;
   const a=height(i,j),b=height(i+1,j),c=height(i,j+1),d=height(i+1,j+1);
   return u+v<=1?a*(1-u-v)+b*u+c*v:d*(u+v-1)+c*(1-u)+b*(1-v);
  }
  const x0=Math.floor((cx-radius)/spacing),x1=Math.ceil((cx+radius)/spacing);
  const z0=Math.floor((cz-radius)/spacing),z1=Math.ceil((cz+radius)/spacing);
  for(let j=z0;j<=z1;j++)for(let i=x0;i<=x1;i++){
   const x=(i+.15+.7*hash(i,j,p.seed^13))*spacing,z=(j+.15+.7*hash(i,j,p.seed^27))*spacing;
   if(Math.hypot(x-cx,z-cz)>radius)continue;
   const s=world.surface(x,z,p);
   if(s.water||s.bed<=.008)continue;
   const b=s.biomeClimate?biomes.classify({...s.biomeClimate,elevation:s.height/100}):null;
   const cover=b?b.weights.grassland+.42*(b.weights.temperate+b.weights.tropical+b.weights.boreal)+.12*b.weights.tundra:1;
   const patch=noise(x/340,z/340,p.seed^31)*.7+noise(x/110,z/110,p.seed^81)*.3;
   if(hash(i,j,p.seed^99)>p.worldGrassDensity/100*cover*smooth(.008,.038,s.bed)*(.25+patch*1.25))continue;
   const floor=ground(x,z),slope=Math.hypot(ground(x+50,z)-floor,ground(x,z+50)-floor)/50;
   if(hash(i,j,p.seed^117)<smooth(.45,1.2,slope))continue;
   const y=floor-.35,rootDry=clamp(p.worldGrassDry/100+(1-(s.biomeClimate?.moisture??s.moisture))*.3);
   const dry=clamp(rootDry+(hash(i,j,p.seed^47)-.5)*.3);
   for(let k=0;k<12;k++){
    const r=hash(i+k*19,j,p.seed^51),a=hash(i,j+k*13,p.seed^71)*Math.PI*2;
    const dx=Math.cos(a),dz=Math.sin(a),sx=-dz,sz=dx;
    const bx=x+dx*r*19-origin[0],bz=z+dz*r*19-origin[1],h=p.worldGrassHeight*(.50+r*.70)*(.7+patch*.5);
    const w=1.1+r*1.4,bend=h*(.10+.28*r),base=positions.length/3;
    const low=[.09,.22,.028],high=[.34,.56,.105],straw=[.73,.62,.25],shade=.75+.3*r;
    function vertex(px,py,pz,t){
     positions.push(px,py,pz);normals.push(dx*.45,.72,dz*.45);tips.push(t,t*h);
     for(let q=0;q<3;q++){const green=low[q]+(high[q]-low[q])*t;
      colors.push(linear((green+(straw[q]-green)*dry*t)*shade));}
    }
    vertex(bx-sx*w,y,bz-sz*w,0);vertex(bx+sx*w,y,bz+sz*w,0);
    vertex(bx+dx*bend*.35-sx*w*.55,y+h*.58,bz+dz*bend*.35-sz*w*.55,.58);
    vertex(bx+dx*bend*.35+sx*w*.55,y+h*.58,bz+dz*bend*.35+sz*w*.55,.58);
    vertex(bx+dx*bend,y+h,bz+dz*bend,1);
    indices.push(base,base+1,base+2,base+1,base+3,base+2,base+2,base+3,base+4);
   }
  }
  return {positions,normals,colors,tips,indices};
 }
 return Object.freeze({buildGrass,hash,noise});
});
