/* Deterministic, bounded world-space cumulus volume. Coordinates use legacy Y-down. */
(function(root){
"use strict";
const noiseApi=typeof module==="object"&&module.exports?require("./tokie-volume-fog.js"):root.TokieVolumeFog;
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x)),smooth=x=>{x=clamp(x,0,1);return x*x*(3-2*x);};
const NX=96,NY=68,NZ=76,COUNT=NX*NY*NZ,LX=40,LY=30,LZ=36,volumes=new Map(),shapes=new Map(),surfaces=new WeakMap();
const idx=(x,y,z)=>x+NX*(y+NY*z);
function random(seed){let s=seed>>>0;return ()=>{s=(Math.imul(s,1664525)+1013904223)>>>0;return s/4294967296;};}
function lobes(seed,height){
 let mixed=seed>>>0;
 mixed=Math.imul(mixed^(mixed>>>16),0x7feb352d);
 mixed=Math.imul(mixed^(mixed>>>15),0x846ca68b);
 const rnd=random((mixed^(mixed>>>16))>>>0),balls=[];
 // A broad condensation base feeds an irregular group of rising cells.
 const cx=.34+rnd()*.32,cz=.37+rnd()*.26,peak=.27+height*height*.49+rnd()*.055;
 balls.push([cx,.085,cz,.27+rnd()*.10,.105,.23+rnd()*.07]);
 const towers=[[cx,cz,peak,.17+rnd()*.035,.18+rnd()*.035]];
 const count=2+Math.floor(rnd()*4),turn=rnd()*Math.PI*2;
 for(let i=0;i<count;i++){
  const a=turn+i*2.399963+rnd()*.35,spread=.15+rnd()*.12;
  const x=clamp(cx+Math.cos(a)*spread,.16,.84),z=clamp(cz+Math.sin(a)*spread*.85,.17,.83);
  towers.push([x,z,peak*(.40+rnd()*.57),.10+rnd()*.055,.12+rnd()*.055]);
 }
 for(const [x,z,top,rx,rz] of towers){
  // Broad, shallow stems share a condensation level. Offset caps break radial symmetry.
  const cy=top*.46,ry=top*.54;
  const lean=(x-cx)*.16;
  balls.push([x+lean,top*.69,z,rx*.83,top*.31,rz*.85]);
  balls.push([x,cy,z,rx,ry,rz]);
  // Smaller billows grow across the top and sides of each rising cell.
  const count=12+Math.floor(rnd()*4),phase=rnd()*Math.PI*2;
  for(let j=0;j<count;j++){
   const a=phase+j*2.399963,up=.10+.88*(j+.5)/count,side=Math.sqrt(1-up*up);
   const dx=Math.cos(a)*side,dz=Math.sin(a)*side,scale=.19+rnd()*.24;
   const bx=x+lean+dx*rx*.93,by=cy+up*ry*.86,bz=z+dz*rz*.86;
   balls.push([bx,by,bz,rx*scale,ry*scale*.78,rz*scale]);
   if(up>.24){
    const s=scale*(.35+rnd()*.12);
    balls.push([bx+dx*rx*scale*.55,by+ry*scale*.55,bz+dz*rz*scale*.55,rx*s,ry*s*.8,rz*s]);
   }
  }
 }
 // Low fragments soften the perimeter without making a straight row.
 for(let i=0;i<7;i++){
  const a=turn+i*2.399963,rad=.72+rnd()*.20;
  balls.push([cx+Math.cos(a)*.32*rad,.09+rnd()*.045,cz+Math.sin(a)*.26*rad,
   .07+rnd()*.055,.07+rnd()*.065,.08+rnd()*.055]);
 }
 return balls.map(([x,y,z,rx,ry,rz])=>[clamp(x,rx+.025,1-rx-.025),y,clamp(z,rz+.025,1-rz-.025),rx,ry,rz]);
}
// Continuous cell shapes vary the height, direction and spacing of updrafts.
function variedLobes(seed,height,amount){
 let s=seed>>>0;s=Math.imul(s^(s>>>16),0x7feb352d);s=Math.imul(s^(s>>>15),0x846ca68b);
 const rnd=random((s^(s>>>16))>>>0),mix=(a,b)=>a+(b-a)*amount,balls=[];
 const flat=rnd(),asym=rnd(),scatter=rnd(),angle=rnd()*Math.PI*2;
 const cx=.42+(rnd()-.5)*.22*amount,cz=.43+(rnd()-.5)*.24*amount;
 const sx=mix(.32,.20+.19*flat),sz=mix(.26,.16+.18*rnd());
 const peak=clamp((.27+height*height*.49)*mix(1,(.52+.72*(1-flat))*(.85+.27*rnd())),.20,.96);
 const leanX=Math.cos(angle)*amount*(.035+.12*asym),leanZ=Math.sin(angle)*amount*(.03+.11*asym);
 balls.push([cx,.078,cz,sx,mix(.105,.07+.055*rnd()),sz]);
 const count=clamp(1+Math.floor(rnd()*3+flat*3),1,6),turn=rnd()*Math.PI*2;
 for(let i=0;i<count;i++){
  const a=turn+i*2.399963+rnd()*.7,rad=i===0?0:Math.sqrt(i/count)*mix(.21,.09+.22*scatter);
  const x=clamp(cx+Math.cos(a)*rad,.16,.84),z=clamp(cz+Math.sin(a)*rad*.85,.16,.84);
  const top=peak*(i===0?1:mix(.72,.28+.70*rnd()));
  const rx=mix(.16,.09+.13*rnd()),rz=mix(.18,.10+.14*rnd());
  const cy=top*mix(.46,.36+.18*rnd()),ry=top-cy;
  const tx=leanX*top,tz=leanZ*top;
  balls.push([x,cy,z,rx,ry,rz],[x+tx*.8,top*.73,z+tz*.8,rx*.82,top*.27,rz*.82]);
  const buds=6+Math.floor(rnd()*14),phase=rnd()*Math.PI*2;
  for(let j=0;j<buds;j++){
   const b=phase+j*2.399963+rnd()*.6,up=.05+.91*(j+rnd()*.6)/buds,side=Math.sqrt(1-up*up);
   const scale=mix(.30,.13+.34*rnd()),dx=Math.cos(b)*side,dz=Math.sin(b)*side;
   const bx=x+tx*up+dx*rx*.94,by=cy+up*ry*.92,bz=z+tz*up+dz*rz*.94;
   balls.push([bx,by,bz,rx*scale,ry*scale*mix(.8,.55+.55*rnd()),rz*scale]);
   if(rnd()<.38*amount&&up>.25){
    const r=scale*(.35+.17*rnd());
    balls.push([bx+dx*rx*scale*.6,by+ry*scale*.6,bz+dz*rz*scale*.6,rx*r,ry*r*.8,rz*r]);
   }
  }
 }
 const wisps=3+Math.floor(scatter*9);
 for(let i=0;i<wisps;i++){
  const a=turn+i*2.399963,rad=.75+.34*rnd();
  balls.push([cx+Math.cos(a)*sx*rad,.07+rnd()*.09,cz+Math.sin(a)*sz*rad,
   .045+rnd()*.08,.04+rnd()*.09,.045+rnd()*.08]);
 }
 return balls.map(([x,y,z,rx,ry,rz])=>[clamp(x,rx+.025,1-rx-.025),y,clamp(z,rz+.025,1-rz-.025),rx,ry,rz]);
}
function sampleGrid(grid,x,y,z,nx,ny,nz){
 if(x<0||x>1||y<0||y>1||z<0||z>1)return 0;
 const ax=x*(nx-1),ay=y*(ny-1),az=z*(nz-1),ix=Math.min(nx-2,Math.floor(ax)),iy=Math.min(ny-2,Math.floor(ay)),iz=Math.min(nz-2,Math.floor(az));
 const u=ax-ix,v=ay-iy,w=az-iz,i=ix+nx*(iy+ny*iz),dy=nx,dz=nx*ny;
 const a=(grid[i]*(1-u)+grid[i+1]*u)*(1-v)+(grid[i+dy]*(1-u)+grid[i+dy+1]*u)*v;
 const b=(grid[i+dz]*(1-u)+grid[i+dz+1]*u)*(1-v)+(grid[i+dz+dy]*(1-u)+grid[i+dz+dy+1]*u)*v;
 return a*(1-w)+b*w;
}
const sample=(grid,x,y,z)=>sampleGrid(grid,x,y,z,NX,NY,NZ);
const sampleLight=(grid,x,y,z)=>sampleGrid(grid,x,y,z,LX,LY,LZ);
// Polynomial smooth union removes creases where adjacent rising cells meet.
function smoothUnion(a,b,k){
 const h=clamp(.5+.5*(a-b)/k,0,1);
 return b+(a-b)*h+k*h*(1-h);
}
// Cornette-Shanks phase, bounded for stable highlights in this single-scatter approximation.
function sunPhase(mu){
 const g=.65,m=clamp(mu,-1,1);
 const p=1.5*(1-g*g)/(2+g*g)*(1+m*m)/Math.pow(1+g*g-2*g*m,1.5);
 return .72+.28*(1.25*p/(1+p/4));
}
function densityGrid(seed,detail,height,variation=0){
 const balls=variation>0?variedLobes(seed,height,clamp(variation,0,1)):lobes(seed,height),grid=new Float32Array(COUNT),noise=noiseApi.noise;
 // Bin cells conservatively, including the deformation and the 1.5-radius cutoff.
 const BX=8,BY=6,BZ=8,bins=Array.from({length:BX*BY*BZ},()=>[]);
 const bin=(v,n)=>clamp(Math.floor(v*n),0,n-1);
 for(const ball of balls){
  const [x,y,z,rx,ry,rz]=ball;
  for(let k=bin(z-1.5*rz-.02,BZ);k<=bin(z+1.5*rz+.02,BZ);k++)
   for(let j=bin(y-1.5*ry-.02,BY);j<=bin(y+1.5*ry+.02,BY);j++)
    for(let i=bin(x-1.5*rx-.02,BX);i<=bin(x+1.5*rx+.02,BX);i++)
     bins[i+BX*(j+BY*k)].push(ball);
 }
 for(let z=1;z<NZ-1;z++)for(let y=1;y<NY-1;y++)for(let x=1;x<NX-1;x++){
  const u=x/(NX-1),v=y/(NY-1),w=z/(NZ-1);let shape=-10;
  // Gentle coherent deformation keeps the shared base flatter than the towers.
  const rise=smooth(v/.25),wu=u+.018*rise*Math.sin(11*v+7*w),
   wv=v+.014*rise*Math.sin(9*u-8*w),ww=w+.018*rise*Math.sin(8*u+10*v);
  const nearby=bins[bin(u,BX)+BX*(bin(v,BY)+BY*bin(w,BZ))];
  for(const [a,b,c,rx,ry,rz] of nearby){
   const dx=(wu-a)/rx,dy=(wv-b)/ry,dz=(ww-c)/rz;
   const rr=dx*dx+dy*dy+dz*dz;
   if(rr>2.25)continue;
   const cell=1-Math.sqrt(rr);
   shape=shape<-.4?Math.max(shape,cell):smoothUnion(shape,cell,.07);
  }
  if(shape<-.5)continue;
  // Bend the finer eddies around the larger ones in local cloud space.
  // Both sunlight and camera rays use the same turbulent density field.
  const lift=noise(u*6,v*5,w*6,seed)-.5;
  const shear=noise(w*7+13,u*8,v*5,seed)-.5;
  const tx=u+detail*.095*shear,ty=v+detail*.10*lift,tz=w+detail*.075*(lift-shear);
  const roll=noise(tx*15+9,ty*11,tz*13,seed)-.5;
  const curl=noise((tx+roll*.035)*31,ty*23+4,(tz-roll*.03)*27,seed)-.5;
  const fine=noise(tx*59+4,ty*43,tz*49,seed)-.5;
  const base=.035+.032*noise(u*9,0,w*8,seed);
  const edge=.22*lift+detail*(.48*lift+.55*roll+.43*curl+.29*fine);
  const d=smooth((shape+edge+.025)/.17)*smooth((v-base)/.037)*smooth((1-v)/.045);
  // Leave pockets of clearer air between dense rising parcels.
  const moisture=smooth(.52+.85*shear+.6*roll+.38*curl);
  const core=1+detail*1.35*(moisture-.5);
  grid[idx(x,y,z)]=d*core*smooth(u/.035)*smooth((1-u)/.035)*smooth(w/.035)*smooth((1-w)/.035);
 }
 return grid;
}
function exitDistance(x,y,z,dx,dy,dz){
 let t=Infinity;
 for(const [p,d] of [[x,dx],[y,dy],[z,dz]])if(d>1e-15)t=Math.min(t,(1-p)/d);else if(d< -1e-15)t=Math.min(t,-p/d);
 return Math.max(0,t);
}
const condensationProfile=y=>smooth(y/.18)*(.22+.78*Math.sqrt(clamp(y,0,1)));
const extinction=8.4;
// Normalized clip age. Each field member has its own birth and evaporation
// times inside the configured lifetime. No simulation history is required.
function cloudAge(p,time){
 if(!(p.skyCloudLifetime>0))return null;
 const t=time/p.skyCloudLifetime;
 const start=p._birth??0,end=p._death??1;
 return clamp((t-start)/(end-start),0,1);
}
// Deposit a moving parcel across its eight neighbours for continuous sub-voxel motion.
function deposit(grid,x,y,z,mass){
 const i=Math.floor(x),j=Math.floor(y),k=Math.floor(z);
 if(i<1||j<1||k<1||i>=NX-2||j>=NY-2||k>=NZ-2)return;
 const u=x-i,v=y-j,w=z-k;
 for(let n=0;n<2;n++){
  const offset=idx(i,j,k+n),m=mass*(n?w:1-w),a=m*(1-v),b=m*v;
  grid[offset]+=a*(1-u);grid[offset+1]+=a*u;
  grid[offset+NX]+=b*(1-u);grid[offset+NX+1]+=b*u;
 }
}
// Locate the downstream edge relative to the actual cloud, even for off-centre seeds.
const moments=new WeakMap();
function cloudMoments(grid){
 if(moments.has(grid))return moments.get(grid);
 let mass=0,x=0,z=0,xx=0,zz=0,xz=0;
 for(let i=0;i<COUNT;i++){
  const r=grid[i];if(!r)continue;
  const a=(i%NX)/(NX-1)-.5,b=Math.floor(i/(NX*NY))/(NZ-1)-.5;
  mass+=r;x+=a*r;z+=b*r;xx+=a*a*r;zz+=b*b*r;xz+=a*b*r;
 }
 const value=[x,z,xx,zz,xz].map(v=>v/(mass||1));
 moments.set(grid,value);return value;
}
function evolve(grid,p,age,flow){
 const out=new Float32Array(COUNT),seed=p.skyCloudSeed,noise=noiseApi.noise;
 const rise=smooth(age/.42),shed=smooth((age-.38)/.38),dry=smooth((age-.47)/.53);
 const scale=.6+.4*rise-.24*shed,height=.23+.77*rise;
 const ax=flow[0],az=flow[1],gain=smooth(age/.28)*(1-dry)*scale*scale*height;
 const [cx,cz,xx,zz,xz]=cloudMoments(grid),center=cx*ax+cz*az;
 const deviation=Math.sqrt(Math.max(0,xx*ax*ax+zz*az*az+2*xz*ax*az-center*center));
 const split=center+.88*deviation;
 for(let k=1;k<NZ-1;k++)for(let j=1;j<NY-1;j++)for(let i=1;i<NX-1;i++){
  const rho=grid[idx(i,j,k)];if(!rho)continue;
  const x=i/(NX-1)-.5,y=j/(NY-1),z=k/(NZ-1)-.5;
  const cell=noise(x*6,y*5,z*6,seed^173)-.5;
  const curl=noise(x*16+cell,y*12,z*14,seed^397)-.5;
  const wet=.425+.58*cell+.44*curl+.16*Math.min(1,rho);
  const mass=rho*gain*smooth((wet-dry+.09)/.22)*smooth((rise-y*.65+.22*cell)/.24);
  if(mass<=0)continue;
  // Partition mass before transporting the detached piece. Stretching a
  // single set of voxels across the gap would leave a visible lattice.
  const edge=x*ax+z*az+.19*cell+.09*curl+.22*(y-.20)-split;
  const fringe=smooth((edge+.035)/.07);
  const drift=shed*(-.035+.036*y+.035*cell);
  const lift=.045*(1-rise)*rise*cell+shed*(.055+.075*cell+.012*curl);
  const u=.5+x*scale+ax*drift,v=.05+(y-.05)*height+lift,w=.5+z*scale+az*drift;
  const core=mass*(1-fringe)*smooth(Math.min(u,1-u,v,1-v,w,1-w)/.045);
  if(core>0)deposit(out,u*(NX-1),v*(NY-1),w*(NZ-1),core);
  if(fringe>0){
   const offset=shed*(.166+.024*cell);
   const a=u+ax*offset,b=v+shed*(.055+.012*curl),c=w+az*offset;
   const tail=mass*fringe*(1-.68*shed)*smooth(Math.min(a,1-a,b,1-b,c,1-c)/.055);
   if(tail>0)deposit(out,a*(NX-1),b*(NY-1),c*(NZ-1),tail);
  }
 }
 return out;
}

 // A broad ice anvil spreads downwind above the rising core.
 function stormGrid(base,seed){
  const grid=new Float32Array(COUNT),rnd=random(seed^0x7411),sign=rnd()<.5?-1:1,cz=.45+.10*rnd(),noise=noiseApi.noise;
  for(let z=1;z<NZ-1;z++)for(let y=1;y<NY-1;y++)for(let x=1;x<NX-1;x++){
   const u=x/(NX-1),v=y/(NY-1),w=z/(NZ-1);
   const core=sample(base,u,v/.94,w);
   let cap=0;
   if(v>.64){
    const dx=(u-(.5+sign*.13))/.34,dz=(w-cz)/.30;
    const top=.885-.035*Math.min(1,dx*dx+dz*dz),dy=(v-.825)/.075;
    const shape=1-dx*dx-dz*dz-dy*dy;
    if(shape>-.35){
     const n=noise(u*18,v*12,w*18,seed^719)-.5;
     cap=smooth((shape+n*.55)/.55)*smooth((top+.035-v)/.045)*.82;
    }
   }
   grid[idx(x,y,z)]=Math.max(core,cap);
  }
  return grid;
 }
function shapeVariation(p){return p._cloudShapeVariation??(p.skyCloudDistribution==="natural"?clamp(p.skyCloudShapeVariation||0,0,100)/100:0);}
function volume(p,sun,age){
 const width=p.skyCloudWidth,depth=p.skyCloudDepth,height=p.skyCloudThickness;
 // Condensing parcels change size continuously. Cache their optical-depth
 // grids by a reproducible, fine ratio and sun-direction approximation.
 const quantRatio=v=>Math.pow(2,Math.round(Math.log2(v)*16)/16);
 const rw=p._condensation?quantRatio(width/height):width/height,rd=p._condensation?quantRatio(depth/height):depth/height;
 const direction=p._condensation?sun.map(v=>Math.round(v*64)/64):sun;
 let flow=null;
 if(age!==null){
  const [vx,vz]=p._cloudFlow??[p.skyCloudWind,0];
  const x=vx/width,z=vz/depth,n=Math.hypot(x,z);
  flow=[(p._cloudMirrorX?-1:1)*(n?x/n:1),n?z/n:0];
 }
 const key=JSON.stringify([age,flow,p.skyCloudSeed,p.skyCloudDetail,p.skyCloudHeight,p._condensation?rw:rw.toFixed(6),p._condensation?rd:rd.toFixed(6),direction,!!p._condensation,!!p.skyCloudStorm,shapeVariation(p)]);
 if(volumes.has(key)){const v=volumes.get(key);volumes.delete(key);volumes.set(key,v);return v;}
 const shapeKey=JSON.stringify([p.skyCloudSeed,p.skyCloudDetail,p.skyCloudHeight,!!p.skyCloudStorm,shapeVariation(p)]);
 let grid=shapes.get(shapeKey);
 if(!grid){grid=densityGrid(p.skyCloudSeed,p.skyCloudDetail/100,p.skyCloudStorm?1:p.skyCloudHeight/100,shapeVariation(p));if(p.skyCloudStorm)grid=stormGrid(grid,p.skyCloudSeed);shapes.set(shapeKey,grid);if(shapes.size>48)shapes.delete(shapes.keys().next().value);}
 if(age!==null)grid=evolve(grid,p,age,flow);
 const light=new Float32Array(LX*LY*LZ);
 // The march parameter is in cloud-height units, so extinction scales with size.
 const dx=direction[0]/rw,dy=-direction[1],dz=direction[2]/rd;
 for(let z=0;z<LZ;z++)for(let y=0;y<LY;y++)for(let x=0;x<LX;x++){
  const i=x+LX*(y+LY*z),u=x/(LX-1),v=y/(LY-1),w=z/(LZ-1);
  // Evaluate even outside the cloud so interpolation at its edge retains shadow.
  const end=exitDistance(u,v,w,dx,dy,dz),step=end/12;let tau=0;
  for(let k=0;k<12;k++){const t=(k+.5)*step,vy=v+dy*t;tau+=sample(grid,u+dx*t,vy,w+dz*t)*(p._condensation?condensationProfile(vy):1)*step;}
  light[i]=tau*extinction;
 }
 const value={grid,light};volumes.set(key,value);if(volumes.size>64)volumes.delete(volumes.keys().next().value);return value;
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
// Clustered placement leaves clear areas between groups of rising cells.
function rndAge(seed,i){return random(seed^Math.imul(i,0x85ebca6b))();}
// Sample humid regions at several scales. A few independent cells break up
// the groups, while correlated height and size keep neighbours related.
function naturalInstances(p){
 const count=p.skyCloudCount;if(!count)return [];
 const rnd=random(p.skyCloudSeed^0x35e719ab),normal=()=>Math.sqrt(-2*Math.log(Math.max(1e-9,rnd())))*Math.cos(2*Math.PI*rnd());
 const groupCount=Math.min(count,Math.max(2,Math.ceil(Math.sqrt(count)*.65))),groups=[];
 for(let i=0;i<groupCount;i++){
  let x,z;
  for(let attempt=0;attempt<24;attempt++){
   x=rnd()-.5;z=rnd()-.5;
   if(groups.every(g=>Math.hypot(x-g.x,z-g.z)>.19))break;
  }
  const angle=(rnd()-.5)*1.1;
  groups.push({x,z,cos:Math.cos(angle),sin:Math.sin(angle),sx:.055+rnd()*.105,sz:.035+rnd()*.075,
   size:.72+rnd()*.56,weight:.4+rnd()});
 }
 const total=groups.reduce((a,g)=>a+g.weight,0),result=[],placed=[];
 const spanX=Math.max(1,p.skyCloudSpreadX),spanZ=Math.max(1,p.skyCloudSpreadZ),variation=p.skyCloudSizeVariation/100;
 for(let i=0;i<count;i++){
  let pick=rnd()*total,g=groups.at(-1);
  for(const candidate of groups){pick-=candidate.weight;if(pick<=0){g=candidate;break;}}
  const isolated=rnd()<.20;
  let best=null,bestGap=-1;
  for(let attempt=0;attempt<18;attempt++){
   const a=normal()*g.sx,b=normal()*g.sz;
   const x=isolated?rnd()-.5:g.x+a*g.cos-b*g.sin,z=isolated?rnd()-.5:g.z+a*g.sin+b*g.cos;
   if(Math.abs(x)>.5||Math.abs(z)>.5)continue;
   const gap=placed.reduce((m,q)=>Math.min(m,Math.hypot((x-q[0])*spanX/Math.max(1,p.skyCloudWidth),
    (z-q[1])*spanZ/Math.max(1,p.skyCloudDepth))),Infinity);
   if(gap>bestGap){best=[x,z];bestGap=gap;}
   if(gap>.48)break;
  }
  if(!best)best=[rnd()-.5,rnd()-.5];
  placed.push(best);
  const [x,z]=best,variant=Math.floor(rnd()*6),mirror=rnd()<.5;
  const humid=noiseApi.noise((x+.5)*3.1,.7,(z+.5)*3.1,p.skyCloudSeed^281);
  const scale=clamp(1+variation*((isolated?0:g.size-1)+normal()*.48+(humid-.5)*.7),1-variation,1+variation);
  const aspect=variation*(rnd()-.5)*.45;
  const altitude=clamp((humid-.5)*1.45+normal()*.25,-1,1);
  const timing=p.skyCloudLifetime>0?{_birth:i===0?0:rndAge(p.skyCloudSeed,i+401)*.25,_death:.73+rndAge(p.skyCloudSeed,i+903)*.27}:{};
  const morph=clamp(p.skyCloudShapeVariation||0,0,100)/100;
  const shapeSeed=(p.skyCloudSeed+(morph>0?i:variant)*104729)%1000000;
  const heightScale=morph>0?1+([.65,.8,.95,1.05,1.2,1.4][variant]-1)*(1-morph)
   +(.65+.75*rndAge(p.skyCloudSeed,i+2100)-1)*morph:[.65,.8,.95,1.05,1.2,1.4][variant];
  result.push({...p,...timing,skyCloudSeed:shapeSeed,_cloudMirrorX:mirror,_cloudShapeVariation:morph,
   skyCloudHeight:clamp(p.skyCloudHeight*heightScale,0,100),
   skyCloudX:p.skyCloudX+x*p.skyCloudSpreadX,skyCloudZ:p.skyCloudZ+z*p.skyCloudSpreadZ,
   skyCloudBase:p.skyCloudBase+altitude*p.skyCloudAltitudeVariation,
   skyCloudWidth:p.skyCloudWidth*scale*(1+aspect),skyCloudDepth:p.skyCloudDepth*scale*(1-aspect),
   skyCloudThickness:p.skyCloudThickness*scale*[.72,.85,.95,1.06,1.20,1.38][variant]});
 }
 return result;
}
function instances(p){
 if(p.skyCloudMode==="field"&&p.skyCloudDistribution==="natural")return naturalInstances(p);
 if(p.skyCloudMode!=="field")return [p];
 const count=p.skyCloudCount;if(!count)return [];
 const rnd=random(p.skyCloudSeed^0x6d2b79f5),groups=Array.from({length:Math.min(5,Math.max(2,Math.ceil(count/5)))},()=>[rnd()-.5,rnd()-.5]);
 const placed=[],result=[];
 for(let i=0;i<count;i++){
  const scale=1+(rnd()*2-1)*p.skyCloudSizeVariation/100;let best=null,bestGap=-1;
  for(let attempt=0;attempt<20;attempt++){
   const group=groups[Math.floor(rnd()*groups.length)],cluster=rnd()<.70;
   const x=cluster?group[0]+(rnd()+rnd()-1)*.40:rnd()-.5,z=cluster?group[1]+(rnd()+rnd()-1)*.25:rnd()-.5;
   if(Math.abs(x)>.5||Math.abs(z)>.5)continue;
   const gap=placed.reduce((m,q)=>Math.min(m,Math.hypot((x-q[0])*p.skyCloudSpreadX/Math.max(1,p.skyCloudWidth),(z-q[1])*p.skyCloudSpreadZ/Math.max(1,p.skyCloudDepth))),Infinity);
   if(gap>bestGap){best=[x,z];bestGap=gap;}if(gap>1.05)break;
  }
  if(!best)best=[rnd()-.5,rnd()-.5];placed.push(best);
  const variant=Math.floor(rnd()*6),mirror=rnd()<.5;
  const localHeight=clamp((noiseApi.noise((best[0]+.5)*2.2,.4,(best[1]+.5)*2.2,p.skyCloudSeed)-.5)*1.4+(rnd()*2-1)*.3,-1,1);
  // Share animated volumes across repeated variants without disturbing the placement RNG.
  const timing=p.skyCloudLifetime>0?{_birth:variant===0?0:rndAge(p.skyCloudSeed,variant)*.23,
   _death:variant===0?1:1-rndAge(p.skyCloudSeed,variant+64)*.23}:{};
  result.push({...p,...timing,skyCloudSeed:(p.skyCloudSeed+variant*104729)%1000000,_cloudMirrorX:mirror,
   skyCloudHeight:clamp(p.skyCloudHeight*[.65,.8,.95,1.05,1.2,1.4][variant],0,100),
   skyCloudX:p.skyCloudX+best[0]*p.skyCloudSpreadX,
   skyCloudZ:p.skyCloudZ+best[1]*p.skyCloudSpreadZ,
   skyCloudBase:p.skyCloudBase+localHeight*p.skyCloudAltitudeVariation,
   skyCloudWidth:p.skyCloudWidth*scale,skyCloudDepth:p.skyCloudDepth*scale,
   skyCloudThickness:p.skyCloudThickness*scale*[.72,.85,.95,1.06,1.20,1.38][variant]});
 }
 return result;
}
// Start the next cloud while its predecessor is breaking up. An interval
// greater than half a lifetime bounds the number alive in each slot to two.
const generationInterval=.60;
function generations(cloud,time,field=cloud){
 if(!cloud.skyCloudRegenerate||!(cloud.skyCloudLifetime>0)||time<0)return [{cloud,time}];
 const interval=cloud.skyCloudLifetime*generationInterval;
 const latest=Math.floor(time/interval);
 if(!Number.isSafeInteger(latest))return [];
 const result=[];
 const local=Math.max(0,time-latest*interval);
 for(const index of latest===0?[0]:[latest-1,latest]){
  const age=local+(index===latest?0:interval);
  const progress=cloudAge(cloud,age);
  if(progress===0||progress===1)continue;
  if(index===0){result.push({cloud,time:age});continue;}

  // Use the seed and generation number directly so scrubbing needs no history.
  const angle=rndAge(cloud.skyCloudSeed,0x6bd)*Math.PI*2+index*2.399963229728653;
  const x=cloud.skyCloudX+.66*cloud.skyCloudWidth*Math.cos(angle);
  const z=cloud.skyCloudZ+.52*cloud.skyCloudDepth*Math.sin(angle);
  result.push({time:age,cloud:{
   ...cloud,
   skyCloudSeed:(cloud.skyCloudSeed+(index%1000000)*7919)%1000000,
   skyCloudX:field.skyCloudMode==="field"?clamp(x,field.skyCloudX-field.skyCloudSpreadX/2,field.skyCloudX+field.skyCloudSpreadX/2):x,
   skyCloudZ:field.skyCloudMode==="field"?clamp(z,field.skyCloudZ-field.skyCloudSpreadZ/2,field.skyCloudZ+field.skyCloudSpreadZ/2):z
  }});
 }
 return result;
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
// Relative motion of neighbouring clouds allows their volumes to meet and part.
function interactionMotion(p,time){
 const phase=rndAge(p.skyCloudSeed,23)*Math.PI*2;
 const speed=p.skyCloudSpeed/100;
 return {...p,skyCloudX:p.skyCloudX+Math.sin(time*speed*.35+phase)*p.skyCloudWidth*.42,
  skyCloudZ:p.skyCloudZ+Math.cos(time*speed*.28+phase)*p.skyCloudDepth*.30};
}
function overlap(a,b){
 return [0,1,2].every(i=>a.lo[i]<b.hi[i]&&b.lo[i]<a.hi[i]);
}
// Regrid two overlapping clouds in world space and integrate their combined
// optical depth. The original volumes are retained outside the overlap.
function joinedVolume(parts,sun){
 const boxes=parts.map(({p,t})=>bounds(p,t));
 const lo=[0,1,2].map(i=>Math.min(...boxes.map(b=>b.lo[i])));
 const hi=[0,1,2].map(i=>Math.max(...boxes.map(b=>b.hi[i])));
 const size=hi.map((v,i)=>v-lo[i]);
 const sources=parts.map(({p,t},i)=>({
  p,t,box:boxes[i],grid:volume(p,p._cloudMirrorX?[-sun[0],sun[1],sun[2]]:sun,cloudAge(p,t)).grid
 }));
 const grid=new Float32Array(COUNT);
 for(let z=1;z<NZ-1;z++)for(let y=1;y<NY-1;y++)for(let x=1;x<NX-1;x++){
  const world=[lo[0]+x/(NX-1)*size[0],hi[1]-y/(NY-1)*size[1],lo[2]+z/(NZ-1)*size[2]];
  let density=0;
  for(const {p,t,box,grid:source} of sources){
   const span=box.hi.map((v,i)=>v-box.lo[i]);
   const u=(world[0]-box.lo[0])/span[0],v=(box.hi[1]-world[1])/span[1],w=(world[2]-box.lo[2])/span[2];
   const rho=sample(source,p._cloudMirrorX?1-u:u,v,w)*(p._condensation?condensationProfile(v):1)*p.skyCloudDensity/65;
   density+=rho;
  }
  grid[idx(x,y,z)]=Math.min(2,density);
 }
 const light=new Float32Array(LX*LY*LZ);
 const dx=sun[0]*size[1]/size[0],dy=-sun[1],dz=sun[2]*size[1]/size[2];
 for(let z=0;z<LZ;z++)for(let y=0;y<LY;y++)for(let x=0;x<LX;x++){
  const u=x/(LX-1),v=y/(LY-1),w=z/(LZ-1),step=exitDistance(u,v,w,dx,dy,dz)/12;
  let tau=0;
  for(let k=0;k<12;k++){
   const t=(k+.5)*step;
   tau+=sample(grid,u+dx*t,v+dy*t,w+dz*t)*step;
  }
  light[x+LX*(y+LY*z)]=tau*extinction;
 }
 return {box:{lo,hi},grid,light};
}
function raster(p,time,origin,basis,f,width,height,w,h,sun,fade=1,air=null,joined=null){
 const out=new Uint8ClampedArray(w*h*4);if(p.skyCloudDensity<=0||fade<=0)return out;
 const age=cloudAge(p,time);if(age===0||age===1)return out;
 const box=joined?.box??bounds(p,time),rect=screenBounds(box,origin,basis,f,width,height,w,h);if(!rect)return out;
 const {lo,hi}=box,size=hi.map((v,i)=>v-lo[i]),v=joined??volume(p,p._cloudMirrorX?[-sun[0],sun[1],sun[2]]:sun,age),density=joined?1:p.skyCloudDensity/65;
 const flash=stormStrike(p,time)?.pulse||0;
 const phase=time*p.skyCloudSpeed*.012,amp=Math.sin(phase)*.014,amp2=Math.sin(phase*.73)*.012;
 // Fade sub-grid turbulence below pixel scale for distant clouds.
 const distance=Math.max(1,Math.hypot(...lo.map((v,k)=>v+size[k]/2-origin[k])));
 const pixels=f*h/height*Math.min(...size)/distance;
 const micro=joined?0:p.skyCloudDetail/100*smooth((pixels-50)/140),noise=noiseApi.noise;
 const sunset=p.skyCloudSunset/100,tint=[1,1-.30*sunset,1-.55*sunset];
 for(let py=rect[1];py<rect[3];py++)for(let px=rect[0];px<rect[2];px++){
  const sx=(px+.5)*width/w-width/2,sy=(py+.5)*height/h-height/2,a=sx/f,b=sy/f,n=Math.hypot(a,b,1);
  const d=[0,1,2].map(i=>(a*basis[i][0]+b*basis[i][1]+basis[i][2])/n),hit=intersect(origin,d,lo,hi);if(!hit)continue;
  const step=(hit[1]-hit[0])/48,dt=step/size[1],phaseGain=sunPhase(d[0]*sun[0]+d[1]*sun[1]+d[2]*sun[2]);let trans=1,r=0,g=0,bl=0;
  // Keep the same optical path across density edits, including nearly opaque rays.
  for(let k=0;k<48;k++){
   const t=hit[0]+(k+.5)*step,x=(origin[0]+d[0]*t-lo[0])/size[0],y=(hi[1]-(origin[1]+d[1]*t))/size[1],z=(origin[2]+d[2]*t-lo[2])/size[2];
   const warped=x+amp*Math.sin(y*9+z*5),u=p._cloudMirrorX?1-warped:warped,q=z+amp2*Math.sin(x*8+y*6);
   let rho=sample(v.grid,u,y,q);
   if(rho<.001)continue;
   if(micro>0){
    const eddy=noise(u*46+y*23,y*36-q*14,q*40+phase,p.skyCloudSeed)-.5;
    const fringe=noise(u*117-q*28,y*78+eddy*1.8,q*94+u*27-phase,p.skyCloudSeed)-.5;
    const variation=micro*(eddy*1.6+fringe*1.1);
    rho=Math.max(0,rho+variation*Math.min(1,rho*4)*(1-.65*Math.min(1,rho)));
   }
   if(p._condensation)rho*=condensationProfile(y);
   if(rho<.001)continue;
   const alpha=1-Math.exp(-rho*dt*extinction*density),lightSample=sampleLight(v.light,u,y,q),
    lit=Math.exp(-lightSample*density),weight=trans*alpha;
   const direct=1.25*lit*phaseGain*(p.skyCloudStorm ? .72 : 1),ambient=(.088+.14*y)*(p.skyCloudStorm ? .72 : 1)+flash*.8*Math.max(0,1-Math.abs(y-.45)*1.3);
   // Longer attenuation lengths approximate soft higher-order illumination.
   const diffuse=.11*Math.sqrt(lit)+.055*Math.sqrt(Math.sqrt(lit));
   r+=weight*(ambient*.69+(direct+diffuse)*tint[0]);g+=weight*(ambient+(direct+diffuse)*tint[1]);bl+=weight*(ambient*1.72+(direct+diffuse)*tint[2]);trans*=1-alpha;
  }
  const alpha=1-trans;if(alpha<.001)continue;const i=(py*w+px)*4;
  const rgb=[r,g,bl];for(let c=0;c<3;c++){
   const linear=rgb[c]/alpha;
   const value=255*Math.sqrt(linear<.82?linear:1-.18*Math.exp(-((linear-.82)/.18)));out[i+c]=air?value*(1-air.strength)+air.color[c]*air.strength:value;
  }
  out[i+3]=255*alpha*clamp(fade,0,1);
 }
 return out;
}

function stormRandom(seed,n){return random((seed^Math.imul(n|0,0x9e3779b1))>>>0);}
function stormActivity(p,time){
 const age=cloudAge(p,time);
 return age===null?1:smooth((age-.27)/.30)*(1-smooth((age-.72)/.28));
}
function stormStrike(p,time){
 if(!p.skyCloudStorm||!p.skyCloudStormLightning||time<0||stormActivity(p,time)<.55)return null;
 const interval=Math.max(1,p.skyCloudStormInterval),cycle=Math.floor(time/interval);
 if(!Number.isSafeInteger(cycle))return null;
 const rnd=stormRandom(p.skyCloudSeed,cycle+1),elapsed=time-cycle*interval-interval*(.12+.55*rnd());
 if(elapsed<0||elapsed>=.38)return null;
 const pulse=Math.max(Math.exp(-elapsed*28),elapsed>=.09?Math.exp(-(elapsed-.09)*24)*.78:0,
  elapsed>=.22?Math.exp(-(elapsed-.22)*30)*.56:0);
 const x=p.skyCloudX+p.skyCloudWind*100*time,z=p.skyCloudZ,base=-p.skyCloudBase,ground=-p.skyCloudStormGround;
 if(ground<=base)return null;
 const start=[x+(rnd()-.5)*p.skyCloudWidth*.25,base-p.skyCloudThickness*.62,z+(rnd()-.5)*p.skyCloudDepth*.2];
 const end=[x+(rnd()-.5)*p.skyCloudWidth*.65,ground,z+(rnd()-.5)*p.skyCloudDepth*.5];
 function jagged(a,b,amplitude,depth){
  if(!depth)return [a,b];
  const mid=a.map((v,i)=>(v+b[i])*.5+(i===1?0:(rnd()*2-1)*amplitude));
  return [...jagged(a,mid,amplitude*.55,depth-1).slice(0,-1),...jagged(mid,b,amplitude*.55,depth-1)];
 }
 const main=jagged(start,end,Math.min(p.skyCloudWidth,(ground-start[1]))*.12,4),branches=[];
 for(const at of [5,9,12]){
  const a=main[at],length=(ground-a[1])*(.22+.26*rnd());
  const b=[a[0]+(rnd()<.5?-1:1)*length*.46,a[1]+length,a[2]+(rnd()-.5)*length*.5];
  branches.push(jagged(a,b,length*.10,2));
 }
 return {pulse,main,branches};
}
// Project the same world-space weather into preview and fixed-frame canvases.
function stormProject(point,origin,basis,f,width,height,w,h){
 const v=point.map((n,i)=>n-origin[i]);
 const q=[0,1,2].map(k=>basis[0][k]*v[0]+basis[1][k]*v[1]+basis[2][k]*v[2]);
 if(q[2]<=1e-6)return null;
 return [(width/2+f*q[0]/q[2])*w/width,(height/2+f*q[1]/q[2])*h/height,q[2]];
}
function stormRain(p,time){
 if(!p.skyCloudStorm||!(p.skyCloudStormRain>0)||time<0)return [];
 const top=-p.skyCloudBase,bottom=-p.skyCloudStormGround,height=bottom-top;
 if(height<=0)return [];
 const rnd=stormRandom(p.skyCloudSeed,781),count=Math.round(180*p.skyCloudStormRain/100*stormActivity(p,time)),drops=[];
 const x=p.skyCloudX+p.skyCloudWind*100*time,z=p.skyCloudZ;
 const speed=Math.max(700,height*.32);
 for(let i=0;i<count;i++){
  const a=rnd()*Math.PI*2,rad=Math.sqrt(rnd()),phase=rnd(),depth=(rnd()-.5)*.18;
  const fall=((phase+time*speed*(.8+.4*rnd())/height)%1+1)%1;
  const y=top+fall*height,drift=fall*height*.12;
  const px=x+Math.cos(a)*rad*p.skyCloudWidth*.31+drift,pz=z+Math.sin(a)*rad*p.skyCloudDepth*.30;
  const len=Math.min(height*.06,1800)*(.6+.7*rnd());
  drops.push([[px,y,pz+depth*p.skyCloudDepth*.1],[px+len*.12,y+len,pz+depth*p.skyCloudDepth*.1]]);
 }
 return drops;
}
function paintStorm(ctx,p,time,origin,basis,f,width,height,w,h,foreground,fade){
 if(!p.skyCloudStorm)return;
 const project=v=>stormProject(v,origin,basis,f,width,height,w,h);
 ctx.save();ctx.globalAlpha=clamp(fade,0,1);
 if(!foreground){
  ctx.strokeStyle="rgba(177,198,218,.42)";ctx.lineWidth=.8;ctx.beginPath();
  for(const [a,b] of stormRain(p,time)){
   const u=project(a),v=project(b);if(!u||!v)continue;
   ctx.moveTo(u[0],u[1]);ctx.lineTo(v[0],v[1]);
  }
  ctx.stroke();
 }else{
  const strike=stormStrike(p,time);
  if(strike){
   ctx.globalAlpha*=strike.pulse;ctx.lineJoin="round";ctx.lineCap="round";
   const paths=[strike.main,...strike.branches];
   for(const [color,thickness] of [["rgba(122,169,255,.28)",6],["#c5dcff",2],["#ffffff",1]]){
    ctx.strokeStyle=color;ctx.lineWidth=thickness;ctx.beginPath();
    for(const path of paths){
     let connected=false;
     for(const point of path){const q=project(point);if(!q){connected=false;continue;}
      if(connected)ctx.lineTo(q[0],q[1]);else ctx.moveTo(q[0],q[1]);connected=true;
     }
    }
    ctx.stroke();
   }
  }
 }
 ctx.restore();
}
function paint(canvas,ctx,rows,cameraFor,basisFor,width,height,w,h,sunFor,airFor=null,weatherFor=null){
 if(!rows.length)return false;
 let cached=surfaces.get(canvas);
 const rw=Math.max(1,Math.round(w*Math.min(1,800/Math.max(w,h)))),rh=Math.max(1,Math.round(h*Math.min(1,800/Math.max(w,h))));
 if(!cached){cached={surface:canvas.ownerDocument.createElement("canvas"),scratch:canvas.ownerDocument.createElement("canvas")};surfaces.set(canvas,cached);}
 const surface=cached.surface;
 const scratch=cached.scratch;
 if(surface.width!==rw||surface.height!==rh){surface.width=rw;surface.height=rh;cached.key=null;}
 if(scratch.width!==rw||scratch.height!==rh){scratch.width=rw;scratch.height=rh;}
 const g=surface.getContext("2d");if(!g)return false;
 const ordered=[];
 for(const row of rows){
  const rig=cameraFor(row),time=row.time||0,origin=[rig.x,-rig.y,rig.z],basis=basisFor(rig).map(b=>[b.x,b.y,b.distance]);
  const f=height/(2*Math.tan(rig.fov*Math.PI/360))*rig.zoom/100,fade=row.envFade??1;
  const settings=row.item.props;
  for(const [i,slot] of instances(settings).entries())for(const {cloud:initial,time:t} of generations(slot,time,settings)){
   let p=weatherFor?weatherFor(row,initial,t):initial;
   if(settings.skyCloudInteractions&&settings.skyCloudMode==="field")p=interactionMotion(p,time);
   const age=cloudAge(p,t);if(p.skyCloudDensity<=0||fade<=0||age===0||age===1)continue;
   const box=bounds(p,t),cull={lo:[...box.lo],hi:[...box.hi]};
   if(p.skyCloudStorm){
    const ground=-p.skyCloudStormGround,fall=Math.max(0,ground-cull.hi[1]);
    cull.lo[0]-=p.skyCloudWidth*.2;cull.hi[0]+=fall*.12+p.skyCloudWidth*.2;
    cull.hi[1]+=fall;
   }
   if(!screenBounds(cull,origin,basis,f,width,height,rw,rh))continue;
   const elev=p.skyCloudSun/100*Math.PI/2,raw=sunFor(row)||[Math.cos(elev)*.7071,-Math.sin(elev),Math.cos(elev)*.7071],len=Math.hypot(...raw)||1,sun=raw.map(v=>v/len);
   const dist=Math.hypot(...box.lo.map((v,k)=>(v+box.hi[k])/2-origin[k]));
   const ray=box.lo.map((v,k)=>((v+box.hi[k])/2-origin[k])/(dist||1)),sky=airFor?.(ray);
   const air=sky?{color:sky.color,strength:(1-Math.exp(-dist/2000000*(.35+1.8*sky.haze)))*sky.opacity}:null;
   ordered.push({id:row.id,i,p,t,origin,basis,f,sun,fade,dist,air});
  }
 }
 // Pair overlapping members of the same field. Each member participates
 // in at most one pair per frame, in stable placement order.
 const paired=new Set(),combined=[];
 for(let i=0;i<ordered.length;i++){
  if(paired.has(i))continue;
  const a=ordered[i];
  if(!a.p.skyCloudInteractions||a.p.skyCloudMode!=="field"){combined.push(a);continue;}
  const j=ordered.findIndex((b,k)=>k>i&&!paired.has(k)&&b.id===a.id&&overlap(bounds(a.p,a.t),bounds(b.p,b.t)));
  if(j<0){combined.push(a);continue;}
  const b=ordered[j];paired.add(j);
  const parts=[{p:a.p,t:a.t},{p:b.p,t:b.t}];
  combined.push({...a,parts,dist:(a.dist+b.dist)/2});
 }
 ordered.length=0;ordered.push(...combined);
 ordered.sort((a,b)=>b.dist-a.dist||a.id-b.id||a.i-b.i);
 const key=JSON.stringify([width,height,rw,rh,ordered]);
 if(cached.key!==key){
  g.clearRect(0,0,rw,rh);const s=scratch.getContext("2d");if(!s)return false;
  for(const {p,t,origin,basis,f,sun,fade,air,parts} of ordered){
   paintStorm(g,p,t,origin,basis,f,width,height,rw,rh,false,fade);
   const pixels=s.createImageData(rw,rh);
   const joined=parts?joinedVolume(parts,sun):null;
   const renderProps=joined?{...p,skyCloudLifetime:0,skyCloudDensity:65,_cloudMirrorX:false,_condensation:false}:p;
   pixels.data.set(raster(renderProps,parts?0:t,origin,basis,f,width,height,rw,rh,sun,fade,air,joined));
   s.putImageData(pixels,0,0);g.drawImage(scratch,0,0);
   paintStorm(g,p,t,origin,basis,f,width,height,rw,rh,true,fade);
  }
  cached.key=key;
 }
 if(!ordered.length)return false;
 ctx.save();ctx.globalCompositeOperation="source-over";ctx.imageSmoothingEnabled=true;ctx.drawImage(surface,0,0,w,h);ctx.restore();return true;
}
// Prepare the same bounded density fields used for visible clouds.
function shadowSources(rows,weatherFor){
 const result=[];
 for(const row of rows){
  const time=row.time||0,settings=row.item.props;
  for(const slot of instances(settings))for(const entry of generations(slot,time,settings)){
   let p=weatherFor?weatherFor(row,entry.cloud,entry.time):entry.cloud;
   if(settings.skyCloudInteractions&&settings.skyCloudMode==="field")p=interactionMotion(p,time);
   const age=cloudAge(p,entry.time);
   if(p.skyCloudDensity>0&&age!==0&&age!==1){result.push({p,t:entry.time});if(result.length===12)return result;}
  }
 }
 return result;
}
function shadowSampler(sources){
 const prepared=sources.map(({p,t})=>({p,box:bounds(p,t),grid:volume(p,[0,-1,0],cloudAge(p,t)).grid}));
 return (point,direction)=>{
  let optical=0;
  for(const {p,box,grid} of prepared){
   const hit=intersect(point,direction,box.lo,box.hi);if(!hit)continue;
   const size=box.hi.map((v,i)=>v-box.lo[i]),step=(hit[1]-hit[0])/8;
   for(let i=0;i<8;i++){
    const t=hit[0]+(i+.5)*step;
    const x=(point[0]+direction[0]*t-box.lo[0])/size[0];
    const y=(box.hi[1]-point[1]-direction[1]*t)/size[1];
    const z=(point[2]+direction[2]*t-box.lo[2])/size[2];
    optical+=sample(grid,p._cloudMirrorX?1-x:x,y,z)*(p._condensation?condensationProfile(y):1)
     *p.skyCloudDensity/65*extinction*step/size[1];
   }
  }
  return Math.exp(-optical);
 };
}
// Project cloud extinction onto the ground plane along the sun direction.
// Receivers below the lowest cloud can reuse this field at any elevation.
const groundMaps=new Map(),groundMapRefs=new WeakMap();
function groundShadowMap(shadow){
 if(groundMapRefs.has(shadow))return groundMapRefs.get(shadow);
 const key=JSON.stringify(shadow);
 if(groundMaps.has(key)){const map=groundMaps.get(key);groundMaps.delete(key);groundMaps.set(key,map);groundMapRefs.set(shadow,map);return map;}
 const d=shadow.direction;
 if(!(d[1]>.0001))return null;
 const sources=shadow.sources.filter(({p,t})=>p.skyCloudBase>0&&cloudAge(p,t)!==0&&cloudAge(p,t)!==1);
 if(!sources.length)return null;
 let x0=Infinity,z0=Infinity,x1=-Infinity,z1=-Infinity,maxY=Infinity;
 for(const {p,t} of sources){
  const box=bounds(p,t);maxY=Math.min(maxY,p.skyCloudBase);
  for(const x of [box.lo[0],box.hi[0]])for(const y of [box.lo[1],box.hi[1]])for(const z of [box.lo[2],box.hi[2]]){
   const gx=x+d[0]*y/d[1],gz=z+d[2]*y/d[1];
   x0=Math.min(x0,gx);x1=Math.max(x1,gx);z0=Math.min(z0,gz);z1=Math.max(z1,gz);
  }
 }
 const px=Math.max(1,(x1-x0)*.02),pz=Math.max(1,(z1-z0)*.02);
 x0-=px;x1+=px;z0-=pz;z1+=pz;
 const size=128,data=new Uint8Array(size*size*4),sampleShadow=shadowSampler(sources),dir=[d[0],-d[1],d[2]];
 for(let z=0;z<size;z++)for(let x=0;x<size;x++){
  const v=Math.round(255*sampleShadow([x0+(x+.5)/size*(x1-x0),0,z0+(z+.5)/size*(z1-z0)],dir));
  const i=(z*size+x)*4;data[i]=data[i+1]=data[i+2]=v;data[i+3]=255;
 }
 const map={size,data,bounds:[x0,z0,1/(x1-x0),1/(z1-z0)],direction:d,maxY};
 groundMapRefs.set(shadow,map);groundMaps.set(key,map);if(groundMaps.size>4)groundMaps.delete(groundMaps.keys().next().value);
 return map;
}
function groundTransmission(map,point){
 if(!map||point[1]>=map.maxY)return 1;
 const [dx,dy,dz]=map.direction,x=point[0]-dx*point[1]/dy,z=point[2]-dz*point[1]/dy;
 const u=(x-map.bounds[0])*map.bounds[2],v=(z-map.bounds[1])*map.bounds[3];
 if(u<=0||u>=1||v<=0||v>=1)return 1;
 const fx=clamp(u*map.size-.5,0,map.size-1),fz=clamp(v*map.size-.5,0,map.size-1);
 const ix=Math.floor(fx),iz=Math.floor(fz),jx=Math.min(ix+1,map.size-1),jz=Math.min(iz+1,map.size-1);
 const at=(a,b)=>map.data[(b*map.size+a)*4]/255;
 const mix=(a,b,t)=>a+(b-a)*t;
 return mix(mix(at(ix,iz),at(jx,iz),fx-ix),mix(at(ix,jz),at(jx,jz),fx-ix),fz-iz);
}
const api={stormGrid,stormActivity,stormStrike,stormRain,stormProject,groundTransmission,groundShadowMap,shadowSources,shadowSampler,sample,densityGrid,sunPhase,bounds,instances,generations,interactionMotion,overlap,joinedVolume,intersect,raster,paint};if(typeof module==="object"&&module.exports)module.exports=api;else root.TokieCumulus=api;
})(globalThis);
