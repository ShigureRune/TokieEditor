/* Original, alpha-preserving animated enchantment glint; no game files required. */
(function(root){
"use strict";
const defaults=()=>({color:"#a855f7",strength:55,speed:.7,spacing:28,angle:35});
const ranges={strength:[0,100],speed:[-5,5],spacing:[10,80],angle:[-180,180]};
function normalize(v){
 if(!v||typeof v!=="object"||Array.isArray(v)||Object.keys(v).some(k=>k!=="color"&&!Object.hasOwn(ranges,k)))throw Error("エンチャント設定が不正です。");
 const p={...defaults(),...v};
 if(typeof p.color!=="string"||!/^#[0-9a-f]{6}$/i.test(p.color))throw Error("エンチャント色は #RRGGBB 形式です。");
 for(const [k,[lo,hi]] of Object.entries(ranges))if(typeof p[k]!=="number"||!Number.isFinite(p[k])||p[k]<lo||p[k]>hi)throw Error(k+" の設定範囲が不正です。");
 return p;
}
function supported(c){return !!c&&["image","video","psd","text","model","particle"].includes(c.kind)&&c.ymType!=="VoiceItem";}
const wrap=x=>((x%1)+1)%1;
function offset(p,t){
 const a=p.angle*Math.PI/180,phase=wrap(t*p.speed)*p.spacing/100;
 return {dx:Math.cos(a)*phase,dy:Math.sin(a)*phase};
}
function tile(p,size=256){
 p=normalize(p);
 if(!Number.isInteger(size)||size<8||size>512)throw Error("光沢画像サイズ不正");
 const data=new Uint8ClampedArray(size*size*4),a=p.angle*Math.PI/180,dx=Math.cos(a),dy=Math.sin(a),period=p.spacing/100,rgb=[1,3,5].map(i=>parseInt(p.color.slice(i,i+2),16));
 for(let y=0;y<size;y++)for(let x=0;x<size;x++){
  const u=wrap((dx*(-1+3*(x+.5)/size)+dy*(-1+3*(y+.5)/size))/period),dist=Math.min(u,1-u),band=Math.max(0,1-dist/.23),v=.12+.88*band*band,k=(y*size+x)*4;
  const shine=band*.36;for(let i=0;i<3;i++)data[k+i]=Math.round(rgb[i]+(255-rgb[i])*shine);
  data[k+3]=Math.round(255*p.strength/100*v*.8);
 }return data;
}
function renderer(doc,host){
 const ns="http://www.w3.org/2000/svg",records=new Map();let svg=null,defs=null;
 function el(name,attributes){const n=doc.createElementNS(ns,name);for(const [k,v] of Object.entries(attributes||{}))n.setAttribute(k,String(v));return n;}
 function filter(id,value,time){
  const p=normalize(value);if(!p.strength)return "";
  if(!svg){svg=el("svg",{width:0,height:0,"aria-hidden":"true"});svg.style.cssText="position:absolute;pointer-events:none";defs=el("defs");svg.append(defs);}
  if(!svg.isConnected)host.append(svg);
  let r=records.get(id);if(!r){const f=el("filter",{id:"tokieMinecraftGlint"+id,x:"-100%",y:"-100%",width:"300%",height:"300%",primitiveUnits:"objectBoundingBox","color-interpolation-filters":"sRGB"}),area={x:-1,y:-1,width:3,height:3};
   const image=el("feImage",{...area,preserveAspectRatio:"none",result:"glintTile"}),shift=el("feOffset",{...area,in:"glintTile",result:"movingGlint"}),composite=el("feComposite",{...area,in:"movingGlint",in2:"SourceGraphic",operator:"atop"});
   f.append(image,shift,composite);defs.append(f);r={f,image,shift,key:null};records.set(id,r);
  }
  const key=JSON.stringify([p.color,p.strength,p.spacing,p.angle]);
  if(key!==r.key){const c=doc.createElement("canvas");c.width=c.height=256;const ctx=c.getContext("2d"),image=ctx.createImageData(256,256);image.data.set(tile(p));ctx.putImageData(image,0,0);const url=c.toDataURL("image/png");r.image.setAttribute("href",url);r.image.setAttributeNS("http://www.w3.org/1999/xlink","xlink:href",url);r.key=key;}
  const {dx,dy}=offset(p,time);r.shift.setAttribute("dx",String(dx));r.shift.setAttribute("dy",String(dy));
  return "url(#"+r.f.id+")";
 }
 function prune(keep){for(const [id,r] of records)if(!keep.has(id)){r.f.remove();records.delete(id);}if(!records.size&&svg){svg.remove();svg=defs=null;}}
 return {filter,prune};
}
const api={defaults,normalize,supported,offset,tile,renderer};if(typeof module==="object"&&module.exports)module.exports=api;else root.TokieMinecraftGlint=api;
})(globalThis);
