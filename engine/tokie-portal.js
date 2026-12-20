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
 const api=Object.freeze({frame,localVector,worldVector,localPoint,worldPoint,transferVector,transferPoint,transferView,crossing});
 if(typeof module==="object"&&module.exports)module.exports=api;else root.TokiePortal=api;
})(typeof globalThis!=="undefined"?globalThis:this);
