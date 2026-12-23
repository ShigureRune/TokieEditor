/* Deterministic, bounded world-space cumulus volume. Coordinates use legacy Y-down. */
(function(root){
"use strict";
const noiseApi=typeof module==="object"&&module.exports?require("./tokie-volume-fog.js"):root.TokieVolumeFog;
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x)),smooth=x=>{x=clamp(x,0,1);return x*x*(3-2*x);};
const NX=96,NY=68,NZ=76,COUNT=NX*NY*NZ,volumes=new Map(),shapes=new Map(),surfaces=new WeakMap();
const idx=(x,y,z)=>x+NX*(y+NY*z);
function random(seed){let s=seed>>>0;return ()=>{s=(Math.imul(s,1664525)+1013904223)>>>0;return s/4294967296;};}
function sampleGrid(grid,x,y,z,nx,ny,nz){
 if(x<0||x>1||y<0||y>1||z<0||z>1)return 0;
 const ax=x*(nx-1),ay=y*(ny-1),az=z*(nz-1),ix=Math.min(nx-2,Math.floor(ax)),iy=Math.min(ny-2,Math.floor(ay)),iz=Math.min(nz-2,Math.floor(az));
 const u=ax-ix,v=ay-iy,w=az-iz,i=ix+nx*(iy+ny*iz),dy=nx,dz=nx*ny;
 const a=(grid[i]*(1-u)+grid[i+1]*u)*(1-v)+(grid[i+dy]*(1-u)+grid[i+dy+1]*u)*v;
 const b=(grid[i+dz]*(1-u)+grid[i+dz+1]*u)*(1-v)+(grid[i+dz+dy]*(1-u)+grid[i+dz+dy+1]*u)*v;
 return a*(1-w)+b*w;
}
const sample=(grid,x,y,z)=>sampleGrid(grid,x,y,z,NX,NY,NZ);
// Cornette-Shanks phase, bounded for stable highlights in this single-scatter approximation.
function sunPhase(mu){
 const g=.65,m=clamp(mu,-1,1);
 const p=1.5*(1-g*g)/(2+g*g)*(1+m*m)/Math.pow(1+g*g-2*g*m,1.5);
 return .72+.28*(1.25*p/(1+p/4));
}
// Periodic cellular volume, generated once. Coordinates below are in cells.
// The cloud field uses independent seeded offsets and several spatial scales.
let cellularData=null;
const CELL_RES=48,CELL_PERIOD=8;
function cellularTile(){
 if(cellularData)return cellularData;
 const size=CELL_RES,period=CELL_PERIOD,features=new Float32Array(period**3*3);
 const hash=(x,y,z,s)=>{
  let h=Math.imul(x+17,0x45d9f3b)^Math.imul(y+31,0x27d4eb2d)^Math.imul(z+47,0x165667b1)^s;
  h=Math.imul(h^(h>>>16),0x7feb352d);h=Math.imul(h^(h>>>15),0x846ca68b);return ((h^(h>>>16))>>>0)/4294967296;
 };
 for(let z=0;z<period;z++)for(let y=0;y<period;y++)for(let x=0;x<period;x++){
  const i=3*(x+period*(y+period*z));
  features[i]=hash(x,y,z,31);features[i+1]=hash(x,y,z,127);features[i+2]=hash(x,y,z,719);
 }
 const tile=new Float32Array(size**3),wrap=x=>(x%period+period)%period;
 for(let z=0;z<size;z++)for(let y=0;y<size;y++)for(let x=0;x<size;x++){
  const u=x*period/size,v=y*period/size,w=z*period/size,ix=Math.floor(u),iy=Math.floor(v),iz=Math.floor(w);
  let nearest=4;
  for(let c=-1;c<=1;c++)for(let b=-1;b<=1;b++)for(let a=-1;a<=1;a++){
   const k=3*(wrap(ix+a)+period*(wrap(iy+b)+period*wrap(iz+c)));
   const dx=ix+a+features[k]-u,dy=iy+b+features[k+1]-v,dz=iz+c+features[k+2]-w;
   nearest=Math.min(nearest,dx*dx+dy*dy+dz*dz);
  }
  tile[x+size*(y+size*z)]=clamp(1-Math.sqrt(nearest)*.87,0,1);
 }
 cellularData=tile;return tile;
}
function cellular(x,y,z){
 const tile=cellularTile(),s=CELL_RES,k=s/CELL_PERIOD;
 const wrap=v=>((v%s)+s)%s;
 const a=wrap(x*k),b=wrap(y*k),c=wrap(z*k),ix=Math.floor(a),iy=Math.floor(b),iz=Math.floor(c);
 const u=a-ix,v=b-iy,w=c-iz,jx=(ix+1)%s,jy=(iy+1)%s,jz=(iz+1)%s;
 const plane=(h)=>(tile[ix+s*(iy+s*h)]*(1-u)+tile[jx+s*(iy+s*h)]*u)*(1-v)
  +(tile[ix+s*(jy+s*h)]*(1-u)+tile[jx+s*(jy+s*h)]*u)*v;
 return plane(iz)*(1-w)+plane(jz)*w;
}
// Sculpt a density envelope with cellular eddies. Smaller cells erode the
// boundary more strongly than the interior, leaving rounded, layered billows.
function cloudSculpt(source,seed,detail){
 const out=new Float32Array(COUNT),noise=noiseApi.noise,offset=(seed>>>0)%997*.071;
 // Conservatively dilate each occupied scanline by maximum warp and one
 // interpolation cell. Empty regions never need any of the six noises.
 const left=new Uint8Array(NY*NZ).fill(NX),right=new Uint8Array(NY*NZ);
 const padX=Math.ceil(.12*(NX-1))+1,padY=Math.ceil(.093*(NY-1))+1,padZ=Math.ceil(.135*(NZ-1))+1;
 for(let z=1;z<NZ-1;z++)for(let y=1;y<NY-1;y++){
  let lo=1,hi=NX-2;
  const i=idx(0,y,z);
  while(lo<=hi&&!source[i+lo])lo++;
  if(lo>hi)continue;
  while(!source[i+hi])hi--;
  lo=Math.max(1,lo-padX);hi=Math.min(NX-2,hi+padX);
  for(let k=Math.max(1,z-padZ);k<=Math.min(NZ-2,z+padZ);k++){
   const end=k*NY+Math.min(NY-2,y+padY);
   for(let j=k*NY+Math.max(1,y-padY);j<=end;j++){
    left[j]=Math.min(left[j],lo);right[j]=Math.max(right[j],hi);
   }
  }
 }
 for(let z=1;z<NZ-1;z++)for(let y=1;y<NY-1;y++)for(let x=left[z*NY+y];x<=right[z*NY+y];x++){
  const u=x/(NX-1),v=y/(NY-1),w=z/(NZ-1);
  const a=noise(u*4+offset,v*3,w*4,seed^71)-.5,b=noise(w*5,v*4+offset,u*5,seed^93)-.5;
  const rise=smooth(v/.32);
  const curl=noise(u*14+3*b,v*8+offset,w*11+2*a,seed^51)-.5;
  const qx=u+a*.17+curl*.07,qy=v+(b*.12+curl*.065)*(.13+.87*rise),qz=w+(a-b)*.109-curl*.052;
  const envelope=sample(source,qx,qy,qz);if(envelope<.001)continue;
  const large=cellular(qx*7+offset,qy*4+3,qz*5+11);
  const medium=cellular(qx*15+7,qy*9+offset,qz*11+19);
  const fine=cellular(qx*30+13,qy*18+7,qz*22+offset);
  // Rounded cores break into smaller turrets at the top. Near the base
  // dry-air mixing instead leaves streaks and holes at the perimeter.
  const moisture=.90+.39*a+.21*b+.24*curl;
  const body=clamp(envelope*moisture+(large-.51)*(.82+.59*rise)*smooth(envelope/.21),0,1);
  const erosion=.13+detail*(.58*smooth((.68-medium)/.58)+.24*(1-fine));
  const wet=clamp((body-erosion)/(1-erosion),0,1);
  // Small droplets disappear fastest on dry margins. Leave a translucent
  // tail below the main threshold to carry the filamentary structure.
  const veil=detail*.22*envelope*smooth((body-.045)/.50);
  const density=Math.max(veil,wet*(.63+.37*rise)+.38*rise*(smooth((wet-.08)/.55)-wet));
  out[idx(x,y,z)]=1.65*density*smooth(Math.min(u,1-u,v,1-v,w,1-w)/.025);
 }
 return out;
}
function densityGrid(seed,detail,height,variation=0){
 const rnd=random(seed^0x384a271),grid=new Float32Array(COUNT),noise=noiseApi.noise;
 const spread=clamp(variation,0,1),h=.36+.60*clamp(height,0,1);
 const lean=(rnd()-.5)*.22,turn=rnd()*Math.PI*2;
 // Add compact growing volumes into one field. Smaller thermals grow from
 // the shoulders and tops of the larger ones, sharing the condensation base.
 function add(cx,cy,cz,rx,ry,rz,strength){
  const lo=(c,r,n)=>Math.max(1,Math.floor((c-r)*(n-1))),hi=(c,r,n)=>Math.min(n-2,Math.ceil((c+r)*(n-1)));
  for(let z=lo(cz,rz,NZ);z<=hi(cz,rz,NZ);z++)for(let y=lo(cy,ry,NY);y<=hi(cy,ry,NY);y++)for(let x=lo(cx,rx,NX);x<=hi(cx,rx,NX);x++){
   const v=y/(NY-1),u=x/(NX-1),w=z/(NZ-1),a=(u-cx)/rx,b=(v-cy)/ry,c=(w-cz)/rz;
   const d=1-a*a-b*b-c*c;if(d<=0)continue;
   const i=idx(x,y,z),s=strength*smooth(d/.66),old=grid[i];
   grid[i]=Math.max(old,s)+Math.min(old,s)*.10*(1-Math.max(old,s));
  }
 }
 // A shared condensation plane clips the rising cells from below.
 // Each cell supplies its own foot so there is no separate horizontal slab.
 const count=4+Math.floor(rnd()*3);
 const offset=(rnd()-.5)*.21*spread;
 for(let i=0;i<count;i++){
  const a=turn+i*2.399963,rad=i===0?0:(.165+.11*rnd())*(.82+.18*spread);
  const cx=.5+Math.cos(a)*rad+offset*(i===0?1:.18),cz=.5+Math.sin(a)*rad*.76;
  const rx=.126+rnd()*.062,rz=.135+rnd()*.067;
  const top=.14+h*(i===0 ? .75 : .26+.41*rnd());
  const cy=.09+(top-.09)*.47,ry=top-cy,tx=cx+lean*ry;
  add(.5+(cx-.5)*.91,.15,.5+(cz-.5)*.91,rx*1.65,.125+ry*.65,rz*1.61,.86);
  add(tx,cy,cz,rx,ry,rz,.98);
  // Expose small daughter lobes on the outer flank of each rising cell.
  // Their radii follow the horizontal size, avoiding tall parallel fingers.
  const buds=9+Math.floor(rnd()*6);
  for(let j=0;j<buds;j++){
   const az=j*2.399963+a,up=.08+.91*(j+rnd())/buds,ring=Math.sqrt(1-up*up);
   const size=.21+.31*rnd(),sx=rx*size,sy=Math.min(ry*.50,sx*1.55),sz=rz*size;
   const bx=tx+Math.cos(az)*rx*ring*.93,by=cy+ry*up*.86,bz=cz+Math.sin(az)*rz*ring*.94;
   add(bx,by,bz,sx,sy,sz,.94);
   for(let m=0;m<4;m++){
    const angle=az+(rnd()-.5)*3,tilt=rnd(),side=Math.sqrt(1-tilt*tilt),scale=.31+.37*rnd();
    add(bx+sx*Math.cos(angle)*side*.94,by+sy*tilt*.90,bz+sz*Math.sin(angle)*side*.94,
     sx*scale,sy*scale,sz*scale,.91);
   }
  }
 }
 // Strands peeled off the updrafts consist of cool, dilute air. Keep
 // the distribution deterministic and independent of the main plume RNG.
 const shed=random(seed^0xbb5e4973);
 for(let i=0;i<13;i++){
  const a=turn+i*2.399963,rad=.22+.155*shed(),size=.044+.057*shed();
  const x=.5+Math.cos(a)*rad,z=.5+Math.sin(a)*rad*.81;
  const y=.095+(.03+.58*shed())*h,sign=Math.cos(a);
  const curl=(shed()-.5)*3,stretch=.11+.09*shed();
  for(let k=0;k<7;k++){
   const t=k/6,scale=size*(1-.58*t),angle=t*curl;
   add(x+sign*t*.09+.044*Math.sin(angle),y+stretch*t, z+.061*Math.sin(angle+a),
       scale,scale*(.62+shed()),scale,(.34+.27*shed())*(1-.34*t));
  }
 }
 for(let z=1;z<NZ-1;z++)for(let y=1;y<NY-1;y++)for(let x=1;x<NX-1;x++){
  const i=idx(x,y,z);if(!grid[i])continue;
  const u=x/(NX-1),v=y/(NY-1),w=z/(NZ-1),n=noise(u*9,v*6,w*9,seed^219)-.5;
  const base=.043+.026*noise(u*8,0,w*8,seed);
  const ceiling=.265+.68*clamp(height,0,1);
  const profile=smooth((v-base+n*.026)/.052)*(1-smooth((v-ceiling+.065)/.065));
  grid[i]*=profile*(1+n*.24*spread);
 }
 return cloudSculpt(grid,seed,clamp(detail,0,1));
}
// Integrate towards the sun in a single sweep along its dominant grid axis.
// The preceding slice already contains the entire path beyond the next cell.
// Bilinear interpolation broadens distant shadows but preserves near detail.
// Fixed-point optical depth (1/512) keeps storage bounded even in cloud fields.
const tauScale=512;
function bakeLight(grid,dx,dy,dz,p){
 const light=new Uint16Array(COUNT),sky=new Uint8Array(COUNT);
 const n=[NX,NY,NZ],stride=[1,NX,NX*NY],ray=[dx*(NX-1),dy*(NY-1),dz*(NZ-1)];
 const axis=ray.reduce((a,d,i)=>Math.abs(d)>Math.abs(ray[a])?i:a,0);
 const a=(axis+1)%3,b=(axis+2)%3,speed=Math.abs(ray[axis]);
 const water=Float32Array.from({length:NY},(_,y)=>p?verticalWater(p,y/(NY-1)):1);
 // Integrate overhead optical depth separately so shaded tops still see sky.
 for(let z=0;z<NZ;z++)for(let x=0;x<NX;x++){
  let tau=0;
  for(let y=NY-1;y>=0;y--){
   const i=idx(x,y,z),step=grid[i]*water[y]*extinction/(NY-1);
   sky[i]=Math.round(255/(1+.72*(tau+.5*step)));
   tau+=step;
  }
 }
 if(!speed)return {light,sky};
 const sign=Math.sign(ray[axis]),ds=extinction*tauScale/speed;
 const da=Math.sign(ray[a])*stride[a],db=Math.sign(ray[b])*stride[b];
 const u=Math.abs(ray[a])/speed,v=Math.abs(ray[b])/speed;
 const start=sign>0?n[axis]-2:1;
 // Store far-face depths while sweeping, then recenter after all reads.
 for(let k=start;k>0&&k<n[axis]-1;k-=sign)for(let j=1;j<n[b]-1;j++){
  let i=k*stride[axis]+j*stride[b]+stride[a];
  for(let l=1;l<n[a]-1;l++,i+=stride[a]){
   const prev=i+sign*stride[axis];
   const near=light[prev]*(1-u)+light[prev+da]*u;
   const far=light[prev+db]*(1-u)+light[prev+da+db]*u;
   const tau=near*(1-v)+far*v;
   const local=grid[i]*water[Math.floor(i/NX)%NY]*ds;
   light[i]=Math.min(65535,Math.round(tau+local));
  }
 }
 for(let i=0;i<COUNT;i++)if(grid[i]>0){
  const local=grid[i]*water[Math.floor(i/NX)%NY]*ds;
  const half=Math.min(65535,Math.round(.5*local));
  light[i]=Math.max(half,light[i]-half);
 }
 return {light,sky};
}
function condensationProfile(y,water){
 if(!water)return smooth(y/.18)*(.22+.78*Math.sqrt(clamp(y,0,1)));
 const pos=clamp(y,0,1)*(water.length-1),i=Math.min(water.length-2,Math.floor(pos));
 return smooth(y/.10)*(water[i]+(water[i+1]-water[i])*(pos-i));
}
// Local parcel profiles are baked into the shared density field before any
// camera, sunlight, joined-volume or ground-shadow sampling.
function applyCloudColumns(source,columns,mirror){
 const {n,levels,weights}=columns,grid=new Float32Array(source.length);
 for(let z=1;z<NZ-1;z++)for(let y=1;y<NY-1;y++)for(let x=1;x<NX-1;x++){
  const i=idx(x,y,z);if(!source[i])continue;
  const u=(mirror?1-x/(NX-1):x/(NX-1))*(n-1),w=z/(NZ-1)*(n-1),v=y/(NY-1)*(levels-1);
  const a=Math.min(n-2,Math.floor(u)),b=Math.min(n-2,Math.floor(w)),c=Math.min(levels-2,Math.floor(v));
  const fu=u-a,fw=w-b,fv=v-c;
  const at=(dx,dz,dy)=>weights[((b+dz)*n+a+dx)*levels+c+dy];
  const left=(at(0,0,0)*(1-fv)+at(0,0,1)*fv)*(1-fu)+(at(1,0,0)*(1-fv)+at(1,0,1)*fv)*fu;
  const right=(at(0,1,0)*(1-fv)+at(0,1,1)*fv)*(1-fu)+(at(1,1,0)*(1-fv)+at(1,1,1)*fv)*fu;
  grid[i]=source[i]*(left*(1-fw)+right*fw);
 }
 return grid;
}
const verticalWater=(p,y)=>p._condensation&&!p._cloudColumns?condensationProfile(y,p._cloudWater):1;
// Moving air parcels contribute compact density kernels. Rendering and shadows
// sample the accumulated volume, so overlapping parcels share one optical path.
function particleDensity(p){
 const cfg=p._cloudParticles,grid=new Float32Array(COUNT),rnd=random(p.skyCloudSeed^0x71bc34a9);
 const {age,decay,base,depth,period,speeds}=cfg,n=Math.round(Math.sqrt(speeds.length));
 const speedAt=(x,z)=>{
  if(n<2)return speeds[0];
  const u=clamp(x,0,1)*(n-1),v=clamp(z,0,1)*(n-1),i=Math.min(n-2,Math.floor(u)),j=Math.min(n-2,Math.floor(v));
  const a=u-i,b=v-j,k=j*n+i;
  return (speeds[k]*(1-a)+speeds[k+1]*a)*(1-b)+(speeds[k+n]*(1-a)+speeds[k+n+1]*a)*b;
 };
 const emitters=768,cycles=Math.floor(age/period),noise=noiseApi.noise;
 for(let e=0;e<emitters;e++){
  const phase=(e+rnd())/emitters*period,seed=(rnd()*4294967296)>>>0;
  for(let cycle=0;cycle<=cycles;cycle++){
   const birth=cycle*period+phase,life=age+decay-birth;
   if(birth>=age||life<=0)continue;
   const r=random(seed^Math.imul(cycle+1,0x45d9f3b)),angle=r()*Math.PI*2,rad=Math.sqrt(r());
   // Several overlapping launch regions feed the same cloud base.
   const plume=Math.floor(r()*4),centers=[[.37,.43],[.58,.40],[.53,.63],[.32,.62]],center=centers[plume];
   const x0=clamp(center[0]+Math.cos(angle)*rad*.16,.04,.96);
   const z0=clamp(center[1]+Math.sin(angle)*rad*.16,.04,.96);
   const speed=speedAt(x0,z0)*(.91+.09*(1-rad)),y=(speed*life-base)/depth;
   if(y<-.10||y>1.10)continue;
   // Coherent displacements grow with travel time; each parcel keeps its seed.
   const travel=smooth(life/240),s=p.skyCloudSeed;
   const curl=travel*Math.sin(4*y+plume*1.7),spread=1+.38*travel*smooth(y);
   const x=center[0]+(x0-center[0])*spread+travel*(.17*(noise(x0*5,y*3+life*.001,z0*5,s^31)-.5)+.045*y)+curl*(z0-center[1])*.35;
   const z=center[1]+(z0-center[1])*spread+travel*.18*(noise(z0*5,y*3-life*.001,x0*5,s^97)-.5)-curl*(x0-center[0])*.35;
   const rx=.055+r()*.065,rz=.055+r()*.065,ry=clamp((70+r()*120)/depth,.04,.13);
   const fade=smooth((y+ry)/Math.max(ry,.001))*smooth((1+ry-y)/Math.max(ry,.001))*smooth(life/18)*Math.exp(-life/2400);
   const ax=Math.max(1,Math.floor((x-rx)*(NX-1))),bx=Math.min(NX-2,Math.ceil((x+rx)*(NX-1)));
   const ay=Math.max(1,Math.floor((y-ry)*(NY-1))),by=Math.min(NY-2,Math.ceil((y+ry)*(NY-1)));
   const az=Math.max(1,Math.floor((z-rz)*(NZ-1))),bz=Math.min(NZ-2,Math.ceil((z+rz)*(NZ-1)));
   for(let k=az;k<=bz;k++)for(let j=ay;j<=by;j++)for(let i=ax;i<=bx;i++){
    const dx=(i/(NX-1)-x)/rx,dy=(j/(NY-1)-y)/ry,dz=(k/(NZ-1)-z)/rz;
    const d=1-dx*dx-dy*dy-dz*dz;if(d>0)grid[idx(i,j,k)]+=d*d*fade;
   }
  }
 }
 for(let i=0;i<grid.length;i++)grid[i]=1-Math.exp(-grid[i]*.85);
 return cloudSculpt(grid,p.skyCloudSeed,clamp(p.skyCloudDetail/100,0,1));
}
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
 const key=JSON.stringify([age,flow,p.skyCloudSeed,p.skyCloudDetail,p.skyCloudHeight,p._condensation?rw:rw.toFixed(6),p._condensation?rd:rd.toFixed(6),direction,!!p._condensation,!!p.skyCloudStorm,shapeVariation(p),p._cloudWater,p._cloudColumns,p._cloudParticles,p._cloudColumns&&!!p._cloudMirrorX]);
 if(volumes.has(key)){const v=volumes.get(key);volumes.delete(key);volumes.set(key,v);return v;}
 const shapeKey=JSON.stringify([p.skyCloudSeed,p.skyCloudDetail,p.skyCloudHeight,!!p.skyCloudStorm,shapeVariation(p)]);
 let grid=p._cloudParticles?particleDensity(p):shapes.get(shapeKey);
 if(!grid){grid=densityGrid(p.skyCloudSeed,p.skyCloudDetail/100,p.skyCloudStorm?1:p.skyCloudHeight/100,shapeVariation(p));if(p.skyCloudStorm)grid=stormGrid(grid,p.skyCloudSeed);shapes.set(shapeKey,grid);if(shapes.size>48)shapes.delete(shapes.keys().next().value);}
 if(age!==null)grid=evolve(grid,p,age,flow);
 if(p._cloudColumns)grid=applyCloudColumns(grid,p._cloudColumns,p._cloudMirrorX);
 const value={grid,...bakeLight(grid,direction[0]/rw,-direction[1],direction[2]/rd,p)};
 volumes.set(key,value);if(volumes.size>64)volumes.delete(volumes.keys().next().value);return value;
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
   const rho=sample(source,p._cloudMirrorX?1-u:u,v,w)*verticalWater(p,v)*p.skyCloudDensity/65;
   density+=rho;
  }
  grid[idx(x,y,z)]=Math.min(2,density);
 }
 const optics=bakeLight(grid,sun[0]*size[1]/size[0],-sun[1],sun[2]*size[1]/size[2]);
 return {box:{lo,hi},grid,...optics};
}
function raster(p,time,origin,basis,f,width,height,w,h,sun,fade=1,air=null,joined=null,light=null){
 const out=new Uint8ClampedArray(w*h*4);if(p.skyCloudDensity<=0||fade<=0)return out;
 const age=cloudAge(p,time);if(age===0||age===1)return out;
 const box=joined?.box??bounds(p,time),rect=screenBounds(box,origin,basis,f,width,height,w,h);if(!rect)return out;
 const {lo,hi}=box,size=hi.map((v,i)=>v-lo[i]),v=joined??volume(p,p._cloudMirrorX?[-sun[0],sun[1],sun[2]]:sun,age),density=joined?1:p.skyCloudDensity/65;
 const flash=stormStrike(p,time)?.pulse||0;
 const phase=time*p.skyCloudSpeed*.012,amp=Math.sin(phase)*.014,amp2=Math.sin(phase*.73)*.012;
 // Fade sub-grid turbulence below pixel scale for distant clouds.
 const distance=Math.max(1,Math.hypot(...lo.map((v,k)=>v+size[k]/2-origin[k])));
 const pixels=f*h/height*Math.min(...size)/distance;
 const micro=joined?0:p.skyCloudDetail/100*smooth((pixels-18)/92),noise=noiseApi.noise;
 const sunset=p.skyCloudSunset/100,tint=[1,1-.43*sunset,1-.73*sunset];
 const dx=sun[0]*size[1]/size[0]*(p._cloudMirrorX?-1:1),dy=-sun[1],dz=sun[2]*size[1]/size[2];
 const boost=p.skyCloudStorm ? .60 : 1;
 // Diffuse daylight returns from the bright lower hemisphere. It enters
 // through the base and dies away at low solar elevations or in storms.
 const fill=.226*smooth((dy+.04)/.75)*(1-.78*sunset)*boost*boost;
 const directGain=light?.direct??1,ambientGain=light?.ambient??1,lightColor=light?.color??[1,1,1];
 const steps=48+Math.round(38*micro);
 const airLight=air&&Array.from(air.color,c=>(c/255)**2);
 for(let py=rect[1];py<rect[3];py++)for(let px=rect[0];px<rect[2];px++){
  const sx=(px+.5)*width/w-width/2,sy=(py+.5)*height/h-height/2,a=sx/f,b=sy/f,n=Math.hypot(a,b,1);
  const d=[0,1,2].map(i=>(a*basis[i][0]+b*basis[i][1]+basis[i][2])/n),hit=intersect(origin,d,lo,hi);if(!hit)continue;
  const span=hit[1]-hit[0];
  // Fixed sub-step offsets break up coherent bands at grazing angles.
  const hash=Math.imul(px,0x1f123bb5)^Math.imul(py,0x5f356495);
  const jitter=(((Math.imul(hash^(hash>>>15),0x2c1b3c6d)>>>0)/4294967296)-.5)*.35;
  const step=span/steps,dt=step/size[1],phaseGain=sunPhase(d[0]*sun[0]+d[1]*sun[1]+d[2]*sun[2]);let trans=1,r=0,g=0,bl=0;
  for(let k=0;k<steps&&trans>.0001;k++){
   const t=hit[0]+(k+.5+jitter)*step,x=(origin[0]+d[0]*t-lo[0])/size[0],y=(hi[1]-(origin[1]+d[1]*t))/size[1],z=(origin[2]+d[2]*t-lo[2])/size[2];
   const warped=x+amp*Math.sin(y*9+z*5),u=p._cloudMirrorX?1-warped:warped,q=z+amp2*Math.sin(x*8+y*6);
   let rho=sample(v.grid,u,y,q);
   if(rho<.001)continue;
   let lx=u,ly=y,lz=q;
   if(micro>0){
    // Advect detail in material space. Warp the optical lookup along with
    // the density so a small curl carries its own sunlit and shaded faces.
    const eddy=noise(u*41+y*16,y*26-q*12,q*34+phase,p.skyCloudSeed)-.5;
    const fringe=noise(u*101-q*28,y*68+eddy*1.8,q*74+u*27-phase,p.skyCloudSeed)-.5;
    const ripple=noise(u*218+y*65,y*134+phase,q*164+fringe*3,p.skyCloudSeed)-.5;
    const drift=(eddy*.033+fringe*.015+ripple*.006)*micro;
    lx+=drift;ly+=(fringe*.025-eddy*.036+ripple*.01)*micro;lz+=(fringe-eddy)*.020*micro;
    const fine=sample(v.grid,lx,ly,lz);
    const turbulence=(eddy*.95+fringe*.92+ripple*.63)*micro;
    // Carve holes through the dilute fringe without mottling the solid core.
    rho=Math.max(0,fine+turbulence*Math.min(1,fine*4)*(1-.53*Math.min(1,fine)));
    rho*=.18+.82*smooth((fine+.18*turbulence)/.23);
   }
   rho*=verticalWater(p,y);
   if(rho<.001)continue;
   const alpha=1-Math.exp(-rho*dt*extinction*density*1.96),weight=trans*alpha;
   const tau=sample(v.light,lx,ly,lz)*density/tauScale,sky=sample(v.sky,lx,ly,lz)/255;
   // The near-field gradient supplies directionality below the shadow filter width.
   const ahead=sample(v.grid,lx+.042*dx,ly+.042*dy,lz+.042*dz)*verticalWater(p,ly);
   const facing=clamp(.46+.79*(rho-ahead),.06,1);
   const lit=Math.exp(-2.35*tau),soft=Math.exp(-.54*tau),bounce=Math.exp(-.10*tau);
   const base=smooth(y/.36);
   const direct=(1.08*lit*phaseGain*(.16+facing)+.34*soft+.175*bounce)*boost*(.68+.32*base)*directGain;
   const ambient=(.203+.02*y+.165*sky)*boost*ambientGain+flash*.8*Math.max(0,1-Math.abs(y-.45)*1.3);
   const indirect=fill*(1-.68*base)*(1-lit)*ambientGain;
   r+=weight*(ambient*.79+indirect*.91+direct*tint[0]*lightColor[0]);
   g+=weight*(ambient*.94+indirect*1.04+direct*tint[1]*lightColor[1]);
   bl+=weight*(ambient*1.32+indirect*1.09+direct*tint[2]*lightColor[2]);
   trans*=1-alpha;
  }
  const alpha=1-trans;if(alpha<.001)continue;const i=(py*w+px)*4;
  const rgb=[r,g,bl];for(let c=0;c<3;c++){
   const linear=rgb[c]/alpha;
   const tone=linear<.82?linear:1-.18*Math.exp(-((linear-.82)/.18));
   // Mix aerial perspective before display encoding, keeping distant whites luminous.
   out[i+c]=255*Math.sqrt(air?tone*(1-air.strength)+airLight[c]*air.strength:tone);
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
function paint(canvas,ctx,rows,cameraFor,basisFor,width,height,w,h,sunFor,airFor=null,weatherFor=null,light=null){
 if(!rows.length)return false;
 let cached=surfaces.get(canvas);
 const scale=Math.min(1,1024/Math.max(w,h));
 const rw=Math.max(1,Math.round(w*scale)),rh=Math.max(1,Math.round(h*scale));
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
   const elev=p.skyCloudSun/100*Math.PI/2,raw=light?.direction||sunFor(row)||[Math.cos(elev)*.7071,-Math.sin(elev),Math.cos(elev)*.7071],len=Math.hypot(...raw)||1,sun=raw.map(v=>v/len);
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
 const key=JSON.stringify([width,height,rw,rh,ordered,light]);
 if(cached.key!==key){
  g.clearRect(0,0,rw,rh);const s=scratch.getContext("2d");if(!s)return false;
  for(const {p,t,origin,basis,f,sun,fade,air,parts} of ordered){
   paintStorm(g,p,t,origin,basis,f,width,height,rw,rh,false,fade);
   const pixels=s.createImageData(rw,rh);
   const joined=parts?joinedVolume(parts,sun):null;
   const renderProps=joined?{...p,skyCloudLifetime:0,skyCloudDensity:65,_cloudMirrorX:false,_condensation:false}:p;
   pixels.data.set(raster(renderProps,parts?0:t,origin,basis,f,width,height,rw,rh,sun,fade,air,joined,light));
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
    optical+=sample(grid,p._cloudMirrorX?1-x:x,y,z)*verticalWater(p,y)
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
