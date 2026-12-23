/* Tree V6.8 geometry generator, adapted from the supplied Tokie Tree preview.
 * Coordinates are meters. Ground and preview-only WebGL code are excluded. */
(function(root,factory){
 const api=factory();if(typeof module==="object"&&module.exports)module.exports=api;else root.TokieTreeV68=api;
})(globalThis,()=>{
 "use strict";
 const defaults=Object.freeze({seed:71,height:0.75,width:0.90,density:0.65,rough:0.85,margin:0.45,gaps:0.40,lower:0.55});
 function generate(input={}){
  const a={...defaults,...input};
  if(!Number.isInteger(a.seed)||a.seed<0||a.seed>4294967295)throw Error("Invalid tree seed");
  for(const k of ["height","width","density","rough","margin","gaps","lower"])
   if(!Number.isFinite(a[k])||a[k]<0||a[k]>1)throw Error("Invalid tree parameter: "+k);
  const aSeed=a.seed;
  const add=(a,b)=>a.map((v,i)=>v+b[i]),sub=(a,b)=>a.map((v,i)=>v-b[i]),mul=(a,s)=>a.map(v=>v*s),dot=(a,b)=>a.reduce((s,v,i)=>s+v*b[i],0),cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]],unit=a=>mul(a,1/Math.max(1e-8,Math.hypot(...a))),clamp=x=>Math.max(0,Math.min(1,x));function smooth(l,h,x){let t=clamp((x-l)/(h-l));return t*t*(3-2*t)}let state=71,data,offset=0,leaves=0,branches=0,cy=4.5,ratio=1;function rnd(){state=(Math.imul(state,1664525)+1013904223)>>>0;return state/4294967296}function vertex(p,n,u,v,kind,r=0,anchor=p){if(offset+13>data.length){let b=new Float32Array(data.length*2);b.set(data);data=b}data.set([...p,...n,u,v,kind,r,...anchor],offset);offset+=13;}
// Periodic bark relief around each limb. The seam at u=0/1 stays closed.
// The same periodic bark cells are evaluated in the material shader.
function barkCellHash(x,y,salt){
 let n=(Math.imul(x|0,374761393)^Math.imul(y|0,668265263)^Math.imul(salt,1274126177))>>>0;
 n=Math.imul(n^(n>>>13),1274126177)>>>0;
 return ((n^(n>>>16))>>>0)/4294967296;
}
function barkRelief(u,v,r){
 let angle=u*Math.PI*2;
 let x=u*32+Math.sin(angle*3+v*4)*.32+Math.sin(angle*7-v*11)*.13+Math.sin(angle*17+v*39)*.085;
 let y=v*8.5+Math.sin(angle*5+v*6)*.35+Math.sin(angle*13-v*27)*.10;
 let ix=Math.floor(x),iy=Math.floor(y),first=9,second=9,tone=.5;
 for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){
  let cx=ix+dx,cy=iy+dy,id=((cx%32)+32)%32;
  let px=cx+.02+.96*barkCellHash(id,cy,1)-x,py=cy+.02+.96*barkCellHash(id,cy,2)-y;
  let d=px*px+py*py;
  if(d<first){second=first;first=d;tone=barkCellHash(id,cy,3);}else if(d<second)second=d;
 }
 let ridge=smooth(.025,.32,Math.sqrt(second)-Math.sqrt(first));
 return Math.min(.055,r*.13)*((ridge*(.70+.30*tone))-.55);
}
function tube(points,radii,sides,flare=0){
 let rings=[],side=null,arc=points[0][0]*.73+points[0][1]+points[0][2]*.41;
 // Subdivide only thick limbs; the skeleton and its child attachment points stay unchanged.
 const thick=radii[0]>.12,subdiv=thick?8:1,segments=thick?Math.max(sides,128):sides;
 const samples=[];
 for(let j=0;j<points.length-1;j++)for(let k=0;k<subdiv;k++){
  let t=k/subdiv;samples.push({p:add(points[j],mul(sub(points[j+1],points[j]),t)),r:radii[j]*(1-t)+radii[j+1]*t});
 }
 samples.push({p:points.at(-1),r:radii.at(-1)});
 for(let j=0;j<samples.length;j++){
  let p=samples[j].p,r=samples[j].r;if(j>0)arc+=Math.hypot(...sub(p,samples[j-1].p));
  let tangent=unit(sub(samples[Math.min(j+1,samples.length-1)].p,samples[Math.max(0,j-1)].p));
  if(!side)side=unit(cross(tangent,Math.abs(tangent[1])>.9?[1,0,0]:[0,1,0]));
  else {side=unit(sub(side,mul(tangent,dot(side,tangent))));if(Math.hypot(...side)<.01)side=unit(cross(tangent,Math.abs(tangent[1])>.9?[1,0,0]:[0,1,0]));}
  let up=cross(tangent,side),ring=[];
  for(let k=0;k<=segments;k++){
   let u=k/segments,ang=u*Math.PI*2,n=add(mul(side,Math.cos(ang)),mul(up,Math.sin(ang)));
   let circum=add(mul(side,-Math.sin(ang)),mul(up,Math.cos(ang)));
   let relief=1+.055*Math.sin(ang*5+p[1]*1.2)+.026*Math.cos(ang*9-p[1]*2.4);
   relief+=flare*Math.exp(-Math.max(0,p[1])*3.5)*(.38+.23*Math.cos(ang*7+p[1]));
   let h=thick?barkRelief(u,arc,r):0,eps=.002;
   let du=thick?(barkRelief(u+eps,arc,r)-barkRelief(u-eps,arc,r))/(2*eps*Math.PI*2*Math.max(r,.03)):0;
   let dv=thick?(barkRelief(u,arc+eps,r)-barkRelief(u,arc-eps,r))/(2*eps):0;
   let normal=unit(sub(sub(n,mul(circum,du)),mul(tangent,dv)));
   ring.push({p:add(p,mul(n,r*relief+h)),n:normal,u,v:arc,radius:r});
  }
  rings.push(ring);
 }
 function emit(v){vertex(v.p,v.n,v.u,v.v,0,v.radius)}
 for(let j=0;j<rings.length-1;j++)for(let k=0;k<segments;k++){
  let a=rings[j][k],b=rings[j][k+1],c=rings[j+1][k],d=rings[j+1][k+1];
  emit(a);emit(b);emit(c);emit(b);emit(d);emit(c);
 }
}
function leaf(p,axis,phase,ao){let s=unit(cross(axis,Math.abs(axis[1])>.9?[1,0,0]:[0,1,0])),t=cross(axis,s),dir=unit(add(mul(axis,.25),add(mul(s,Math.cos(phase)),mul(t,Math.sin(phase)))));let side=unit(cross(dir,Math.abs(dir[1])>.92?[1,0,0]:[0,1,0])),norm=unit(cross(side,dir));let roll=(rnd()-.5)*2;side=add(mul(side,Math.cos(roll)),mul(norm,Math.sin(roll)));norm=unit(cross(side,dir));let len=.085+rnd()*.075,w=len*(.27+rnd()*.09),r=rnd(),rows=[];for(let j=0;j<=3;j++){let v=j/3,wide=Math.pow(Math.sin(v*Math.PI),.72)*w,center=add(add(p,mul(dir,len*(v-.5))),mul(norm,Math.sin(v*Math.PI)*len*.12-len*.08*v*v));rows.push([-1,0,1].map(u=>({p:add(add(center,mul(side,wide*u)),mul(norm,-Math.abs(u)*wide*.16)),n:unit(add(norm,mul(side,u*.18))),u,v})));}function emit(v){vertex(v.p,v.n,v.u,ao,2,r,p)}for(let j=0;j<3;j++)for(let i=0;i<2;i++){let a=rows[j][i],b=rows[j][i+1],c=rows[j+1][i],d=rows[j+1][i+1];if(j!==0){emit(a);emit(b);emit(c)}if(j!==2){emit(b);emit(d);emit(c)}}leaves++;}
function mesh(a){data=new Float32Array(1048576);offset=0;leaves=0;branches=0;state=a.seed>>>0;let R=2.4+a.width*2.7,H=1.15+a.height*4.4;let bottom=3.1-a.lower*1.25,Y=bottom+H;let trunkHeight=bottom+H*1.42;
 // A persistent direction gives the crown a modest sunward spread.
 const crownDirection=(Math.imul(a.seed^0x51ed270b,1597334677)>>>0)/4294967296*Math.PI*2;
 const skeleton=[],tips=[];
function limb(start,dir,len,r,level,group=0){branches++;let groupId=level===2?branches:group;let p=start,points=[p],radii=[r],steps=level===0?24:level===1?18:level===2?10:6;let original=unit(dir),bend=unit([rnd()-.5,.15+rnd()*.45,rnd()-.5]);for(let j=1;j<=steps;j++){let u=j/steps,d=unit(add(original,mul(bend,u*.195)));d=unit(add(d,[0,u*.08,0]));p=add(p,mul(d,len/steps));points.push(p);radii.push(Math.max(.0015,r*Math.pow(1-u*.97,.85)));if(level>=1&&j>=steps*.4)skeleton.push(p);}tube(points,radii,level===0?28:level===1?14:level===2?8:4,level===0?1:0);if(level===3||level===0)tips.push({points:points.slice(-3),group:groupId});if(level<3){let num=level===0?12:level===1?7:4;for(let j=0;j<num;j++){let u=level===0?(bottom*.8+(trunkHeight-bottom*.8)*(j+.4)/num)/trunkHeight:.23+.71*(j+.4)/num;let i=Math.max(1,Math.min(steps-1,Math.floor(u*steps))),start=points[i],az=j*2.399963+(rnd()-.5)*.65,axis=unit(sub(points[i+1],points[i])),s=unit(cross(axis,Math.abs(axis[1])>.9?[1,0,0]:[0,1,0])),t=cross(axis,s),outward=add(mul(s,Math.cos(az)),mul(t,Math.sin(az)));let d=unit(add(mul(axis,.68),mul(outward,.76))),length=len*(.43-.10*u)*(.82+rnd()*.36);if(level===0){let q=-.72+1.65*(j+.5)/num,ty=Y+q*H*.85+H*.08*Math.cos(az-crownDirection),
 radius=R*1.19*Math.sqrt(Math.max(.04,1-q*q))*(.84+rnd()*.13)*
 (1+.075*Math.cos(az-crownDirection)+.035*Math.sin(2*az+crownDirection)),limitedRadius=radius<=R*1.04?radius:R*(1.04+.10*(1-Math.exp(-(radius/R-1.04)/.10))),// Shorten the dominant mid-crown limb identified in the sample tree.
 reach=limitedRadius*(a.seed===defaults.seed&&j===4?.78:1),lift=Math.max(0,reach*.50-(ty-start[1]))*.75,target=[Math.cos(az)*reach,ty+lift,Math.sin(az)*reach],delta=sub(target,start);d=unit(delta);length=Math.hypot(...delta)*.82;}else{d=unit(add(d,[0,.10,0]));if(d[1]<-.35)d=unit([d[0],-.35,d[2]]);}limb(start,d,length,radii[i]*(level===0?.53:.48),level+1,groupId);}}}
limb([0,-.08,0],[.025,1,.015],trunkHeight,.48,0);for(let i=0;i<9;i++){let az=i*6.283185/9+(rnd()-.5)*.4,len=.75+rnd()*.85,ps=[],rs=[];for(let j=0;j<=12;j++){let u=j/12,ang=az+Math.sin(u*3+i)*.15*u,dist=.15+len*u;ps.push([Math.cos(ang)*dist,.24*Math.exp(-u*5)-.08*u*u,Math.sin(ang)*dist]);rs.push(.16*Math.pow(1-u,.85)+.004);}tube(ps,rs,12);}
const normals=[],limits=[];for(let i=0;i<64;i++){let y=1-2*(i+.5)/64,r=Math.sqrt(1-y*y),az=i*2.399963;normals.push([r*Math.cos(az),y,r*Math.sin(az)]);}normals.push([0,1,0],[0,-1,0],[1,0,0],[-1,0,0],[0,0,1],[0,0,-1]);let pad=.10+a.margin*.65;for(let n of normals){let h=-Infinity;for(let p of skeleton)h=Math.max(h,dot(p,n));limits.push(h+pad);}let lo=[Infinity,Infinity,Infinity],hi=[-Infinity,-Infinity,-Infinity];for(let p of skeleton)for(let k=0;k<3;k++){lo[k]=Math.min(lo[k],p[k]);hi[k]=Math.max(hi[k],p[k]);}lo=lo.map(x=>x-pad);hi=hi.map(x=>x+pad);lo[1]=Math.max(bottom-.25,lo[1]);let center=lo.map((x,i)=>(x+hi[i])*.5),rad=lo.map((x,i)=>Math.max(.1,(hi[i]-x)*.5));cy=hi[1]*.48;ratio=(hi[1]-lo[1])/Math.max(hi[0]-lo[0],hi[2]-lo[2]);function envelope(x,y,z){let d=Infinity;for(let i=0;i<normals.length;i++){let n=normals[i];d=Math.min(d,limits[i]-x*n[0]-y*n[1]-z*n[2]);}return d;}
state=(a.seed+92821)>>>0;function hash(x,y,z){let h=Math.imul(x,374761393)^Math.imul(y,668265263)^Math.imul(z,1274126177)^a.seed;h=Math.imul(h^(h>>>13),1274126177);return ((h^(h>>>16))>>>0)/4294967296;}function noise(x,y,z){let i=Math.floor(x),j=Math.floor(y),k=Math.floor(z),u=x-i,v=y-j,w=z-k;u=u*u*(3-2*u);v=v*v*(3-2*v);w=w*w*(3-2*w);let r=0;for(let dx=0;dx<=1;dx++)for(let dy=0;dy<=1;dy++)for(let dz=0;dz<=1;dz++)r+=hash(i+dx,j+dy,k+dz)*(dx?u:1-u)*(dy?v:1-v)*(dz?w:1-w);return r;}
const N=40,grid=new Float32Array(N*N*N);for(let iz=0;iz<N;iz++)for(let iy=0;iy<N;iy++)for(let ix=0;ix<N;ix++){let x=lo[0]+(hi[0]-lo[0])*ix/(N-1),y=lo[1]+(hi[1]-lo[1])*iy/(N-1),z=lo[2]+(hi[2]-lo[2])*iz/(N-1),d=envelope(x,y,z);if(d<.19)continue;let nx=(x-center[0])/rad[0],ny=(y-center[1])/rad[1],nz=(z-center[2])/rad[2],r=Math.hypot(nx,ny,nz),n1=noise(x*.9,y*.9,z*.9),n2=noise(x*2.3+17,y*2.3,z*2.3),n3=noise(x*5.4,y*5.4+23,z*5.4);let erosion=a.rough*(.48*(1-n1)+.28*(1-n2)+.12*(1-n3)),edge=smooth(.19,.62,d-erosion),shape=1-smooth(1.0,1.38,r),patches=.3+.7*smooth(.25,.75,n1*.55+n2*.45),holes=1-a.gaps*.9*(1-smooth(.28,.70,n2)),floor=smooth(-1,-.75,ny),shell=.35+.65*smooth(.25,.9,r);grid[ix+N*(iy+N*iz)]=edge*shape*patches*holes*floor*shell;}
function sample(u,v,w){let x=u*(N-1),y=v*(N-1),z=w*(N-1),i=Math.min(N-2,Math.floor(x)),j=Math.min(N-2,Math.floor(y)),k=Math.min(N-2,Math.floor(z)),fx=x-i,fy=y-j,fz=z-k,r=0;for(let dx=0;dx<2;dx++)for(let dy=0;dy<2;dy++)for(let dz=0;dz<2;dz++)r+=grid[i+dx+N*(j+dy+N*(k+dz))]*(dx?fx:1-fx)*(dy?fy:1-fy)*(dz?fz:1-fz);return r;}
// Keep a little interior foliage, then concentrate most leaves in sprays
// attached to terminal twigs. Nearby twigs share vigor, leaving canopy gaps.
let target=Math.round(48000*a.density),bulkTarget=Math.floor(target*.27);
for(let attempt=0;attempt<bulkTarget*65&&leaves<bulkTarget;attempt++){
 let u=rnd(),v=rnd(),w=rnd();if(rnd()>sample(u,v,w))continue;
 let p=[lo[0]+(hi[0]-lo[0])*u,lo[1]+(hi[1]-lo[1])*v,lo[2]+(hi[2]-lo[2])*w],d=envelope(...p);
 if(d<.19)continue;
 let axis=unit([u-.5+(rnd()-.5)*.8,.15+(rnd()-.5)*.9,w-.5+(rnd()-.5)*.8]);
 let droop=.20*(1-smooth(0,.4,v));leaf([p[0],p[1]-droop,p[2]],axis,rnd()*6.283185,1-smooth(.3,2.1,d));
}
const sprays=[];let totalWeight=0;
for(const tip of tips){
 let pts=tip.points,tangent=unit(sub(pts[2],pts[0]));
 let side=unit(cross(tangent,Math.abs(tangent[1])>.9?[1,0,0]:[0,1,0])),up=cross(tangent,side);
 let vigor=.24+.95*smooth(.12,.88,hash(tip.group,17,3));
 let count=2+(rnd()<.55?1:0);
 for(let j=0;j<count;j++){
  let u=(j+.2+rnd()*.6)/count,seg=u<.5?0:1,f=u*2-seg;
  let center=add(pts[seg],mul(sub(pts[seg+1],pts[seg]),f));
  let radius=(.16+rnd()*.23)*(.65+.45*vigor);
  let weight=vigor*(.45+rnd()*.8);
  totalWeight+=weight;sprays.push({center,tangent,side,up,radius,limit:totalWeight});
 }
}
while(leaves<target&&sprays.length){
 let pick=rnd()*totalWeight,low=0,high=sprays.length-1;
 while(low<high){let mid=(low+high)>>1;if(pick<sprays[mid].limit)high=mid;else low=mid+1;}
 let s=sprays[low],angle=rnd()*Math.PI*2,y=rnd()*2-1,rad=Math.sqrt(1-y*y),r=Math.cbrt(rnd());
 let radial=add(mul(s.side,Math.cos(angle)*rad),mul(s.up,Math.sin(angle)*rad));
 let p=add(s.center,add(mul(radial,s.radius*r),mul(s.tangent,y*s.radius*r*1.35)));
 let axis=unit(add(add(mul(s.tangent,.45),mul(radial,.9)),[0,.22,0]));
 leaf(p,axis,rnd()*6.283185,.35+.40*rnd());
}
  }
  mesh(a);
  return {vertices:data.subarray(0,offset),leaves,branches,ratio};
 }
 return Object.freeze({defaults,generate});
});
