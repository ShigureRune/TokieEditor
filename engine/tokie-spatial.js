/* Planar 3D editing helpers. Existing renderer and native project schema are unchanged. */
const TokieSpatial=(()=>{
"use strict";
const axes=Object.freeze(["z","rotationX","rotationY"]);
const names=Object.freeze({front:"手前へ配置",back:"奥へ配置",tilt:"斜めに配置",flip:"Y軸半回転",turn:"Y軸1回転",approach:"奥から接近",sway:"X軸ゆらぎ"});
const track=values=>({values,easing:"linear"});
function preset(name){
 switch(name){
 case "front":return {props:{z:500}};
 case "back":return {props:{z:-600}};
 case "tilt":return {props:{rotationX:15,rotationY:-30}};
 case "flip":return {animation:{rotationY:track([0,180])}};
 case "turn":return {animation:{rotationY:track([0,360])}};
 case "approach":return {animation:{z:track([-1200,0])}};
 case "sway":return {animation:{rotationX:track([0,-15,15,0])}};
 default:throw Error("未対応の3Dプリセット");
 }
}
function reset(){return {props:Object.fromEntries(axes.map(k=>[k,0])),animation:Object.fromEntries(axes.map(k=>[k,null]))};}
function depthRows(items,useDepth,getZ,clamp=true){
 return items.map(c=>{const raw=useDepth?getZ(c):0;if(!Number.isFinite(raw))throw Error("奥行き値が不正です。");return {id:c.id,layer:c.layer,z:clamp?Math.max(-4000,Math.min(1000,raw)):raw};}).sort((a,b)=>a.z-b.z||a.layer-b.layer||a.id-b.id);
}
return Object.freeze({axes,names,preset,reset,depthRows});
})();
if(typeof module!=="undefined"&&module.exports)module.exports=TokieSpatial;
