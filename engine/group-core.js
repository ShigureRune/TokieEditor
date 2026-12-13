/* Non-destructive nested timeline group metadata and geometry. */
const GroupCore=(()=>{
"use strict";
const defaults={name:"グループ",color:"#9275bd",locked:false,collapsed:false,x:0,y:0,scale:100,rotation:0,opacity:100,volume:100};
const copy=x=>JSON.parse(JSON.stringify(x));
const path=c=>c.groupPath||[];
function normalize(g){
 if(!g||typeof g!=="object"||Array.isArray(g)||typeof g.id!=="string"||!/^g_[A-Za-z0-9_-]{1,80}$/.test(g.id)||Object.keys(g).some(k=>!["id",...Object.keys(defaults)].includes(k)))throw Error("グループ形式が不正");
 const n={...defaults,...g};
 if(typeof n.name!=="string"||!n.name.trim()||n.name.length>100||typeof n.color!=="string"||!/^#[0-9a-f]{6}$/i.test(n.color)||typeof n.locked!=="boolean"||typeof n.collapsed!=="boolean")throw Error("グループ設定が不正");
 for(const [k,a,b] of [["x",-9007199254740991,9007199254740991],["y",-9007199254740991,9007199254740991],["scale",1,9007199254740991],["rotation",-9007199254740991,9007199254740991],["opacity",0,100],["volume",0,100]])if(!Number.isFinite(n[k])||n[k]<a||n[k]>b)throw Error("グループ設定範囲外: "+k);
 return n;
}
function validatePath(v){
 if(!Array.isArray(v)||v.length>8)throw Error("グループ階層は8段まで");
 const seen=new Set();return v.map(g=>{const n=normalize(g);if(seen.has(n.id))throw Error("循環グループ");seen.add(n.id);return n;});
}
function validate(items){
 const groups=new Map();
 for(const c of items){const a=validatePath(path(c));for(let i=0;i<a.length;i++){const g=a[i],key=JSON.stringify([a.slice(0,i).map(x=>x.id),g]);if(groups.has(g.id)&&groups.get(g.id)!==key)throw Error("グループ設定または親が一致しません");groups.set(g.id,key);}}
 return true;
}
const members=(items,id)=>items.filter(c=>path(c).some(g=>g.id===id));
const locked=c=>path(c).some(g=>g.locked);
function bounds(items){if(!items.length)throw Error("対象なし");return {start:Math.min(...items.map(c=>c.start)),end:Math.max(...items.map(c=>c.start+c.length)),low:Math.min(...items.map(c=>c.layer)),high:Math.max(...items.map(c=>c.layer))};}
function move(items,dt,dl,maxTime,layerCount){
 const b=bounds(items),dx=Math.max(-b.start,Math.min(maxTime-b.end,dt)),dy=Math.max(-b.low,Math.min(layerCount-1-b.high,Math.round(dl)));
 return items.map(c=>({id:c.id,start:c.start+dx,layer:c.layer+dy}));
}
function wrap(items,g,depth=0){
 const n=normalize(g);
 if(items.length<2||items.some(c=>path(c).length>=8))throw Error("2アイテム以上・8階層以内");
 const prefix=path(items[0]).slice(0,depth).map(x=>x.id).join("/");
 if(items.some(c=>path(c).length<depth||path(c).slice(0,depth).map(x=>x.id).join("/")!==prefix))throw Error("同じ親グループ内で選択してください");
 return items.map(c=>({...c,groupPath:[...path(c).slice(0,depth),copy(n),...path(c).slice(depth)]}));
}
function transform(c,base){
 let v={...base};
 for(const g of [...path(c)].reverse()){
  const a=(g.rotation%360)*Math.PI/180,s=g.scale/100,x=v.x*s,y=v.y*s;
  v.x=x*Math.cos(a)-y*Math.sin(a)+g.x;v.y=x*Math.sin(a)+y*Math.cos(a)+g.y;
  v.scale*=s;v.rotation+=g.rotation;v.opacity*=g.opacity/100;
 }
 return v;
}
function volume(c){return path(c).reduce((n,g)=>n*g.volume/100,1);}
function remap(items,makeId){
 const map=new Map();return items.map(c=>({...c,groupPath:path(c).map(g=>{if(!map.has(g.id))map.set(g.id,makeId());return {...g,id:map.get(g.id)};})}));
}
return Object.freeze({defaults,path,normalize,validatePath,validate,members,locked,bounds,move,wrap,transform,volume,remap});
})();
if(typeof module!=="undefined"&&module.exports)module.exports=GroupCore;
