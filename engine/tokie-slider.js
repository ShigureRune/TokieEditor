/* YMM-style display ranges. Existing model limits remain authoritative. */
(function(root,factory){
 const api=factory();
 if(typeof module!=="undefined"&&module.exports)module.exports=api;
 else root.TokieSlider=api;
})(typeof globalThis!=="undefined"?globalThis:this,function(){
 "use strict";
 const clamp=(v,lo,hi)=>Math.min(hi,Math.max(lo,v));
 function baseRange(key,lo,hi,width=1920,height=1080){
  let lower=lo,upper=hi;
  const axes={x:width/2,y:height/2,z:500};
  if(Object.hasOwn(axes,key)){lower=-axes[key];upper=axes[key];}
  else if(/^rotation[XYZ]?$/.test(key)){lower=-360;upper=360;}
  else if(["start","length","offset"].includes(key))upper=60;
  else if(["fadeIn","fadeOut"].includes(key))upper=5;
  else if(key==="scale")upper=200;
  else if(key==="focusDistance")upper=2000;
  else if(key==="focusRange")upper=1000;
  else if(key==="skyTimeStart")return [lo,hi];
  else if(key!=="layer"){
   if(lo<-100&&hi>0)lower=-100;
   if(hi>100&&lo<100)upper=100;
  }
  lower=clamp(lower,lo,hi);upper=clamp(upper,lo,hi);
  return lower<upper?[lower,upper]:[lo,hi];
 }
 function displayRange(lo,hi,base,value,previous,edge=0){
  const [a,b]=base;
  value=clamp(Number.isFinite(value)?value:lo,lo,hi);
  const same=previous&&previous.lo===lo&&previous.hi===hi&&previous.a===a&&previous.b===b;
  let tier=1;
  const limits=t=>[clamp(a<0?a*t:a,lo,hi),clamp(b>0?b*t:b,lo,hi)];
  if(same&&previous.value===value&&!edge)tier=previous.tier;
  else for(let i=0;i<1024;i++){
   const [left,right]=limits(tier);
   const outward=(value===right&&right<hi&&(edge>0||(same&&value>previous.value)))||(value===left&&left>lo&&(edge<0||(same&&value<previous.value)));
   if(value>=left&&value<=right&&!outward)break;
   const next=tier*2;
   if(!Number.isFinite(next)||limits(next).every((v,j)=>v===[left,right][j]))break;
   tier=next;
  }
  const [min,max]=limits(tier);
  return {lo,hi,a,b,value,tier,min,max};
 }
 function trackStep(value,direction,lo,hi){return clamp(value+Math.sign(direction),lo,hi);}
 function geometry(left,width,thumb,min,max,value){
  const inset=Math.min(width/2,thumb/2),travel=Math.max(0,width-2*inset);
  return {start:left+inset,travel,center:left+inset+travel*(max>min?clamp((value-min)/(max-min),0,1):0),half:thumb/2};
 }
 return Object.freeze({baseRange,displayRange,trackStep,geometry});
});
