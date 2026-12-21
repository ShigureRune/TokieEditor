/* Static per-source visual filters, saved in the existing workspaceEffects object. */
const TokieVisualFilters=(()=>{
"use strict";
const fields={
 blur:[["value","ぼかし px",0,50,1,5]],
 color:[["brightness","明るさ %",0,200,1,100],["contrast","コントラスト %",0,200,1,100],["saturation","彩度 %",0,300,1,100],["hue","色相 °",-180,180,1,0],["grayscale","グレースケール %",0,100,1,0]],
 shadow:[["x","X距離 px",-100,100,1,8],["y","Y距離 px",-100,100,1,8],["radius","柔らかさ px",0,50,1,8],["color","色",null,null,null,"#000000"]],
 glow:[["radius","発光半径 px",0,50,1,12],["color","色",null,null,null,"#a6e9ff"]],
 outline:[["width","縁取り幅 px",0,20,1,2],["color","色",null,null,null,"#000000"]]
};
const names={blur:"ぼかし",color:"色調補正",shadow:"影",glow:"発光",outline:"簡易縁取り",meshShatter:"立体破砕"};
const shatterDefaults=Object.freeze({count:64,duration:2,spread:470,gravity:300,spin:240,hold:15,seed:1,floorBounce:-1,floorDistance:300,fragmentBounce:-1,fragmentFriction:.2,fragmentRadiusScale:.85,fragmentFire:0,fireStrength:1,fireSize:3,glyphMode:0,obstacleEnabled:0,obstacleX:0,obstacleY:0,obstacleZ:0,obstacleHX:50,obstacleHY:50,obstacleHZ:50}),shatterLimits={count:[8,125],duration:[.1,30],spread:[0,4000],gravity:[-2000,2000],spin:[0,1440],hold:[0,90],seed:[0,4294967295],floorBounce:[-1,1],floorDistance:[0,100000],fragmentBounce:[-1,1],fragmentFriction:[0,1],fragmentRadiusScale:[.1,1],fragmentFire:[0,1],fireStrength:[0,2],fireSize:[.25,8],glyphMode:[0,1],obstacleEnabled:[0,1],obstacleX:[-1000000,1000000],obstacleY:[-1000000,1000000],obstacleZ:[-1000000,1000000],obstacleHX:[.01,100000],obstacleHY:[.01,100000],obstacleHZ:[.01,100000]};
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
   for(const [k,v] of Object.entries(stage.value)){const [lo,hi]=shatterLimits[k];if(typeof v!=="number"||!Number.isFinite(v)||v<lo||v>hi||["count","seed","glyphMode","obstacleEnabled","fragmentFire"].includes(k)&&!Number.isInteger(v))throw Error("立体破砕の設定が不正です: "+k);}
   shatterSeen=true;
  }else validate(stage.type,stage.value);
 }
}
function css(effects,width){
 if(!Number.isFinite(width)||width<=0)return "none";
 const f=[],e=effects||{},px=v=>Number((v*100/width).toFixed(8))+"cqw";
 for(const key of Object.keys(fields))if(e[key]!==undefined&&e[key]!==null)validate(key,e[key]);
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
// Canvas uses output pixels rather than CSS container query units.
function canvas(effects,scale){if(!Number.isFinite(scale)||scale<=0)throw Error("invalid filter scale");return css(effects,100).replace(/(-?\d+(?:\.\d+)?)cqw/g,(_,n)=>Number((Number(n)*scale).toFixed(8))+"px");}
for(const rows of Object.values(fields)){for(const row of rows)Object.freeze(row);Object.freeze(rows);}
return Object.freeze({fields:Object.freeze(fields),names:Object.freeze(names),defaults,validate,validateChain,css,canvas});
})();
if(typeof module!=="undefined"&&module.exports)module.exports=TokieVisualFilters;
