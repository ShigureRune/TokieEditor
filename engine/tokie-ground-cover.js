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
 const rgb=hex=>[1,3,5].map(i=>linear(parseInt(hex.slice(i,i+2),16)/255));
 function buildGrass(world,p,cx,cz,origin){
  const positions=[],normals=[],colors=[],tips=[],tones=[],indices=[];
  if(!p.worldGrass||!p.worldGrassDensity)return {positions,normals,colors,tips,tones,indices};
  const step=world.tileSize(p)/p.worldResolution,heights=new Map(),spacing=45,radius=3600;
  const rootColor=rgb(p.worldGrassRootColor??"#183907"),tipColor=rgb(p.worldGrassTipColor??"#578f1b"),
   dryColor=rgb(p.worldGrassDryColor??"#ba9e40"),variation=(p.worldGrassVariation??100)/100;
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
   const size=p.worldGrassPatchSize??340,strength=(p.worldGrassPatch??100)/100;
   const patch=noise(x/size,z/size,p.seed^31)*.7+noise(x/(size*.324),z/(size*.324),p.seed^81)*.3;
   if(hash(i,j,p.seed^99)>p.worldGrassDensity/100*cover*smooth(.008,.038,s.bed)*(1+strength*(.25+patch*1.25-1)))continue;
   const floor=ground(x,z),slope=Math.hypot(ground(x+50,z)-floor,ground(x,z+50)-floor)/50;
   if(hash(i,j,p.seed^117)<smooth(.45,1.2,slope))continue;
   const y=floor-.35,rootDry=clamp(p.worldGrassDry/100+(1-(s.biomeClimate?.moisture??s.moisture))*.3);
   const dry=clamp(rootDry+(hash(i,j,p.seed^47)-.5)*.3);
   for(let k=0;k<12;k++){
    const r=hash(i+k*19,j,p.seed^51),a=hash(i,j+k*13,p.seed^71)*Math.PI*2;
    const dx=Math.cos(a),dz=Math.sin(a),sx=-dz,sz=dx;
    const bx=x+dx*r*19-origin[0],bz=z+dz*r*19-origin[1],h=p.worldGrassHeight*(.50+r*.70)*(.7+patch*.5);
    const w=(1.1+r*1.4)*(p.worldGrassWidth??40)/40,bend=h*(.10+.28*r),base=positions.length/3;
    const shade=.75+.3*r;
    function vertex(px,py,pz,t){
     positions.push(px,py,pz);normals.push(dx*.45,.72,dz*.45);tips.push(t,t*h);tones.push(dry,shade);
     for(let q=0;q<3;q++){const green=rootColor[q]+(tipColor[q]-rootColor[q])*t,straw=dryColor[q]*(.15+.85*t);
      colors.push((green+(straw-green)*dry*t)*(1+(shade-1)*variation));}
    }
    vertex(bx-sx*w,y,bz-sz*w,0);vertex(bx+sx*w,y,bz+sz*w,0);
    vertex(bx+dx*bend*.35-sx*w*.55,y+h*.58,bz+dz*bend*.35-sz*w*.55,.58);
    vertex(bx+dx*bend*.35+sx*w*.55,y+h*.58,bz+dz*bend*.35+sz*w*.55,.58);
    vertex(bx+dx*bend,y+h,bz+dz*bend,1);
    indices.push(base,base+1,base+2,base+1,base+3,base+2,base+2,base+3,base+4);
   }
  }
  return {positions,normals,colors,tips,tones,indices};
 }
 // Explicit high-count mode uses one shared blade mesh and per-instance data.
 function buildGrassInstances(world,p,cx,cz,origin){
  const scale=p.worldGrassDetailScale??1,requested=p.worldGrassCount,radius=3600*scale,cell=scale>1?300:100,sites=[],step=world.tileSize(p)/p.worldResolution;
  if(!Number.isInteger(requested)||requested<0||requested>600000||(!requested&&scale===1))throw Error("草の目標本数が不正です。");
  if(!requested&&!p.worldGrassDensity)return {count:0,roots:new Float32Array(),shapes:new Float32Array()};
  const ix0=Math.floor((cx-radius-cell)/step),iz0=Math.floor((cz-radius-cell)/step);
  const nx=Math.ceil((cx+radius+cell)/step)-ix0+2,nz=Math.ceil((cz+radius+cell)/step)-iz0+2;
  const heights=new Float32Array(nx*nz);
  for(let j=0;j<nz;j++)for(let i=0;i<nx;i++)heights[j*nx+i]=world.surface((ix0+i)*step,(iz0+j)*step,p).height;
  function ground(x,z){
   const fx=x/step-ix0,fz=z/step-iz0,i=Math.floor(fx),j=Math.floor(fz),u=fx-i,v=fz-j,k=j*nx+i;
   const a=heights[k],b=heights[k+1],c=heights[k+nx],d=heights[k+nx+1];
   return u+v<=1?a*(1-u-v)+b*u+c*v:d*(u+v-1)+c*(1-u)+b*(1-v);
  }
  let total=0;
  for(let z=cz-radius;z<cz+radius;z+=cell)for(let x=cx-radius;x<cx+radius;x+=cell){
   const xx=x+cell*.5,zz=z+cell*.5;
   if(Math.hypot(xx-cx,zz-cz)>radius)continue;
   const s=world.surface(xx,zz,p);if(s.water||s.bed<=.008)continue;
   const b=s.biomeClimate?biomes.classify({...s.biomeClimate,elevation:s.height/100}):null;
   const cover=b?b.weights.grassland+.42*(b.weights.temperate+b.weights.tropical+b.weights.boreal)+.12*b.weights.tundra:1;
   const size=p.worldGrassPatchSize??340,patch=noise(xx/size,zz/size,p.seed^31);
   const slope=Math.hypot(ground(xx+25,zz)-ground(xx-25,zz),ground(xx,zz+25)-ground(xx,zz-25))/50;
   const radial=scale>1?1/(1+((xx-cx)**2+(zz-cz)**2)/(3600**2)):1;
   const weight=cover*smooth(.008,.038,s.bed)*(1-smooth(.45,1.2,slope))*(1+(p.worldGrassPatch??100)/100*(.25+patch*1.25-1))*radial;
   if(weight<=0)continue;
   total+=weight;sites.push({x,z,limit:total,moisture:s.biomeClimate?.moisture??s.moisture});
  }
  if(!sites.length)return {count:0,roots:new Float32Array(),shapes:new Float32Array()};
  const desired=requested?Math.round(requested*scale*scale):Math.round(total*cell*cell*12/(45*45)*(p.worldGrassDensity/100));
  const count=Math.min(2400000,desired);
  const roots=new Float32Array(count*3),shapes=new Float32Array(count*4),seed=p.seed^Math.floor(cx/800)^Math.imul(Math.floor(cz/800),7919);
  for(let n=0;n<count;n++){
   const pick=hash(n,17,seed)*total;let lo=0,hi=sites.length-1;
   while(lo<hi){const mid=(lo+hi)>>>1;if(sites[mid].limit<=pick)lo=mid+1;else hi=mid;}
   const site=sites[lo],x=site.x+hash(n,31,seed)*cell,z=site.z+hash(n,47,seed)*cell,r=hash(n,59,seed);
   roots[n*3]=x-origin[0];roots[n*3+1]=ground(x,z)-.35;roots[n*3+2]=z-origin[1];
   shapes[n*4]=hash(n,67,seed)*Math.PI*2;
   shapes[n*4+1]=p.worldGrassHeight*(.50+r*.70);
   shapes[n*4+2]=(1.0+hash(n,79,seed)*1.4)*(p.worldGrassWidth??40)/40;
   shapes[n*4+3]=clamp(p.worldGrassDry/100+(1-site.moisture)*.3+(r-.5)*.3);
  }
  return {count,roots,shapes};
 }
 // World-anchored clumps bridge the near blades and the distant turf material.
 const lod=Object.freeze({nearStart:1800,nearEnd:3000,midStart:1800,midFull:3000,midFade:5500,midEnd:10000,midCell:2000});
 function lodFor(scale=1){
  return {...lod,nearStart:lod.nearStart*scale,nearEnd:lod.nearEnd*scale,midStart:lod.midStart*scale,
   midFull:lod.midFull*scale,midFade:Math.max(lod.midFade,lod.nearEnd*scale*1.2),
   midEnd:Math.max(lod.midEnd,lod.nearEnd*scale*1.6)};
 }
 function midGrid(scale=1){return Math.max(4,Math.round(14/Math.sqrt(scale)));}
 // Preview playback alone may reduce the instance count. Fixed frames always use 1.
 function previewQuality(current,frameMs){
  if(!Number.isFinite(frameMs)||frameMs<=0)return current;
  return Math.max(.25,Math.min(1,current+(frameMs>38 ? -.15 : frameMs<27 ? .10 : 0)));
 }
 // Order complete blades in spatially interleaved groups for preview draw ranges.
 function interleaveBlades(indices){
  if(indices.length%9)throw Error("草の三角形が不正です。");
  const groups=Array.from({length:16},()=>[]);
  for(let i=0;i<indices.length;i+=9){
   const group=groups[(Math.imul(i/9,2654435761)>>>28)&15];
   for(let k=0;k<9;k++)group.push(indices[i+k]);
  }
  return groups.flat();
 }
 // Compensate for fewer blades per square metre in the middle LOD.
 function coverageWidth(explicitCount){
  const near=explicitCount?600000/(Math.PI*36*36):12/(.45*.45),mid=1.96*16;
  return near/mid;
 }
 function buildGrassClumps(world,p,cx,cz,origin){
  if(!p.worldGrass||(!p.worldGrassCount&&!p.worldGrassDensity))return {count:0,roots:new Float32Array(),shapes:new Float32Array()};
  const scale=p.worldGrassDetailScale??1,grid=midGrid(scale),spread=14/grid,range=lodFor(scale);
  if(range.midStart>=p.worldRadius*100)return {count:0,roots:new Float32Array(),shapes:new Float32Array()};
  const cell=1000,radius=range.midEnd+2000,step=world.tileSize(p)/p.worldResolution,heights=new Map(),roots=[],shapes=[];
  function height(i,j){
   const key=i+","+j;if(!heights.has(key))heights.set(key,world.surface(i*step,j*step,p).height);
   return heights.get(key);
  }
  function ground(x,z){
   const i=Math.floor(x/step),j=Math.floor(z/step),u=x/step-i,v=z/step-j;
   const a=height(i,j),b=height(i+1,j),c=height(i,j+1),d=height(i+1,j+1);
   return u+v<=1?a*(1-u-v)+b*u+c*v:d*(u+v-1)+c*(1-u)+b*(1-v);
  }
  for(let j=Math.floor((cz-radius)/cell);j<=Math.floor((cz+radius)/cell);j++)
   for(let i=Math.floor((cx-radius)/cell);i<=Math.floor((cx+radius)/cell);i++){
    const x=(i+.5)*cell,z=(j+.5)*cell;
    const dist=Math.hypot(x-cx,z-cz);
    if(dist>radius||dist<range.midStart-1000)continue;
    const s=world.surface(x,z,p);if(s.water||s.bed<=.008)continue;
    const b=s.biomeClimate?biomes.classify({...s.biomeClimate,elevation:s.height/100}):null;
    const cover=b?b.weights.grassland+.42*(b.weights.temperate+b.weights.tropical+b.weights.boreal)+.12*b.weights.tundra:1;
    const slope=Math.hypot(ground(x+50,z)-ground(x-50,z),ground(x,z+50)-ground(x,z-50))/100;
    const size=p.worldGrassPatchSize??340;
    const weight=cover*smooth(.008,.038,s.bed)*(1-smooth(.45,1.2,slope))*
     (1+(p.worldGrassPatch??100)/100*(.25+noise(x/size,z/size,p.seed^31)*1.25-1))*(p.worldGrassCount?Math.min(1,p.worldGrassCount/600000):p.worldGrassDensity/100)*Math.min(1,4/(scale*scale));
    // Each world cell owns its random sequence, so moving the camera never reseeds it.
    for(let k=0;k<grid*grid;k++){
     const a=hash(i+k*19,j,p.seed^113),r=hash(i,j+k*13,p.seed^151);
     if(hash(i+k*7,j,p.seed^193)>weight)continue;
     const xx=(i+((k%grid+.02+.96*a+(Math.floor(k/grid)%2)*.5)%grid)/grid)*cell,
      zz=(j+(Math.floor(k/grid)+.02+.96*r)/grid)*cell;
     roots.push(xx-origin[0],ground(xx,zz)-.35,zz-origin[1]);
     shapes.push(hash(i+k*23,j,p.seed^211)*Math.PI*2,p.worldGrassHeight*(.55+.65*r),(55+20*a)*spread,
      clamp(p.worldGrassDry/100+(1-(s.biomeClimate?.moisture??s.moisture))*.3+(a-.5)*.3));
    }
   }
  return {count:roots.length/3,roots:new Float32Array(roots),shapes:new Float32Array(shapes)};
 }
 return Object.freeze({buildGrass,buildGrassInstances,buildGrassClumps,coverageWidth,lod,lodFor,midGrid,previewQuality,interleaveBlades,hash,noise});
});
