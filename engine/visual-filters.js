/* Static per-source visual filters, saved in the existing workspaceEffects object. */
const TokieVisualFilters=(()=>{
"use strict";
const fields={
 chroma:[["color","キー色",null,null,null,"#00ff00"],["tolerance","許容範囲 %",0,100,1,15],["softness","境界の柔らかさ %",0,100,1,10]],
 blur:[["value","ぼかし px",0,50,1,5]],
 color:[["brightness","明るさ %",0,200,1,100],["contrast","コントラスト %",0,200,1,100],["saturation","彩度 %",0,300,1,100],["hue","色相 °",-180,180,1,0],["grayscale","グレースケール %",0,100,1,0]],
 shadow:[["x","X距離 px",-100,100,1,8],["y","Y距離 px",-100,100,1,8],["radius","柔らかさ px",0,50,1,8],["color","色",null,null,null,"#000000"]],
 glow:[["radius","発光半径 px",0,50,1,12],["color","色",null,null,null,"#a6e9ff"]],
 outline:[["width","縁取り幅 px",0,20,1,2],["color","色",null,null,null,"#000000"]]
};
const names={chroma:"クロマキー合成",blur:"ぼかし",color:"色調補正",shadow:"影",glow:"発光",outline:"簡易縁取り",meshShatter:"立体破砕"};
const shatterDefaults=Object.freeze({count:64,duration:2,spread:470,gravity:300,spin:240,hold:15,seed:1}),shatterLimits={count:[8,125],duration:[.1,30],spread:[0,4000],gravity:[-2000,2000],spin:[0,1440],hold:[0,90],seed:[0,4294967295]};
function defaults(key){if(key==="meshShatter")return {...shatterDefaults};if(!Object.hasOwn(fields,key))throw Error("未対応フィルター");const o=Object.fromEntries(fields[key].map(([k,l,min,max,step,v])=>[k,v]));return key==="blur"?o.value:o;}
function validate(key,value){
 if(!Object.hasOwn(fields,key))throw Error("未対応フィルター");
 if(value===null)return;
 const obj=key==="blur"?{value}:value;
 if(!obj||typeof obj!=="object"||Array.isArray(obj)||Object.keys(obj).length!==fields[key].length)throw Error(names[key]+" の設定が不正です。");
 for(const [k,l,min,max] of fields[key]){
  const v=obj[k];if(!Object.hasOwn(obj,k)||(min===null?typeof v!=="string"||!/^#[0-9a-f]{6}$/i.test(v):typeof v!=="number"||!Number.isFinite(v)||v<min||v>max))throw Error(names[key]+" / "+l+" の値が不正です。");
 }
}
function validateChain(stages){
 if(!Array.isArray(stages))throw Error("フィルターの順序は配列で指定してください。");
 let shatterSeen=false;
 for(let index=0;index<stages.length;index++){
  const stage=stages[index];
  if(!stage||typeof stage!=="object"||Object.keys(stage).length!==2||stage.value==null)throw Error("フィルター段の設定が不正です。");
  if(stage.type==="meshShatter"){
   if(index!==0||shatterSeen||!stage.value||typeof stage.value!=="object"||Array.isArray(stage.value)||Object.keys(stage.value).some(k=>!Object.hasOwn(shatterLimits,k)))throw Error("立体破砕は3Dフィルター連鎖の先頭に1つだけ指定できます。");
   for(const [k,v] of Object.entries(stage.value)){const [lo,hi]=shatterLimits[k];if(typeof v!=="number"||!Number.isFinite(v)||v<lo||v>hi||["count","seed"].includes(k)&&!Number.isInteger(v))throw Error("立体破砕の設定が不正です: "+k);}
   shatterSeen=true;
  }else validate(stage.type,stage.value);
 }
}
// Squared RGB distance in sRGB, normalized to the RGB cube diagonal.
function chromaBounds(value){
 validate("chroma",value);
 const low=(value.tolerance/100)**2,high=(Math.min(100,value.tolerance+value.softness)/100)**2;
 return {key:[1,3,5].map(i=>parseInt(value.color.slice(i,i+2),16)/255),low,high};
}
function chromaAlpha(r,g,b,value){
 const {key,low,high}=chromaBounds(value);
 const d=((r/255-key[0])**2+(g/255-key[1])**2+(b/255-key[2])**2)/3;
 return high===low?Number(d>low):Math.max(0,Math.min(1,(d-low)/(high-low)));
}
// SVG filter graph preserves source RGB and multiplies original alpha by the mask.
let chromaDefs=null;
const chromaNodes=new Map();
function chromaSignature(v){return JSON.stringify([v.color.toLowerCase(),v.tolerance,v.softness]);}
function chromaFilter(value){
 const {key,low,high}=chromaBounds(value);
 if(typeof document==="undefined")return "none";
 const signature=chromaSignature(value);
 if(!chromaDefs?.isConnected){
  chromaNodes.clear();
  const svg=document.createElementNS("http://www.w3.org/2000/svg","svg");
  svg.setAttribute("width","0");svg.setAttribute("height","0");svg.setAttribute("aria-hidden","true");
  svg.style.cssText="position:absolute;pointer-events:none";
  chromaDefs=document.createElementNS(svg.namespaceURI,"defs");svg.append(chromaDefs);document.body.append(svg);
 }
 if(chromaNodes.has(signature))return "url(#"+chromaNodes.get(signature).id+")";
 const ns=chromaDefs.namespaceURI,make=(name,attrs={})=>{const n=document.createElementNS(ns,name);for(const [k,v] of Object.entries(attrs))n.setAttribute(k,String(v));return n;};
 const id="tokieChroma-"+value.color.slice(1).toLowerCase()+"-"+String(value.tolerance).replace(".","p")+"-"+String(value.softness).replace(".","p");
 const filter=make("filter",{id,x:"-100%",y:"-100%",width:"300%",height:"300%","color-interpolation-filters":"sRGB"});
 const squared=make("feComponentTransfer",{in:"SourceGraphic",result:"squared"});
 for(let i=0;i<3;i++)squared.append(make("feFunc"+"RGB"[i],{type:"table",tableValues:Array.from({length:256},(_,j)=>((j/255-key[i])**2).toFixed(8)).join(" ")}));
 const distance=make("feColorMatrix",{in:"squared",type:"matrix",values:"0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  .333333333 .333333333 .333333334 0 0",result:"distance"});
 const ramp=make("feComponentTransfer",{in:"distance",result:"mask"});
 const slope=high===low?65536:1/(high-low);
 ramp.append(make("feFuncA",{type:"linear",slope,intercept:-low*slope}));
 const mask=make("feComposite",{in:"SourceGraphic",in2:"mask",operator:"in"});
 filter.append(squared,distance,ramp,mask);chromaDefs.append(filter);chromaNodes.set(signature,filter);
 return "url(#"+id+")";
}
function pruneChroma(effects){
 if(!chromaDefs?.isConnected)return;
 const active=new Set();
 for(const e of effects){for(const v of [e?.chroma,...(e?.visualChain||[]).filter(s=>s.type==="chroma").map(s=>s.value)])if(v)active.add(chromaSignature(v));}
 for(const [signature,node] of chromaNodes)if(!active.has(signature)){node.remove();chromaNodes.delete(signature);}
}
function css(effects,width){
 if(!Number.isFinite(width)||width<=0)return "none";
 const f=[],e=effects||{},px=v=>Number((v*100/width).toFixed(8))+"cqw";
 for(const key of Object.keys(fields))if(e[key]!==undefined&&e[key]!==null)validate(key,e[key]);
 if(e.chroma){const filter=chromaFilter(e.chroma);if(filter!=="none")f.push(filter);}
 if(e.blur)f.push("blur("+px(e.blur)+")");
 if(e.color){const c=e.color;f.push("brightness("+c.brightness+"%)","contrast("+c.contrast+"%)","saturate("+c.saturation+"%)","hue-rotate("+c.hue+"deg)","grayscale("+c.grayscale+"%)");}
 // Directional alpha shadows approximate a border, not a true morphological stroke.
 if(e.outline?.width){const o=e.outline,d=px(o.width/2),n=px(-o.width/2);for(const [x,y] of [[d,"0px"],[n,"0px"],["0px",d],["0px",n]])f.push("drop-shadow("+x+" "+y+" 0px "+o.color+")");}
 if(e.glow?.radius){const g=e.glow;f.push("drop-shadow(0px 0px "+px(g.radius)+" "+g.color+")");}
 if(e.shadow){const s=e.shadow;f.push("drop-shadow("+px(s.x)+" "+px(s.y)+" "+px(s.radius)+" "+s.color+")");}
 if(e.visualChain){
  validateChain(e.visualChain);
  for(const {type,value} of e.visualChain){
   if(type==="meshShatter")continue;
   const stage=css({[type]:value},width);
   if(stage!=="none")f.push(stage);
  }
 }
 return f.join(" ")||"none";
}
for(const rows of Object.values(fields)){for(const row of rows)Object.freeze(row);Object.freeze(rows);}
return Object.freeze({fields:Object.freeze(fields),names:Object.freeze(names),defaults,validate,validateChain,css,chromaAlpha,pruneChroma});
})();
if(typeof module!=="undefined"&&module.exports)module.exports=TokieVisualFilters;
