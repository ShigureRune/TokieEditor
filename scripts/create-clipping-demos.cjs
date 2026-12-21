const fs=require("node:fs"),path=require("node:path"),P=require("../engine/tokie-procedural.js");
const dest=path.resolve(process.argv[2]||"clipping-demos");fs.mkdirSync(dest,{recursive:true});
const marble=`
vec3 material(vec3 p,float t) {
 float warp=sin(p.y*5.0+sin(p.z*7.0))*0.7+sin(p.z*4.0+p.x*3.0)*0.5;
 float v=sin(p.x*17.0+p.y*7.0+p.z*9.0+warp*4.0);
 float vein=smoothstep(0.91,0.999,v);
 return mix(vec3(0.91,0.89,0.82),vec3(0.12,0.21,0.27),vein);
}`;
const cube=`float sdf(vec3 p) {
 vec3 d=abs(p)-vec3(0.67);
 return length(max(d,0.0))+min(max(d.x,max(d.y,d.z)),0.0);
}`;
const sphere="float sdf(vec3 p){return length(p)-0.75;}";
for(const [name,shape,axis,speed] of [
 ["01-marble-cube-cut",cube,"x",0],
 ["02-marble-sphere-cut",sphere,"z",0],
 ["03-marble-moving-cut",cube,"y",1.2]
]){
 const particle=P.normalize({mode:"3d",width:1280,height:720,yaw:35,pitch:20,clipEnabled:true,clipAxis:axis,clipOffset:0,clipSpeed:speed,source:marble+shape});
 const doc={schema:"tokie-project/1",name,fps:30,width:1280,height:720,layerCount:4,position:0,initialProjection:"orthographic",assets:[],items:[{
  id:1,kind:"particle",name,text:name,asset:null,start:0,length:5,offset:0,fadeIn:0,fadeOut:0,layer:0,props:{},animation:{},effects:{},particle
 }]};
 fs.writeFileSync(path.join(dest,name+".tkie"),JSON.stringify(doc,null,2));
}
console.log(dest);
