/* NASA SVS Deep Star Maps 2020, Ernie Wright (ICRF/J2000, linear EXR).
   Source: https://svs.gsfc.nasa.gov/4851/ . No network request until requested.
   Keep decoded radiance in floating point; only the final display is sRGB. */
const TokieStarMap=(()=>{
"use strict";
const NASA="https://svs.gsfc.nasa.gov/vis/a000000/a004800/a004851/starmap_2020_4k.exr";
const MIRROR="https://raw.githubusercontent.com/ShigureRune/TokieEditor/starmap-assets/starmap_2020_4k.exr";
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x)),TAU=2*Math.PI,rad=Math.PI/180;
let maps=null,version=0,loading=false,info=null;
const cache=new WeakMap();
function quality(q,mobile=false){return q==="2k"?2048:q==="4k"?4096:mobile?2048:4096;}
function isMobile(){return typeof matchMedia==="function"&&matchMedia("(pointer: coarse)").matches;}
// Preflight the exact supported single-part RGB HALF scanline format, before decoder allocation.
function inspect(buffer){
 const d=new DataView(buffer);if(d.byteLength<9||d.getUint32(0,true)!==20000630||d.getUint32(4,true)!==2)throw Error("単一パートのscanline EXRを指定してください。");
 let p=8;const str=end=>{let a="";while(p<end){const c=d.getUint8(p++);if(!c)return a;a+=String.fromCharCode(c);if(a.length>255)break;}throw Error("EXRヘッダーが不正です。");};
 let w=0,h=0,channels=[],compression=-1,order=-1;
 const bound=Math.min(d.byteLength,65536);
 for(;;){const key=str(bound);if(!key)break;const type=str(bound);if(p+4>bound)throw Error("EXRヘッダーが不正です。");const len=d.getUint32(p,true);p+=4;const end=p+len;if(end>bound)throw Error("EXR属性が不正です。");
  if(key==="dataWindow"&&type==="box2i"&&len===16){if(d.getInt32(p,true)||d.getInt32(p+4,true))throw Error("原点0のEXRのみ対応。");w=d.getInt32(p+8,true)+1;h=d.getInt32(p+12,true)+1;}
  if(key==="compression"&&len===1)compression=d.getUint8(p);
  if(key==="lineOrder"&&len===1)order=d.getUint8(p);
  if(key==="channels"&&type==="chlist"){while(p<end){const name=str(end);if(!name)break;if(p+16>end||d.getInt32(p,true)!==1||d.getInt32(p+8,true)!==1||d.getInt32(p+12,true)!==1)throw Error("RGB HALFの等間隔チャンネルのみ対応。");channels.push(name);p+=16;}}
  p=end;
 }
 if(![2048,4096,8192].includes(w)||h!==w/2||channels.sort().join(",")!=="B,G,R"||![0,2,3].includes(compression)||order!==0)throw Error("2K/4K/8Kの2:1 RGB HALF EXR（NONE/ZIPS/ZIP）が必要です。");
 const chunks=Math.ceil(h/(compression===3?16:1));
 if(p+chunks*8>d.byteLength)throw Error("EXRが途中で切れています。");
 for(let i=0;i<chunks;i++){const off=Number(d.getBigUint64(p+i*8,true));if(!Number.isSafeInteger(off)||off<p+chunks*8||off+8>d.byteLength||off+8+d.getUint32(off+4,true)>d.byteLength)throw Error("EXRが途中で切れています。");}
 return {width:w,height:h};
}
function half(n){const e=(n>>10)&31,f=n&1023;return (n&32768?-1:1)*(e===0?f*2**-24:e===31?f?NaN:Infinity:(1+f/1024)*2**(e-15));}
const halfTable=Float32Array.from({length:65536},(_,i)=>half(i));
// Three EXRLoader returns bottom-up RGBA HALF. Store north at row zero.
// Solid-angle weighted linear averages preserve integrated spherical flux.
function reduce(decoded,width){
 const sw=decoded.width,sh=decoded.height,k=sw/width,height=width/2;
 if(!Number.isInteger(k)||k<1||decoded.data.length!==sw*sh*4||!(decoded.data instanceof Uint16Array))throw Error("EXRのRGBデータが不正です。");
 const data=new Float32Array(width*height*3),src=decoded.data;
 for(let y=0;y<height;y++){
  const weights=Array.from({length:k},(_,j)=>Math.sin(Math.PI*(y*k+j+1)/sh-Math.PI/2)-Math.sin(Math.PI*(y*k+j)/sh-Math.PI/2));
  const weight=k*weights.reduce((a,b)=>a+b,0);
  for(let x=0;x<width;x++){
   const dest=(y*width+x)*3;
   for(let j=0;j<k;j++)for(let i=0;i<k;i++){
    const at=((sh-1-y*k-j)*sw+x*k+i)*4;
    for(let c=0;c<3;c++){const v=halfTable[src[at+c]];if(!Number.isFinite(v))throw Error("EXRに非有限輝度が含まれます。");data[dest+c]+=Math.max(0,v)*weights[j]/weight;}
   }
  }
 }
 return {width,height,data};
}
// Inverse of the calendar frame's orthonormal equatorial-to-local matrix.
// Mean mode follows its equatorial-observer rotation around local X.
function mip(map){
 const width=map.width/2,height=map.height/2,data=new Float32Array(width*height*3);
 for(let y=0;y<height;y++){
  const a=Math.cos(Math.PI*y/height)-Math.cos(Math.PI*(y+.5)/height),b=Math.cos(Math.PI*(y+.5)/height)-Math.cos(Math.PI*(y+1)/height),w=2*(a+b);
  for(let x=0;x<width;x++)for(let k=0;k<3;k++){
   const i=(2*y*map.width+2*x)*3+k,j=i+map.width*3;
   data[(y*width+x)*3+k]=((map.data[i]+map.data[i+3])*a+(map.data[j]+map.data[j+3])*b)/w;
  }
 }
 return {width,height,data};
}
function equatorial(x,y,z,matrix,pitch=0,rotation=0,jd=null){
 const c=Math.cos(rotation*rad),s=Math.sin(rotation*rad),a=c*x-s*z,b=s*x+c*z;x=a;z=b;
 let e;
 if(matrix)e=[matrix[0][0]*x+matrix[1][0]*y+matrix[2][0]*z,matrix[0][1]*x+matrix[1][1]*y+matrix[2][1]*z,matrix[0][2]*x+matrix[1][2]*y+matrix[2][2]*z];
 else{const c=Math.cos(pitch*rad),s=Math.sin(pitch*rad);e=[-c*y-s*z,-s*y+c*z,x];}
 if(Number.isFinite(jd)){
  // Invert IAU 1976 precession (mean equator/equinox of date -> J2000).
  const T=(jd-2451545)/36525,sec=rad/3600;
  const za=(2306.2181*T+.30188*T*T+.017998*T*T*T)*sec,zp=(2306.2181*T+1.09468*T*T+.018203*T*T*T)*sec,th=(2004.3109*T-.42665*T*T-.041833*T*T*T)*sec;
  const rz=(v,a)=>[Math.cos(a)*v[0]-Math.sin(a)*v[1],Math.sin(a)*v[0]+Math.cos(a)*v[1],v[2]];
  e=rz(e,-zp);e=[Math.cos(th)*e[0]+Math.sin(th)*e[2],e[1],-Math.sin(th)*e[0]+Math.cos(th)*e[2]];e=rz(e,-za);
 }
 return e;
}
// NASA map: RA=0 at center; RA increases leftward; north at top.
function uv(e){return [((.5-Math.atan2(e[1],e[0])/TAU)%1+1)%1,.5-Math.asin(clamp(e[2],-1,1))/Math.PI];}
function sample(map,u,v,out){
 const w=map.width,h=map.height,x=u*w-.5,y=clamp(v*h-.5,0,h-1),ix=Math.floor(x),iy=Math.floor(y),a=x-ix,b=y-iy;
 const x0=(ix+w)%w,x1=(x0+1)%w,y1=Math.min(h-1,iy+1),d=map.data;
 for(let k=0;k<3;k++)out[k]=(d[(iy*w+x0)*3+k]*(1-a)+d[(iy*w+x1)*3+k]*a)*(1-b)+(d[(y1*w+x0)*3+k]*(1-a)+d[(y1*w+x1)*3+k]*a)*b;
 return out;
}
function display(value,exposure){const x=-Math.expm1(-Math.max(0,value)*2**exposure);return x<=.0031308?12.92*x:1.055*x**(1/2.4)-.055;}
async function load(blob,q="auto"){
 if(loading)throw Error("星図の読み込み中です。");loading=true;
 try{
  if(!blob||blob.size>160*1024*1024)throw Error("8K以下のEXRを指定してください。");
  const buffer=await blob.arrayBuffer(),header=inspect(buffer),mobile=isMobile();
  if(mobile&&header.width>4096)throw Error("スマホでは縮小済み2K/4K EXRを選択してください。");
  const [{EXRLoader},{HalfFloatType}]=await Promise.all([import("./vendor/three-r170/examples/jsm/loaders/EXRLoader.js"),import("three")]);
  const decoded=new EXRLoader().setDataType(HalfFloatType).parse(buffer);
  const max=Math.min(header.width,quality(q,mobile)),next={};
  next[2048]=reduce(decoded,2048);
  if(max>=4096)next[4096]=reduce(decoded,4096);
  for(let size=1024;size>=128;size/=2)next[size]=mip(next[size*2]);
  maps=next;version++;info={name:blob.name||"NASA starmap",sourceWidth:header.width,width:max};
  return {...info};
 }finally{loading=false;}
}
// The asset branch contains the original EXR, published by publish-starmap.yml.
async function download(q,fetcher=fetch,loader=load){
 const errors=[];
 for(const [name,url] of [["GitHub",MIRROR],["NASA",NASA]]){
  try{
   const response=await fetcher(url,{mode:"cors",credentials:"omit"});
   if(!response.ok)throw Error("HTTP "+response.status);
   const blob=await response.blob();
   return await loader(blob,q);
  }catch(e){errors.push(name+": "+(e.message||String(e)));}
 }
 throw Error("HDR星図の自動取得に失敗しました。("+errors.join(" / ")+")");
}
function status(){return {loading,ready:!!maps,info};}
function clear(){maps=null;info=null;version++;}
function paint(canvas,ctx,row,rig,basis,width,height,w,h){
 if(!maps)return false;
 const p=row.item.props,base=maps[quality(p.starMapQuality,isMobile())]||maps[2048],edge=base.width===2048?480:800;
 const scale=Math.min(1,edge/Math.max(w,h)),sw=Math.max(1,Math.round(w*scale)),sh=Math.max(1,Math.round(h*scale)),f=height/(2*Math.tan(rig.fov*rad/2))*rig.zoom/100;
 const footprint=base.width/(TAU*Math.max(1,f*sw/width));
 const level=Math.min(Math.log2(base.width/128),Math.max(0,Math.log2(Math.max(1,footprint))));
 const map=maps[base.width/2**Math.floor(level)],coarse=maps[base.width/2**Math.ceil(level)],mix=level%1;
 const key=JSON.stringify([version,base.width,sw,sh,width,height,f,basis,row.skyStarMatrix,row.skyClockRotationX,row.skyStarJd,p.starRotation,p.starMapExposure,p.starOpacity,p.horizonFade]);
 let entry=cache.get(canvas);
 if(!entry||entry.sw!==sw||entry.sh!==sh){const surface=canvas.ownerDocument.createElement("canvas");surface.width=sw;surface.height=sh;const g=surface.getContext("2d");if(!g)return false;entry={surface,g,image:g.createImageData(sw,sh),sw,sh};cache.set(canvas,entry);}
 if(entry.key!==key){
  const pixels=entry.image.data,exposure=p.starMapExposure??8,opacity=clamp(p.starOpacity/100,0,1),out=[0,0,0],out2=[0,0,0];
  // The inverse sky transform is linear: compute once per raster, not per ray.
  const axes=[[1,0,0],[0,1,0],[0,0,1]].map(v=>equatorial(...v,row.skyStarMatrix,row.skyClockRotationX||0,p.starRotation,row.skyStarJd));
  const v0=basis.map(b=>b.x),v1=basis.map(b=>b.y),v2=basis.map(b=>b.distance);
  const combine=v=>[0,1,2].map(i=>v[0]*axes[0][i]+v[1]*axes[1][i]+v[2]*axes[2][i]);
  const right=combine(v0),down=combine(v1),front=combine(v2);
  for(let y=0;y<sh;y++){const py=(y+.5)*height/sh-height/2;for(let x=0;x<sw;x++){
   const px=(x+.5)*width/sw-width/2,n=Math.hypot(px,py,f)||1,i=(y*sw+x)*4;
   const localY=(px*v0[1]+py*v1[1]+f*v2[1])/n;
   if(localY>0){pixels.fill(0,i,i+4);continue;}
   const a=px*right[0]+py*down[0]+f*front[0],b=px*right[1]+py*down[1]+f*front[1],c=px*right[2]+py*down[2]+f*front[2];
   const u=((.5-Math.atan2(b,a)/TAU)%1+1)%1,v=.5-Math.asin(clamp(c/n,-1,1))/Math.PI;
   sample(map,u,v,out);if(mix>0){sample(coarse,u,v,out2);for(let k=0;k<3;k++)out[k]+=mix*(out2[k]-out[k]);}const r=display(out[0],exposure),g=display(out[1],exposure),b1=display(out[2],exposure),peak=Math.max(r,g,b1);
   const fade=1-clamp(p.horizonFade/100,0,1)*(1-clamp(-localY*4,0,1));
   if(peak<=0){pixels.fill(0,i,i+4);continue;}
   pixels[i]=255*r/peak;pixels[i+1]=255*g/peak;pixels[i+2]=255*b1/peak;pixels[i+3]=255*peak*opacity*fade;
  }}
  entry.g.putImageData(entry.image,0,0);entry.key=key;
 }
 ctx.save();ctx.globalCompositeOperation="lighter";ctx.globalAlpha=1;ctx.drawImage(entry.surface,0,0,w,h);ctx.restore();return true;
}
return Object.freeze({NASA,MIRROR,quality,inspect,half,reduce,mip,equatorial,uv,sample,display,load,download,status,clear,paint});
})();
if(typeof module!=="undefined"&&module.exports)module.exports=TokieStarMap;
