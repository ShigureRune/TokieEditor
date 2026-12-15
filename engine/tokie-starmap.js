/* HYG v4.1 J2000 star catalogue. Data: Astronexus / CC BY-SA 4.0.
   Binary: TSC1, uint32 count, then float32 RA rad, Dec rad, V mag, B-V. */
const TokieStarMap=(()=>{
"use strict";
const URL="https://raw.githubusercontent.com/ShigureRune/TokieEditor/star-catalog-assets/hyg-v41.bin";
const rad=Math.PI/180,clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
let catalog=null,loading=false,info=null;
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

function parse(buffer){
 const d=new DataView(buffer);
 if(d.byteLength<8||d.getUint32(0,false)!==0x54534331)throw Error("恒星カタログ形式が不正です。");
 const n=d.getUint32(4,true);
 if(!n||n>200000||d.byteLength!==8+n*16)throw Error("恒星カタログの件数・サイズが不正です。");
 // Precompute unit vectors once. Magnitude order permits early termination.
 const data=new Float32Array(n*5);
 let previous=-Infinity;
 for(let i=0;i<n;i++){
  const off=8+i*16,ra=d.getFloat32(off,true),dec=d.getFloat32(off+4,true),mag=d.getFloat32(off+8,true),bv=d.getFloat32(off+12,true);
  if(![ra,dec,mag,bv].every(Number.isFinite)||ra<0||ra>Math.PI*2+1e-6||Math.abs(dec)>Math.PI/2+1e-6||mag< -5||mag>30||mag<previous||bv< -1||bv>5)throw Error("恒星データが不正です。");
  previous=mag;const c=Math.cos(dec),k=i*5;
  data[k]=c*Math.cos(ra);data[k+1]=c*Math.sin(ra);data[k+2]=Math.sin(dec);data[k+3]=mag;data[k+4]=bv;
 }
 return {count:n,data};
}
async function load(blob){
 if(!blob||blob.size>3200008)throw Error("恒星カタログの容量が不正です。");
 const buffer=await blob.arrayBuffer(),next=parse(buffer);
 catalog=next;info={name:blob.name||"HYG v4.1",count:next.count,bytes:buffer.byteLength};return {...info};
}
async function download(fetcher=fetch){
 if(loading)throw Error("恒星カタログ取得中です。");loading=true;
 try{const response=await fetcher(URL,{mode:"cors",credentials:"omit"});if(!response.ok)throw Error("HTTP "+response.status);return await load(await response.blob());}
 finally{loading=false;}
}
function status(){return {loading,ready:!!catalog,info};}
function clear(){catalog=null;info=null;}
function axesFor(basis,row){
 const p=row.item.props,axes=[[1,0,0],[0,1,0],[0,0,1]].map(v=>equatorial(...v,row.skyStarMatrix,row.skyClockRotationX||0,p.starRotation||0,row.skyStarJd));
 const combine=v=>[0,1,2].map(i=>v[0]*axes[0][i]+v[1]*axes[1][i]+v[2]*axes[2][i]);
 return {right:combine(basis.map(b=>b.x)),down:combine(basis.map(b=>b.y)),front:combine(basis.map(b=>b.distance)),vertical:axes[1]};
}
const dot=(a,x,y,z)=>a[0]*x+a[1]*y+a[2]*z;
function visibleStars(data,row,rig,basis,width,height,visit){
 const p=row.item.props,a=axesFor(basis,row),f=height/(2*Math.tan(rig.fov*rad/2))*rig.zoom/100;
 const effective=2*Math.atan(height/(2*f))/rad;
 // Limit magnitude in wide view; progressively include faint stars when zooming.
 const exposure=clamp(p.starMapExposure??0,-12,20),limit=clamp(7+2.6*Math.log10(45/Math.max(.001,effective))+exposure*.5,0,30);
 const kx=(width/2+4)/f,ky=(height/2+4)/f;
 for(let i=0;i<data.length;i+=5){
  const mag=data[i+3];if(mag>limit)break;
  const x=data[i],y=data[i+1],z=data[i+2],depth=dot(a.front,x,y,z);if(depth<=0)continue;
  const hx=dot(a.right,x,y,z),hy=dot(a.down,x,y,z);
  if(Math.abs(hx)>kx*depth||Math.abs(hy)>ky*depth)continue;
  const vertical=dot(a.vertical,x,y,z);if(vertical>0)continue;
  const fade=1-clamp((p.horizonFade??0)/100,0,1)*(1-clamp(-vertical*4,0,1));
  visit(width/2+f*hx/depth,height/2+f*hy/depth,mag,data[i+4],fade,limit);
 }
}
function color(bv){
 const t=clamp((bv+.35)/2.35,0,1);
 return t<.45?[Math.round(185+70*t/.45),Math.round(210+45*t/.45),255]:[255,Math.round(255-105*(t-.45)/.55),Math.round(255-160*(t-.45)/.55)];
}
// Perceptual display response, not a change to the astronomical magnitudes.
function starAppearance(mag,exposure,opacity,fade,size,height){
 const signal=10**(-.2*(mag-5))*2**(clamp(exposure,-12,20)/2);
 const response=signal/(1+signal);
 const alpha=clamp(response*opacity*fade,0,1);
 // Radius is in actual raster pixels; do not shrink faint stars below one
 // raster pixel diameter even on mobile or in the narrow telescope view.
 const r=(.85+1.45*response)*clamp(size/1.4,.15,5.72)*Math.max(1,height/1080);
 return {alpha,r};
}
function paint(canvas,ctx,row,rig,basis,width,height,w,h){
 if(!catalog)return false;
 const p=row.item.props,opacity=clamp(p.starOpacity/100,0,1),scale=h/height,exposure=p.starMapExposure??0;
 ctx.save();ctx.globalCompositeOperation="lighter";
 visibleStars(catalog.data,row,rig,basis,width,height,(x,y,mag,bv,fade,limit)=>{
  const {alpha,r}=starAppearance(mag,exposure,opacity,fade,p.starSize??1.4,h);
  if(alpha<1/255)return;
  const rgb=color(bv);ctx.fillStyle="rgb("+rgb.join(",")+")";ctx.globalAlpha=alpha;
  ctx.beginPath();ctx.arc(x*w/width,y*scale,r,0,Math.PI*2);ctx.fill();
 });
 ctx.restore();return true;
}
return Object.freeze({URL,parse,load,download,status,clear,equatorial,axesFor,visibleStars,color,starAppearance,paint});
})();
if(typeof module!=="undefined"&&module.exports)module.exports=TokieStarMap;
