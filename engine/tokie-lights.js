/* Light item property model. Rendering and editor integration are separate. */
const TokieLights=(()=>{
"use strict";
const types=Object.freeze({point:"ポイントライト",spot:"スポットライト",directional:"ディレクショナルライト",area:"エリアライト",ambient:"アンビエントライト",mirrorBall:"ミラーボールライト"});
const num=(label,value,min,max,step=1)=>Object.freeze({label,value,min,max,step,kind:"number"});
const choice=(label,value,values)=>Object.freeze({label,value,values:Object.freeze(values),kind:"select"});
const common=Object.freeze({enabled:Object.freeze({label:"有効",value:true,kind:"boolean"}),color:Object.freeze({label:"色",value:"#ffffff",kind:"color"}),intensity:num("明るさ",100,0,1000)});
const pos={x:num("X",0,-3840,3840),y:num("Y",0,-2160,2160),z:num("Z",500,-4000,4000)};
const rot={rotationX:num("X回転",0,-360,360),rotationY:num("Y回転",0,-360,360),rotationZ:num("Z回転",0,-360,360)};
const range={range:num("照射範囲",600,1,10000),falloff:num("減衰",2,0,8,.1)};
const fields=Object.freeze({
 point:Object.freeze({...pos,...range}),
 spot:Object.freeze({...pos,...rot,...range,angle:num("照射角度",45,1,179),softness:num("境界のぼかし",20,0,100)}),
 directional:Object.freeze({...rot}),
 area:Object.freeze({...pos,...rot,...range,width:num("幅",320,1,10000),height:num("高さ",180,1,10000)}),
 ambient:Object.freeze({}),
 mirrorBall:Object.freeze({...pos,...rot,...range,dotCount:num("光点数",64,1,512),dotSize:num("光点サイズ",12,1,200),spinSpeed:num("回転速度（度/秒）",30,-360,360),colorMode:choice("色モード","single",["single","multi","rainbow"]),colorSpeed:num("色変化速度",1,0,20,.1)})
});
function schema(type){
 if(!Object.hasOwn(types,type))throw Error("光源タイプが不正です。");
 return {...common,...fields[type]};
}
function defaults(type){return Object.fromEntries(Object.entries(schema(type)).map(([k,v])=>[k,v.value]));}
function normalize(type,props={}){
 if(!props||typeof props!=="object"||Array.isArray(props))throw Error("光源プロパティが不正です。");
 const rules=schema(type),out=defaults(type);
 for(const [key,value] of Object.entries(props)){
  if(!Object.hasOwn(rules,key))throw Error("未対応の光源プロパティ: "+key);
  const r=rules[key];
  if(r.kind==="number"&&(typeof value!=="number"||!Number.isFinite(value)||value<r.min||value>r.max||(key==="dotCount"&&!Number.isInteger(value))))throw Error(key+" の値が範囲外です。");
  if(r.kind==="boolean"&&typeof value!=="boolean")throw Error(key+" は真偽値です。");
  if(r.kind==="color"&&(typeof value!=="string"||!/^#[0-9a-f]{6}$/i.test(value)))throw Error("色は #RRGGBB 形式です。");
  if(r.kind==="select"&&!r.values.includes(value))throw Error(key+" の選択肢が不正です。");
  out[key]=r.kind==="color"?value.toLowerCase():value;
 }
 return out;
}
function create(type,props={}){return {lightType:type,props:normalize(type,props)};}
function switchType(item,type){
 const old=normalize(item.lightType,item.props),next=schema(type);
 return create(type,Object.fromEntries(Object.entries(old).filter(([k])=>Object.hasOwn(next,k))));
}
return Object.freeze({types,schema,defaults,normalize,create,switchType});
})();
if(typeof module!=="undefined"&&module.exports)module.exports=TokieLights;
