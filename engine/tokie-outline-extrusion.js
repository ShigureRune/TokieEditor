/* Independent static image-to-GLB contour extrusion. No Minecraft plugin dependency. */
(function(root){
"use strict";
const MAX_SIDE=256,MAX_QUADS=60000,MAX_SOURCE_PIXELS=16000000;
function settings(v={}){
 const depth=v.depth??6.25,threshold=v.threshold??50;
 if(!Number.isFinite(depth)||depth<.1||depth>100||!Number.isFinite(threshold)||threshold<1||threshold>100)throw Error("奥行きまたはアルファしきい値が範囲外です。");
 return {depth,threshold};
}
function dimensions(w,h,rgba){
 if(!Number.isInteger(w)||!Number.isInteger(h)||w<1||h<1||w>MAX_SIDE||h>MAX_SIDE||!(rgba instanceof Uint8Array||rgba instanceof Uint8ClampedArray)||rgba.length!==w*h*4)throw Error("輪郭画像の寸法またはRGBAが不正です。");
}
function keyedPixels(w,h,rgba,effects={},filterApi){
 dimensions(w,h,rgba);
 const keys=[effects.chroma,...(effects.visualChain||[]).filter(s=>s.type==="chroma").map(s=>s.value)].filter(Boolean);
 if(keys.length>16)throw Error("クロマキーは最大16段です。");
 const out=new Uint8ClampedArray(rgba);
 if(!keys.length)return out;
 if(!filterApi?.chromaAlpha)throw Error("クロマキーエンジンがありません。");
 for(const key of keys)filterApi.validate("chroma",key);
 for(let i=0;i<out.length;i+=4){
  let alpha=out[i+3];if(!alpha)continue;
  for(const key of keys)alpha*=filterApi.chromaAlpha(out[i],out[i+1],out[i+2],key);
  out[i+3]=Math.round(alpha);
 }
 return out;
}
function build(w,h,rgba,options={}){
 dimensions(w,h,rgba);const {depth,threshold}=settings(options);
 const mask=new Uint8Array(w*h),cut=Math.ceil(threshold*255/100),unit=1/Math.max(w,h),z=depth/200;
 let occupied=0,translucent=false;
 for(let i=0;i<mask.length;i++)if(rgba[i*4+3]>=cut){mask[i]=1;occupied++;if(rgba[i*4+3]<255)translucent=true;}
 if(!occupied)throw Error("しきい値以上のピクセルがありません。");
 const solid=(x,y)=>x>=0&&y>=0&&x<w&&y<h&&mask[y*w+x]===1;
 const position=[],normal=[],uv=[],indices=[];let capQuads=0,sideQuads=0;
 const X=x=>(x-w/2)*unit,Y=y=>(h/2-y)*unit;
 function quad(a,b,c,d,n,ta,tb,tc,td){
  if(indices.length/6>=MAX_QUADS)throw Error("輪郭が複雑すぎます。解像度またはしきい値を調整してください。");
  const i=position.length/3;position.push(...a,...b,...c,...d);for(let j=0;j<4;j++)normal.push(...n);
  uv.push(...ta,...tb,...tc,...td);indices.push(i,i+1,i+2,i,i+2,i+3);
 }
 function cap(x0,y0,x1,y1){
  const A=[X(x0),Y(y1),z],B=[X(x1),Y(y1),z],C=[X(x1),Y(y0),z],D=[X(x0),Y(y0),z];
  const E=[A[0],A[1],-z],F=[B[0],B[1],-z],G=[C[0],C[1],-z],H=[D[0],D[1],-z];
  const a=[x0/w,y1/h],b=[x1/w,y1/h],c=[x1/w,y0/h],d=[x0/w,y0/h];
  quad(A,B,C,D,[0,0,1],a,b,c,d);quad(F,E,H,G,[0,0,-1],b,a,d,c);capQuads+=2;
 }
 // Merge identical horizontal runs across rows; holes remain uncovered.
 let open=new Map();
 for(let y=0;y<=h;y++){
  const next=new Map();
  if(y<h)for(let x=0;x<w;){
   if(!solid(x,y)){x++;continue;}const start=x;while(x<w&&solid(x,y))x++;
   const key=start+":"+x;next.set(key,open.get(key)||{x0:start,x1:x,y0:y});
  }
  for(const [key,r] of open)if(!next.has(key))cap(r.x0,r.y0,r.x1,y);
  open=next;
 }
 // Only boundary edges, including holes. No internal cube walls.
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){
  if(!solid(x,y))continue;
  const l=X(x),r=X(x+1),t=Y(y),b=Y(y+1),s=[(x+.5)/w,(y+.5)/h];
  const A=[l,b,z],B=[r,b,z],C=[r,t,z],D=[l,t,z],E=[l,b,-z],F=[r,b,-z],G=[r,t,-z],H=[l,t,-z];
  const side=(a,b,c,d,n)=>{quad(a,b,c,d,n,s,s,s,s);sideQuads++;};
  if(!solid(x-1,y))side(E,A,D,H,[-1,0,0]);if(!solid(x+1,y))side(B,F,G,C,[1,0,0]);
  if(!solid(x,y-1))side(D,C,G,H,[0,1,0]);if(!solid(x,y+1))side(E,F,B,A,[0,-1,0]);
 }
 return {position:new Float32Array(position),normal:new Float32Array(normal),uv:new Float32Array(uv),indices:new Uint32Array(indices),occupied,capQuads,sideQuads,translucent};
}
function glb(mesh,png){
 if(!(png instanceof Uint8Array)||png.length<8||![137,80,78,71,13,10,26,10].every((x,i)=>png[i]===x))throw Error("埋め込みPNGが不正です。");
 const arrays=[mesh.position,mesh.normal,mesh.uv,mesh.indices],views=[],accessors=[];let length=0;
 for(let i=0;i<arrays.length;i++){
  const a=arrays[i];views.push({buffer:0,byteOffset:length,byteLength:a.byteLength,target:i===3?34963:34962});length+=a.byteLength;
  const n=i===2?2:i===3?1:3;
  const acc={bufferView:i,componentType:i===3?5125:5126,count:a.length/n,type:i===2?"VEC2":i===3?"SCALAR":"VEC3"};
  if(i===0){acc.min=[Infinity,Infinity,Infinity];acc.max=[-Infinity,-Infinity,-Infinity];for(let k=0;k<a.length;k++){let axis=k%3;acc.min[axis]=Math.min(acc.min[axis],a[k]);acc.max[axis]=Math.max(acc.max[axis],a[k]);}}
  accessors.push(acc);
 }
 views.push({buffer:0,byteOffset:length,byteLength:png.length});const pngAt=length;length+=png.length;
 const padded=(length+3)&~3;
 const doc={asset:{version:"2.0",generator:"Tokie Outline Extrusion"},scene:0,scenes:[{nodes:[0]}],nodes:[{mesh:0}],meshes:[{primitives:[{attributes:{POSITION:0,NORMAL:1,TEXCOORD_0:2},indices:3,material:0,mode:4}]}],materials:[{alphaMode:mesh.translucent?"BLEND":"OPAQUE",pbrMetallicRoughness:{baseColorTexture:{index:0},metallicFactor:0,roughnessFactor:1}}],textures:[{sampler:0,source:0}],samplers:[{magFilter:9728,minFilter:9728,wrapS:33071,wrapT:33071}],images:[{bufferView:4,mimeType:"image/png"}],buffers:[{byteLength:length}],bufferViews:views,accessors};
 const json=new TextEncoder().encode(JSON.stringify(doc)),jsonPad=(json.length+3)&~3,total=28+jsonPad+padded;
 if(total>32*1024*1024)throw Error("GLBの32MiB上限を超えました。");
 const out=new ArrayBuffer(total),v=new DataView(out),bytes=new Uint8Array(out);
 v.setUint32(0,0x46546c67,true);v.setUint32(4,2,true);v.setUint32(8,total,true);v.setUint32(12,jsonPad,true);v.setUint32(16,0x4e4f534a,true);bytes.fill(32,20,20+jsonPad);bytes.set(json,20);
 v.setUint32(20+jsonPad,padded,true);v.setUint32(24+jsonPad,0x004e4942,true);
 const at=28+jsonPad;
 for(let i=0;i<arrays.length;i++){const a=arrays[i],start=at+views[i].byteOffset;for(let n=0;n<a.length;n++){if(i===3)v.setUint32(start+n*4,a[n],true);else v.setFloat32(start+n*4,a[n],true);}}
 bytes.set(png,at+pngAt);return out;
}
async function fromFile(file,options,effects,filterApi){
 if(!file||!(/\.(png|jpe?g|webp|bmp)$/i.test(file.name)))throw Error("PNG・JPEG・WebP・BMPの静止画像を選択してください。");
 if(file.size>32*1024*1024)throw Error("画像は32MiB以下にしてください。");
 const opts=settings(options),url=URL.createObjectURL(file);
 try{
  const image=new Image();await new Promise((resolve,reject)=>{image.onload=resolve;image.onerror=()=>reject(Error("画像の読み込みに失敗しました。"));image.src=url;});
  const ow=image.naturalWidth,oh=image.naturalHeight;
  if(!ow||!oh||ow*oh>MAX_SOURCE_PIXELS)throw Error("元画像は1600万画素以下にしてください。");
  const scale=Math.min(1,MAX_SIDE/Math.max(ow,oh)),w=Math.max(1,Math.round(ow*scale)),h=Math.max(1,Math.round(oh*scale));
  const canvas=document.createElement("canvas");canvas.width=w;canvas.height=h;
  const ctx=canvas.getContext("2d",{willReadFrequently:true});if(!ctx)throw Error("Canvasを初期化できません。");
  ctx.imageSmoothingEnabled=false;ctx.drawImage(image,0,0,w,h);
  const data=ctx.getImageData(0,0,w,h);data.data.set(keyedPixels(w,h,data.data,effects,filterApi));
  const mesh=build(w,h,data.data,opts);ctx.putImageData(data,0,0);
  const png=await new Promise((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(Error("PNGの生成に失敗しました。")),"image/png"));
  const bytes=glb(mesh,new Uint8Array(await png.arrayBuffer()));
  const name=file.name.replace(/\.[^.]+$/,"")+"-extruded.glb";
  return {file:new File([bytes],name,{type:"model/gltf-binary"}),width:w,height:h,sourceWidth:ow,sourceHeight:oh,triangles:mesh.indices.length/3,occupied:mesh.occupied,translucent:mesh.translucent};
 }finally{URL.revokeObjectURL(url);}
}
const api={settings,keyedPixels,build,glb,fromFile,MAX_SIDE,MAX_QUADS};if(typeof module==="object"&&module.exports)module.exports=api;else root.TokieOutlineExtrusion=api;
})(globalThis);
