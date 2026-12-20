/* Rigid portal geometry in world coordinates (Y up). */
(function(root){
 "use strict";
 const dot=(a,b)=>a.reduce((s,v,i)=>s+v*b[i],0);
 const add=(a,b)=>a.map((v,i)=>v+b[i]),sub=(a,b)=>a.map((v,i)=>v-b[i]);
 const scale=(a,k)=>a.map(v=>v*k);
 const vector=a=>Array.isArray(a)&&a.length===3&&a.every(Number.isFinite);
 function frame(origin,rotation,width,height){
  if(!vector(origin)||!vector(rotation)||![width,height].every(v=>Number.isFinite(v)&&v>0))throw Error("ポータル設定が不正です。");
  const [x,y,z]=rotation.map(v=>v*Math.PI/180),cx=Math.cos(x),sx=Math.sin(x),cy=Math.cos(y),sy=Math.sin(y),cz=Math.cos(z),sz=Math.sin(z);
  function rotate([a,b,c]){
   const y1=b*cx-c*sx,z1=b*sx+c*cx,x2=a*cy+z1*sy,z2=-a*sy+z1*cy;
   return [x2*cz-y1*sz,x2*sz+y1*cz,z2];
  }
  return {origin:[...origin],basis:[[1,0,0],[0,1,0],[0,0,1]].map(rotate),width,height};
 }
 function localVector(f,v){return f.basis.map(axis=>dot(axis,v));}
 function worldVector(f,v){return add(add(scale(f.basis[0],v[0]),scale(f.basis[1],v[1])),scale(f.basis[2],v[2]));}
 function localPoint(f,p){return localVector(f,sub(p,f.origin));}
 function worldPoint(f,p){return add(f.origin,worldVector(f,p));}
 // Enter the front face and emerge facing away from the exit face.
 function transferVector(entry,exit,v){const [x,y,z]=localVector(entry,v);return worldVector(exit,[-x,y,-z]);}
 function transferPoint(entry,exit,p){return add(exit.origin,transferVector(entry,exit,sub(p,entry.origin)));}
 // Camera basis is kept as vectors so crossing a vertical orientation does
 // not require an Euler-angle conversion.
 function transferView(entry,exit,view){
  if(!vector(view?.origin)||!Array.isArray(view.basis)||view.basis.length!==3||!view.basis.every(vector))
   throw Error("ポータル視点が不正です。");
  return {origin:transferPoint(entry,exit,view.origin),basis:view.basis.map(v=>transferVector(entry,exit,v))};
 }
 function crossing(entry,from,to){
  if(!vector(from)||!vector(to))throw Error("通過軌道が不正です。");
  const a=localPoint(entry,from),b=localPoint(entry,to);
  // A segment ending on the plane owns the event. Starting there does not.
  if(!(a[2]>0&&b[2]<=0))return null;
  const t=a[2]/(a[2]-b[2]),p=add(a,scale(sub(b,a),t));
  if((2*p[0]/entry.width)**2+(2*p[1]/entry.height)**2>1+1e-10)return null;
  return {t,point:worldPoint(entry,[p[0],p[1],0])};
 }
 function cameraFrame(rig){
  return frame([rig.x,rig.y,rig.z],[rig.rotationX,rig.rotationY,rig.rotationZ],1,1);
 }
 function exitFrame(rig){
  // The destination camera points into the world (-Z), away from the exit.
  const f=cameraFrame(rig);
  f.basis=[scale(f.basis[0],-1),f.basis[1],scale(f.basis[2],-1)];
  return f;
 }
 function angles([a,b,c]){
  const y=Math.asin(Math.min(1,Math.max(-1,-a[2]))),pole=Math.abs(Math.cos(y))<1e-8;
  return [pole?0:Math.atan2(b[2],c[2]),y,pole?Math.atan2(-b[0],b[1]):Math.atan2(a[1],a[0])].map(v=>v*180/Math.PI);
 }
 function observer(entry,destination,rig){
  const exit=exitFrame(destination),view=transferView(entry,exit,cameraFrame(rig));
  const [x,y,z]=view.origin,[rotationX,rotationY,rotationZ]=angles(view.basis),normal=exit.basis[2];
  return {rig:{...rig,x,y,z,rotationX,rotationY,rotationZ},plane:[...normal,-dot(normal,exit.origin)]};
 }
 function clip(vertices,distance){
  const result=[];
  let a=vertices.at(-1);
  for(const b of vertices){
   const da=distance(a),db=distance(b);
   if((da>=0)!==(db>=0)){
    const t=da/(da-db),p={};
    for(const k of Object.keys(a))p[k]=a[k]+(b[k]-a[k])*t;
    result.push(p);
   }
   if(db>=0)result.push(b);
   a=b;
  }
  return result;
 }
 function aperture(entry,rig,width,height,target){
  const view=cameraFrame(rig),outside={outside:true,width:0,height:0};
  if(localPoint(entry,view.origin)[2]<=0)return outside;
  let poly=Array.from({length:128},(_,i)=>{
   const a=i*Math.PI/64,p=worldPoint(entry,[Math.cos(a)*entry.width/2,Math.sin(a)*entry.height/2,0]);
   const [x,y,z]=localPoint(view,p);
   return {x,y,d:-z};
  });
  poly=clip(clip(poly,p=>p.d-(rig.near??1)),p=>(rig.far??10000)-p.d);
  const focal=height/(2*Math.tan(rig.fov*Math.PI/360));
  poly=poly.map(p=>{
   const k=rig.zoom/100*(rig.projection==="perspective"?focal/p.d:1);
   return {x:(.5+p.x*k/width)*target.w,y:(.5-p.y*k/height)*target.h};
  });
  const q=target.crop??{x:0,y:0,width:target.w,height:target.h};
  for(const side of [p=>p.x-q.x,p=>q.x+q.width-p.x,p=>p.y-q.y,p=>q.y+q.height-p.y])poly=clip(poly,side);
  if(poly.length<3)return outside;
  const xs=poly.map(p=>p.x),ys=poly.map(p=>p.y),x=Math.floor(Math.min(...xs)),y=Math.floor(Math.min(...ys));
  const w=Math.ceil(Math.max(...xs))-x,h=Math.ceil(Math.max(...ys))-y;
  if(!w||!h)return outside;
  if(Math.max(w,h)>4096)throw Error("ポータル描画の解像度上限");
  return {entry,mask:poly,width:w,height:h,requiredWidth:w,requiredHeight:h,
   crop:{x,y,width:w,height:h,fullWidth:target.w,fullHeight:target.h}};
 }
 // Derived moves are regenerated from the original tracks. Freeze the rigid
 // transfer at each crossing so moving a gate later cannot drag a traveller.
 function through(view,moves,at){
  for(const m of moves){
   if(at<m.time)break;
   view=transferView(m.entry,m.exit,view);
  }
  return view;
 }
 function trace(start,end,fps,world,pose,gates,spend=()=>{}){
  const moves=[];
  let links=gates.filter(g=>g.from===world);
  for(let tick=Math.floor(start*fps+1e-7)+1;tick/fps<end-1e-8;tick++){
   const t=tick/fps,prev=Math.max(start,(tick-1)/fps);
   let hit=null,next=Infinity;
   for(const g of links){
    if(t>=g.end)continue;
    if(g.start>=t){next=Math.min(next,g.start);continue;}
    next=prev;
    spend();
    const point=at=>localPoint(g.entry(at),through(pose(at),moves,at).origin);
    let a=Math.max(prev,g.start),b=t;
    if(point(a)[2]<=0||point(t)[2]>0)continue;
    for(let i=0;i<22;i++){const mid=(a+b)/2;if(point(mid)[2]>0)a=mid;else b=mid;}
    const entry=g.entry(b),[x,y]=point(b);
    if(entry.width<=0||entry.height<=0)continue;
    if((2*x/entry.width)**2+(2*y/entry.height)**2>1+1e-9||hit&&hit.at<=b)continue;
    hit={at:b,time:t,worldId:g.to,entry,exit:g.exit(b)};
   }
   if(hit){
    moves.push(hit);world=hit.worldId;
    if(moves.length>128)throw Error("自動次元分割は128回までです。");
    links=gates.filter(g=>g.from===world&&g.end>t);
   }else if(!Number.isFinite(next))break;
   else if(next>=t)tick=Math.floor(next*fps);
  }
  return moves;
 }
 const api=Object.freeze({frame,localVector,worldVector,localPoint,worldPoint,transferVector,transferPoint,transferView,crossing,angles,observer,exitFrame,clip,aperture,trace,through});
 if(typeof module==="object"&&module.exports)module.exports=api;else root.TokiePortal=api;
})(typeof globalThis!=="undefined"?globalThis:this);
