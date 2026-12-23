/* Deterministic plate boundaries in world space. Coordinates are measured in plate widths. */
(function(root,factory){
 const api=factory();if(typeof module==="object"&&module.exports)module.exports=api;else root.TokieTectonics=api;
})(globalThis,()=>{
 "use strict";
 const clamp=x=>Math.max(0,Math.min(1,x));
 const smooth=(a,b,x)=>{const t=clamp((x-a)/(b-a));return t*t*(3-2*t);};
 function hash(x,y,seed,k=0){
  let q=Math.imul(x|0,374761393)^Math.imul(y|0,668265263)^Math.imul((seed+k)|0,1274126177);
  q=Math.imul(q^(q>>>13),1274126177);return ((q^(q>>>16))>>>0)/4294967296;
 }
 function noise(x,y,seed,k=0){
  const i=Math.floor(x),j=Math.floor(y);let u=x-i,v=y-j;u=u*u*(3-2*u);v=v*v*(3-2*v);
  return (hash(i,j,seed,k)*(1-u)+hash(i+1,j,seed,k)*u)*(1-v)
   +(hash(i,j+1,seed,k)*(1-u)+hash(i+1,j+1,seed,k)*u)*v;
 }
 function createField(seed=42,ratio=.3,warp=.55,rotation=.3){
  const cache=new Map();
  function plate(i,j){
   const key=i+","+j;let p=cache.get(key);if(p)return p;
   const h=k=>hash(i,j,seed,k),angle=h(5)*Math.PI*2,s=.2+h(6)*.8;
   p={i,j,x:i+.12+h(1)*.76,y:j+.12+h(2)*.76,land:h(3)<ratio,
    vx:Math.cos(angle)*s,vy:Math.sin(angle)*s,spin:(h(7)-.5)*rotation*1.4};
   cache.set(key,p);if(cache.size>4096)cache.delete(cache.keys().next().value);return p;
  }
  function nearest(x,y){
   if(!Number.isFinite(x)||!Number.isFinite(y))throw Error("プレート座標が不正です。");
   const X=x+((noise(x*.65,y*.65,seed,11)-.5)*1.2+(noise(x*2.4,y*2.4,seed,12)-.5)*.24)*warp;
   const Y=y+((noise(x*.65,y*.65,seed,13)-.5)*1.2+(noise(x*2.4,y*2.4,seed,14)-.5)*.24)*warp;
   const ix=Math.floor(X),iy=Math.floor(Y);let a=null,b=null,c=null,da=Infinity,db=Infinity,dc=Infinity;
   for(let j=-2;j<=2;j++)for(let i=-2;i<=2;i++){
    const p=plate(ix+i,iy+j),d=(X-p.x)**2+(Y-p.y)**2;
    if(d<da){c=b;dc=db;b=a;db=da;a=p;da=d;}
    else if(d<db){c=b;dc=db;b=p;db=d;}else if(d<dc){c=p;dc=d;}
   }
   return {x:X,y:Y,plates:[a,b,c],distances:[da,db,dc]};
  }
  return {nearest,cache};
 }
 const fields=new Map();
 function field(p){
  const key=[p.seed,p.worldContinents,p.worldPlateWarp,p.worldPlateRotation].join(",");let f=fields.get(key);
  if(!f){f=createField(p.seed,p.worldContinents/100,p.worldPlateWarp/100,p.worldPlateRotation/100);
   fields.set(key,f);if(fields.size>8)fields.delete(fields.keys().next().value);}return f;
 }
 function sample(x,y,p){
  const n=field(p).nearest(x,y),ds=n.distances,ps=n.plates;
  // Blend plate type across boundaries, including junctions of three plates.
  const weights=ds.map(d=>Math.exp(-(d-ds[0])/.075)),sum=weights[0]+weights[1]+weights[2];
  const land=ps.reduce((v,a,i)=>v+(a.land?weights[i]:0),0)/sum;
  const velocity=ps.map(a=>[a.vx-a.spin*(n.y-a.y),a.vy+a.spin*(n.x-a.x)]);
  const width=.06+p.worldPlateWidth*.0038;
  let convergence=0,divergence=0,shear=0,total=0;
  for(let i=0;i<3;i++)for(let j=i+1;j<3;j++){
   const a=ps[i],b=ps[j],len=Math.hypot(b.x-a.x,b.y-a.y),nx=(b.x-a.x)/len,ny=(b.y-a.y)/len;
   const edge=Math.abs(ds[j]-ds[i])/(2*len);
   const relevance=Math.exp(-Math.max(0,Math.min(ds[i],ds[j])-ds[0])/.15);
   const influence=Math.exp(-((edge/width)**2))*relevance;
   const vx=velocity[i][0]-velocity[j][0],vy=velocity[i][1]-velocity[j][1],stress=vx*nx+vy*ny;
   convergence+=Math.max(0,stress)*influence;divergence+=Math.max(0,-stress)*influence;
   shear+=Math.abs(vx*ny-vy*nx)*influence;total+=influence;
  }
  const denom=Math.max(1,total);convergence=clamp(convergence/denom);divergence=clamp(divergence/denom);shear=clamp(shear/denom);
  const seed=p.seed,detail=p.terrainDetail/100;
  const broad=noise(x*1.7+9,y*1.7-4,seed,30)*.65+noise(x*4.1,y*4.1,seed,31)*.35;
  const wx=x+(noise(x*2.7,y*2.7,seed,34)-.5)*.13,wy=y+(noise(x*2.7,y*2.7,seed,35)-.5)*.13;
  const ridge=1-Math.abs(2*noise(wx*7+5,wy*7-9,seed,32)-1);
  const ridge2=1-Math.abs(2*noise(wx*16-wy*7,wy*16+wx*7,seed,36)-1);
  const grain=noise(wx*31,wy*31,seed,33);
  // Nested ridges break the collision belt into peaks and saddles.
  const relief=.25+.42*ridge*ridge+.23*ridge*ridge2+.10*grain*detail;
  const mountains=convergence*(.32+.46*land)*relief*(p.worldPlateUplift/100);
  const rift=divergence*(.12-.24*land);
  // Oceanic subduction forms a trench beside the continental margin.
  const trench=convergence*(1-land)*(.05+.07*land);
  const bed=-.065+land*.105+(broad-.5)*(.055+land*.045)+(grain-.5)*.018*detail
   +mountains+rift-trench+shear*(ridge-.5)*.025+(50-p.terrainSea)*.0015;
  return {bed,land,convergence,divergence,shear,plate:ps[0]};
 }
 return Object.freeze({createField,sample});
});
