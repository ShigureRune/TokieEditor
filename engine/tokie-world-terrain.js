/* Camera-centred, deterministic terrain tiles. Coordinates are project units (100 units/m). */
(function(root,factory){
 const common=typeof module==="object"&&module.exports;
 const api=factory(common?require("./tokie-terrain.js"):root.TokieTerrain,common?require("./tokie-tectonics.js"):root.TokieTectonics,
  common?require("./tokie-biomes.js"):root.TokieBiomes,root,common);
 if(typeof module==="object"&&module.exports)module.exports=api;else root.TokieWorldTerrain=api;
})(globalThis,(terrain,tectonics,biomes,root,common)=>{
 "use strict";
 const clamp=x=>Math.max(0,Math.min(1,x));
 const smooth=(a,b,x)=>{const u=clamp((x-a)/(b-a));return u*u*(3-2*u);};
 const mix=(a,b,t)=>a.map((v,i)=>v+(b[i]-v)*t);
 const linear=c=>c.map(v=>v<=.04045?v/12.92:Math.pow((v+.055)/1.055,2.4));
 function hash(x,z,s){
  let h=Math.imul(x|0,374761393)^Math.imul(z|0,668265263)^(s|0);
  h=Math.imul(h^(h>>>13),1274126177);return ((h^(h>>>16))>>>0)/4294967296;
 }
 // Project coordinates are centimetres. Keep every nearby broadleaf tree;
 // the renderer shares one V6.8 geometry across their instances.
 function detailedTrees(trees,x,z,y,distance=25,worldRadius=Infinity){
  return trees.filter(t=>!t.boreal&&Math.hypot(t.x-x,t.z-z)<worldRadius*100&&
   (distance===0||Math.hypot(t.x-x,t.z-z,t.y-y)<distance*100));
 }
 function settings(p={}){
  const bounded=(v,d,lo,hi,integer=false)=>{
   v=v??d;if(!Number.isFinite(v)||v<lo||v>hi||(integer&&!Number.isInteger(v)))throw Error("地球環境の設定が範囲外です。");return v;
  };
  const haze=p.worldHazeColor??"#91b9df";if(!/^#[0-9a-f]{6}$/i.test(haze))throw Error("地球環境の霞の色が不正です。");
  if(typeof (p.worldShadows??true)!=="boolean"||typeof (p.worldReflections??true)!=="boolean"||typeof (p.worldTectonics??false)!=="boolean"||typeof (p.worldTreeDetail??true)!=="boolean")throw Error("地球環境の影・反射・プレート設定が不正です。");
  for(const k of ["worldBiomes","biomeVegetation","biomeWeather","worldSandDetail","worldGrass","worldGrassSeasonal"])if(p[k]!==undefined&&typeof p[k]!=="boolean")throw Error("バイオーム設定が不正です。");
  const grassColor=(v,d)=>{v=v??d;if(typeof v!=="string"||!/^#[0-9a-f]{6}$/i.test(v))throw Error("草の色が不正です。");return v.toLowerCase();};
  const sandKind=p.worldSandKind??"auto";if(!["auto","desert","beach","red","black"].includes(sandKind))throw Error("砂の種類が不正です。");
  return {seed:bounded(p.seed,1,0,4294967295,true),terrainSea:bounded(p.terrainSea,50,0,100),
   terrainMount:bounded(p.terrainMount,60,0,100),terrainDetail:bounded(p.terrainDetail,50,0,100),
   worldRadius:bounded(p.worldRadius,150,50,1500),worldScale:bounded(p.worldScale,500,50,10000000),
   worldRelief:bounded(p.worldRelief,80,0,500),worldTrees:bounded(p.worldTrees,35,0,100),worldTreeDetail:p.worldTreeDetail??true,
   worldTreeDetailDistance:bounded(p.worldTreeDetailDistance,25,0,1500),
   worldResolution:bounded(p.worldResolution,16,8,32,true),worldHazeColor:haze,
   worldShadows:p.worldShadows??true,worldReflections:p.worldReflections??true,worldTectonics:p.worldTectonics??false,
   worldPlateSize:bounded(p.worldPlateSize,700,100,10000000),worldContinents:bounded(p.worldContinents,30,5,95),
   worldPlateWarp:bounded(p.worldPlateWarp,55,0,100),worldPlateRotation:bounded(p.worldPlateRotation,30,0,100),
   worldPlateWidth:bounded(p.worldPlateWidth,55,0,100),worldPlateUplift:bounded(p.worldPlateUplift,100,0,200),
   worldBiomes:p.worldBiomes??false,biomeVegetation:p.biomeVegetation??true,biomeWeather:p.biomeWeather??false,
   biomeLatitude:bounded(p.biomeLatitude,0,-90,90),biomeWeatherWeight:bounded(p.biomeWeatherWeight,65,0,100),
   biomeVapor:bounded(p.biomeVapor,10,0,30),biomeVariation:bounded(p.biomeVariation,6,0,30),
   biomeScale:bounded(p.biomeScale,200000,100,2000000),biomeSeed:bounded(p.biomeSeed,42,0,999999,true),
   worldSandDetail:p.worldSandDetail??false,worldSandKind:sandKind,worldSandRipple:bounded(p.worldSandRipple,55,0,100),
   worldSandGrain:bounded(p.worldSandGrain,45,0,100),worldSandMoist:bounded(p.worldSandMoist,15,0,100),
   worldGrass:p.worldGrass??false,worldGrassDensity:bounded(p.worldGrassDensity,55,0,100),
   worldGrassCount:bounded(p.worldGrassCount,0,0,600000,true),
   worldGrassDetailScale:bounded(p.worldGrassDetailScale,1,1,5),
   worldGrassHeight:bounded(p.worldGrassHeight,35,5,100),worldGrassWind:bounded(p.worldGrassWind,50,0,100),
   worldGrassDry:bounded(p.worldGrassDry,10,0,100),
   worldGrassWidth:bounded(p.worldGrassWidth,40,5,100),worldGrassVariation:bounded(p.worldGrassVariation,100,0,100),
   worldGrassPatch:bounded(p.worldGrassPatch,100,0,100),worldGrassPatchSize:bounded(p.worldGrassPatchSize,340,50,2000),
   worldGrassRootColor:grassColor(p.worldGrassRootColor,"#183907"),worldGrassTipColor:grassColor(p.worldGrassTipColor,"#578f1b"),
   worldGrassDryColor:grassColor(p.worldGrassDryColor,"#ba9e40"),worldGrassSeasonal:p.worldGrassSeasonal??false,
   ...Object.fromEntries(Object.entries({worldWave:45,worldWind:40,worldDepth:100,worldClarity:35,worldFoam:25,worldChaos:75,worldRipple:75,worldRoughness:35}).map(([k,d])=>[k,bounded(p[k],d,0,100)]))};
 }
 function tileSize(p){return p.worldRadius*100/4;}
 function tilesFor(x,z,input){
  const p=settings(input),size=tileSize(p),radius=p.worldRadius*100;
  if(!Number.isFinite(x)||!Number.isFinite(z))throw Error("カメラ座標が不正です。");
  const cx=Math.floor(x/size),cz=Math.floor(z/size),tiles=[];
  for(let j=cz-5;j<=cz+5;j++)for(let i=cx-5;i<=cx+5;i++){
   const dx=Math.max(i*size-x,0,x-(i+1)*size),dz=Math.max(j*size-z,0,z-(j+1)*size);
   // Include the entire camera cell's radius, so crossing a cell never opens a hole.
   const bx=Math.max(i*size-(cx+1)*size,0,cx*size-(i+1)*size);
   const bz=Math.max(j*size-(cz+1)*size,0,cz*size-(j+1)*size);
   if(Math.hypot(bx,bz)<=radius)tiles.push([i,j]);
  }
  return {cell:[cx,cz],tiles};
 }
 function surface(x,z,p){
  const f=4/(p.worldScale*100),plateScale=1/(p.worldPlateSize*100);
  const a=p.worldTectonics?tectonics.sample(x*plateScale,z*plateScale,p):terrain.sample(x*f,z*f,0,p);
  const water=p.worldTectonics?a.bed<0:a.water;
  // Preserve legacy heights up to the old 10 km scale limit.
  const reliefScale=Math.sqrt(Math.max(1,(p.worldTectonics?p.worldPlateSize:p.worldScale)/10000));
  const detail=reliefScale>1?(terrain.fb(x/5000,z/5000,p.seed)-.48)*500*smooth(0,.01,a.bed):0;
  const height=water?0:Math.max(0,a.bed*p.worldRelief*300*reliefScale+detail);
  const moisture=terrain.fb(x*f*.7+61,z*f*.7+19,p.seed);
  const s={height,bed:a.bed,water,moisture};
  if(p.worldBiomes&&!water){
   // Use the same unadvected vapor field as the weather map for climate normals.
   const weather=p.biomeWeather?(common?require("./tokie-weather-field.js"):root.TokieWeatherField):null;
   const vapor=weather?weather.vaporWorld(x/100,z/100,p.biomeSeed,p.biomeVapor,p.biomeVariation,p.biomeScale):p.biomeVapor;
   s.biomeClimate=biomes.climate(z/100,height/100,moisture,vapor,p.biomeLatitude,p.biomeWeather?p.biomeWeatherWeight:0);
  }
  return s;
 }
 function colorAt(a,slope){
  // The water shader supplies sea color per fragment. Keep submerged vertex
  // colors at the beach tone so they cannot bleed up interpolated slopes.
  if(a.water)return linear([.65,.58,.38]);
  let c=a.biomeClimate?mix([.65,.58,.38],biomes.classify({...a.biomeClimate,elevation:a.height/100,slope}).color,smooth(.004,.035,a.bed)):
   mix([.65,.58,.38],mix([.34,.48,.20],[.12,.32,.15],smooth(.39,.66,a.moisture)),smooth(.004,.035,a.bed));
  if(a.biomeClimate){
   c=mix(c,[.40,.39,.36],Math.max(.45*smooth(900,2200,a.height/100),smooth(.35,.9,slope)));
  }else{
   c=mix(c,[.40,.39,.36],Math.max(smooth(.09,.20,a.bed),smooth(.35,.9,slope)));
   c=mix(c,[.88,.91,.92],smooth(.19,.27,a.bed)*(1-smooth(.9,1.8,slope)));
  }
  return linear(c);
 }
 function makeTile(i,j,input){
  const p=settings(input),size=tileSize(p),n=p.worldResolution,step=size/n,ox=i*size,oz=j*size;
  const pos=[],norm=[],colors=[],wet=[],vegetation=[],foliage=[],terrainBed=[],index=[],grid=[];
  const contactPositions=[],contactColors=[],contactIndices=[],trees=[];
  // Sample a one-vertex border for matching normals on adjacent tiles.
  for(let b=-1;b<=n+1;b++){const row=[];for(let a=-1;a<=n+1;a++)row.push(surface(ox+a*step,oz+b*step,p));grid.push(row);}
  for(let b=0;b<=n;b++)for(let a=0;a<=n;a++){
   const s=grid[b+1][a+1],dx=(grid[b+1][a+2].height-grid[b+1][a].height)/(2*step),
    dz=(grid[b+2][a+1].height-grid[b][a+1].height)/(2*step),len=Math.hypot(dx,1,dz);
   pos.push(a*step,s.height,b*step);norm.push(-dx/len,1/len,-dz/len);colors.push(...colorAt(s,Math.hypot(dx,dz)));
   wet.push(1-smooth(-.004,.004,s.bed));vegetation.push(0);foliage.push(0);terrainBed.push(s.bed);
  }
  for(let b=0;b<n;b++)for(let a=0;a<n;a++){const k=b*(n+1)+a;index.push(k,k+n+1,k+1,k+1,k+n+1,k+n+2);}
  function tri(a,b,c,col,leaf=0){
   const u=b.map((v,k)=>v-a[k]),v=c.map((q,k)=>q-a[k]);
   const no=[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]],l=Math.hypot(...no)||1,k=pos.length/3;
   for(const q of [a,b,c]){pos.push(...q);norm.push(...no.map(t=>t/l));colors.push(...col);wet.push(0);vegetation.push(1);foliage.push(leaf);terrainBed.push(1);}index.push(k,k+1,k+2);
  }
  function cone(x,y,z,r,h,top,col,sides=6){
   for(let k=0;k<sides;k++){
    const a=2*Math.PI*k/sides,b=2*Math.PI*(k+1)/sides;
    const p0=[x+r*Math.cos(a),y,z+r*Math.sin(a)],p1=[x+r*Math.cos(b),y,z+r*Math.sin(b)];
    const p2=[x+top*Math.cos(a),y+h,z+top*Math.sin(a)],p3=[x+top*Math.cos(b),y+h,z+top*Math.sin(b)];
    tri(p0,p2,p1,col,top===0?1:0);if(top>0)tri(p1,p2,p3,col);
   }
  }
  function crown(x,y,z,r,h,col,seed){
   const start=pos.length/3,sides=7,rings=4;
   for(let j=0;j<=rings;j++){
    const phi=Math.PI*j/rings,sy=Math.cos(phi),rr=Math.sin(phi);
    for(let k=0;k<sides;k++){
     const a=2*Math.PI*k/sides,cs=Math.cos(a),sn=Math.sin(a),jitter=.85+.25*hash(k,j,seed);
     pos.push(x+r*rr*cs*jitter,y+h*sy,z+r*rr*sn*jitter);
     const n=Math.hypot(rr,sy*r/h);norm.push(rr*cs/n,sy*r/h/n,rr*sn/n);
     colors.push(...col);wet.push(0);vegetation.push(1);foliage.push(.55+.45*rr);terrainBed.push(1);
    }
   }
   for(let j=0;j<rings;j++)for(let k=0;k<sides;k++){
    const a=start+j*sides+k,b=start+j*sides+(k+1)%sides,c=a+sides,d=b+sides;
    index.push(a,b,c,b,d,c);
   }
  }
  function groundAt(x,z){
   const u0=x/step,v0=z/step,i=Math.floor(u0),j=Math.floor(v0),u=u0-i,v=v0-j;
   const h=(a,b)=>a>=-1&&a<=n+1&&b>=-1&&b<=n+1?grid[b+1][a+1].height:surface(ox+a*step,oz+b*step,p).height;
   const a=h(i,j),b=h(i+1,j),c=h(i,j+1),d=h(i+1,j+1);
   return u+v<=1?a*(1-u-v)+b*u+c*v:d*(u+v-1)+c*(1-u)+b*(1-v);
  }
  function contact(x,z,h,seed){
   if(!p.worldShadows)return;
   const base=contactPositions.length/3,r=h*(.17+.04*hash(seed,4,p.seed)),n=8;
   for(let j=0;j<=n;j++)for(let i=0;i<=n;i++){
    const u=2*i/n-1,v=2*j/n-1,dist=Math.hypot(u,v);
    const xx=x+u*r,zz=z+v*r,alpha=.48*(1-smooth(.12,1,dist))**2;
    contactPositions.push(xx,groundAt(xx,zz)+.8,zz);contactColors.push(1,1,1,alpha);
    if(i<n&&j<n){const a=base+j*(n+1)+i;contactIndices.push(a,a+n+1,a+1,a+1,a+n+1,a+n+2);}
   }
  }
  if(p.worldTrees>0){
   // A fixed candidate lattice makes trees stable across camera moves and tile borders.
   const spacing=1800,ix0=Math.ceil(ox/spacing),iz0=Math.ceil(oz/spacing);
   for(let z=iz0;z*spacing<oz+size;z++)for(let x=ix0;x*spacing<ox+size;x++){
    const wx=x*spacing+hash(x,z,p.seed)*spacing*.7,wz=z*spacing+hash(z,x,p.seed^731)*spacing*.7;
    if(wx<ox||wx>=ox+size||wz<oz||wz>=oz+size)continue;
    const s=surface(wx,wz,p);
    const biome=s.biomeClimate?biomes.classify({...s.biomeClimate,elevation:s.height/100}):null;
    const treeFactor=biome&&p.biomeVegetation?biome.trees:s.moisture;
    if(s.water||s.bed<.025||s.bed>.17||hash(x,z,p.seed^991)>p.worldTrees/100*treeFactor)continue;
    const px=wx-ox,pz=wz-oz,gx=Math.min(n-1,Math.floor(px/step)),gz=Math.min(n-1,Math.floor(pz/step)),
     u=px/step-gx,v=pz/step-gz;
    const h00=grid[gz+1][gx+1].height,h10=grid[gz+1][gx+2].height,h01=grid[gz+2][gx+1].height,h11=grid[gz+2][gx+2].height;
    const y=u+v<=1?h00*(1-u-v)+h10*u+h01*v:h11*(u+v-1)+h01*(1-u)+h10*(1-v);
    const h=600+hash(x,z,p.seed^13)*650;
    contact(px,pz,h,x^z);
    const first=index.length,treeSeed=hash(x,z,p.seed^137);
    cone(px,y,pz,h*.045,h*.55,h*.025,linear([.31,.20,.12]));
    if(biome&&p.biomeVegetation&&biome.name==="boreal"){
     const green=linear([.14,.30,.21]);
     for(let k=0;k<3;k++)cone(px,y+h*(.27+k*.19),pz,h*(.25-k*.055),h*.42,0,green);
     trees.push({x:px,y,z:pz,height:h,seed:treeSeed,first,last:index.length,boreal:true});
     continue;
    }
    const green=linear(mix([.12,.30,.13],[.34,.49,.20],hash(x,z,p.seed^27)));
    crown(px,y+h*.76,pz,h*.23,h*.23,green,p.seed^x^z);
    const turn=hash(x,z,p.seed^54)*Math.PI*2;
    for(let k=0;k<3;k++){
     const a=turn+k*Math.PI*2/3,dx=Math.cos(a),dz=Math.sin(a);
     const tint=green.map(v=>v*(.82+.25*hash(x+k,z,p.seed^42)));
     crown(px+dx*h*.18,y+h*(.57+.10*hash(x,z+k,p.seed^7)),pz+dz*h*.18,h*.19,h*.20,tint,p.seed^x^z^k);
    }
    trees.push({x:px,y,z:pz,height:h,seed:treeSeed,first,last:index.length,boreal:false});
   }
  }
  return {positions:pos,normals:norm,colors,wet,vegetation,foliage,terrainBed,indices:index,contactPositions,contactColors,contactIndices,trees};
 }
 function build(x,z,input,cache=new Map()){
  const p=settings(input),size=tileSize(p),plan=tilesFor(x,z,p),origin=plan.cell.map(v=>v*size);
  const positions=[],normals=[],colors=[],wet=[],vegetation=[],foliage=[],terrainBed=[],indices=[],prefix=JSON.stringify(p)+":";
  const contactPositions=[],contactColors=[],contactIndices=[],trees=[];
  for(const [i,j] of plan.tiles){
   const key=prefix+i+","+j;let t=cache.get(key);
   if(!t){t=makeTile(i,j,p);cache.set(key,t);if(cache.size>256)cache.delete(cache.keys().next().value);}
   const base=positions.length/3,dx=i*size-origin[0],dz=j*size-origin[1];
   for(let k=0;k<t.positions.length;k+=3)positions.push(t.positions[k]+dx,t.positions[k+1],t.positions[k+2]+dz);
   for(const v of t.normals)normals.push(v);for(const v of t.colors)colors.push(v);for(const v of t.wet)wet.push(v);for(const v of t.vegetation)vegetation.push(v);for(const v of t.terrainBed)terrainBed.push(v);
   for(const v of t.foliage)foliage.push(v);
   const indexBase=indices.length;
   for(const k of t.indices)indices.push(base+k);
   for(const tree of t.trees)trees.push({...tree,x:tree.x+dx,z:tree.z+dz,first:tree.first+indexBase,last:tree.last+indexBase});
   const cb=contactPositions.length/3;
   for(let k=0;k<t.contactPositions.length;k+=3)contactPositions.push(t.contactPositions[k]+dx,t.contactPositions[k+1],t.contactPositions[k+2]+dz);
   for(const v of t.contactColors)contactColors.push(v);for(const k of t.contactIndices)contactIndices.push(cb+k);
  }
  return {origin,cell:plan.cell,trees,positions:new Float32Array(positions),normals:new Float32Array(normals),
   colors:new Float32Array(colors),wet:new Float32Array(wet),vegetation:new Float32Array(vegetation),foliage:new Float32Array(foliage),terrainBed:new Float32Array(terrainBed),indices:new Uint32Array(indices),
   contactPositions:new Float32Array(contactPositions),contactColors:new Float32Array(contactColors),contactIndices:new Uint32Array(contactIndices)};
 }
 return Object.freeze({settings,tileSize,tilesFor,surface,makeTile,build,detailedTrees});
});
