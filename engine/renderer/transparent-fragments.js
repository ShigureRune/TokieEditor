(function(root){
 "use strict";
 // Reference source-over composition for depth-peeled fragments. Colors are
 // linear RGB; depth increases away from the camera. Equal depths use a
 // stable draw order to avoid frame-to-frame flicker.
 function compositeFragments(fragments,background=[0,0,0,0],limit=8){
  if(!Array.isArray(fragments)||!Number.isInteger(limit)||limit<1)throw Error("Invalid fragment list");
  const sorted=fragments.map((f,index)=>{
   if(!Number.isFinite(f.depth)||!Array.isArray(f.color)||f.color.length!==4||
      !f.color.every(Number.isFinite)||f.color[3]<0||f.color[3]>1)throw Error("Invalid fragment");
   return {...f,index};
  }).sort((a,b)=>b.depth-a.depth||a.index-b.index);
  if(sorted.length>limit)return null;
  let [r,g,b,a]=background;
  if(![r,g,b,a].every(Number.isFinite)||a<0||a>1)throw Error("Invalid background");
  // Accumulate premultiplied values internally.
  r*=a;g*=a;b*=a;
  for(const f of sorted){
   const [fr,fg,fb,fa]=f.color;
   r=fr*fa+r*(1-fa);g=fg*fa+g*(1-fa);b=fb*fa+b*(1-fa);a=fa+a*(1-fa);
  }
  return a?[r/a,g/a,b/a,a]:[0,0,0,0];
 }
 const api={compositeFragments};
 if(typeof module==="object"&&module.exports)module.exports=api;else root.TokieTransparentFragments=api;
})(typeof globalThis!=="undefined"?globalThis:this);
