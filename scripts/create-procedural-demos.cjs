// Generate editable native projects for the procedural item.
const fs=require("node:fs"),path=require("node:path");
const P=require("../engine/tokie-procedural.js");
const noise=`
float hash3(vec3 p) { return fract(sin(dot(p,vec3(127.1,311.7,74.7)))*43758.5453); }
float noise3(vec3 p) {
 vec3 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
 float a=mix(hash3(i),hash3(i+vec3(1,0,0)),f.x);
 float b=mix(hash3(i+vec3(0,1,0)),hash3(i+vec3(1,1,0)),f.x);
 float c=mix(hash3(i+vec3(0,0,1)),hash3(i+vec3(1,0,1)),f.x);
 float d=mix(hash3(i+vec3(0,1,1)),hash3(i+vec3(1,1,1)),f.x);
 return mix(mix(a,b,f.y),mix(c,d,f.y),f.z);
}
float fbm(vec3 p) {
 return 0.48*noise3(p)+0.25*noise3(p*2.03+4.1)+0.14*noise3(p*4.09+8.2)
      + 0.08*noise3(p*8.19+12.3)+0.05*noise3(p*16.4+16.4);
}`;
const sphere="float sdf(vec3 p) { return length(p)-0.78; }";
const scenes=[
 {name:"01-lava",mode:"2d",speed:0.6,source:noise+`
vec3 material(vec3 p,float t) {
 vec3 q=vec3(p.xy*3.0,t*0.22);
 float n=fbm(q+vec3(0,0,fbm(q*1.8)*1.4));
 float hot=1.0-smoothstep(0.035,0.15,abs(n-0.51));
 return mix(vec3(0.055,0.018,0.012),mix(vec3(0.8,0.06,0.0),vec3(1.0,0.85,0.22),hot*hot),hot);
}`},
 {name:"02-marble",mode:"3d",speed:0.3,source:noise+`
vec3 material(vec3 p,float t) {
 float warp=fbm(p*3.0+vec3(0,0,t*0.15));
 float v=sin(18.0*p.x+7.0*p.y+12.0*warp);
 float vein=smoothstep(0.94,0.999,v);
 float haze=smoothstep(0.55,0.98,v)*0.22;
 vec3 stone=mix(vec3(0.80,0.79,0.74),vec3(0.98,0.96,0.90),warp);
 return mix(stone,vec3(0.10,0.17,0.22),min(1.0,vein+haze));
}`+sphere},
 {name:"03-clouds",mode:"2d",speed:1,source:noise+`
vec3 material(vec3 p,float t) {
 float n=fbm(vec3(p.xy*2.4+vec2(t*0.13,0),0.4));
 float cloud=smoothstep(0.32,0.71,n);
 return mix(vec3(0.12,0.36,0.65),vec3(0.93,0.95,1.0),cloud);
}`},
 {name:"04-earth",mode:"3d",speed:0.65,source:noise+`
vec3 material(vec3 p,float t) {
 float a=t*0.3;
 vec3 q=vec3(cos(a)*p.x+sin(a)*p.z,p.y,-sin(a)*p.x+cos(a)*p.z);
 float land=fbm(q*4.2+vec3(2,1,4));
 float coast=smoothstep(0.48,0.53,land);
 vec3 c=mix(vec3(0.025,0.16,0.42),mix(vec3(0.12,0.36,0.10),vec3(0.58,0.44,0.22),land),coast);
 c=mix(c,vec3(0.92,0.96,1.0),smoothstep(0.64,0.79,abs(q.y)));
 float cloud=smoothstep(0.65,0.79,fbm(q*7.0+vec3(t*0.03,0,0)));
 return mix(c,vec3(0.95),cloud*0.65);
}`+sphere},
 {name:"05-emission",mode:"2d",speed:1,source:noise+`
vec3 material(vec3 p,float t) {
 float n=fbm(vec3(p.xy*4.0,t*0.3));
 float edge=1.0-smoothstep(0.02,0.10,abs(n-0.52));
 float halo=1.0-smoothstep(0.03,0.22,abs(n-0.52));
 return vec3(0.015,0.02,0.04)+uColor*(edge*0.85+halo*0.15);
}`}
];
const dest=path.resolve(process.argv[2]||"procedural-demos");
fs.mkdirSync(dest,{recursive:true});
for(const scene of scenes){
 const {name,...settings}=scene;
 const procedural=P.normalize({...settings,width:1280,height:720,color:name==="05-emission"?"#37cfff":"#d4dce8"});
 const doc={schema:"tokie-project/1",name,fps:30,width:1280,height:720,layerCount:4,position:0,initialProjection:"orthographic",assets:[],items:[{
  id:1,kind:"particle",name,text:name,asset:null,start:0,length:5,offset:0,fadeIn:0,fadeOut:0,layer:0,
  props:{},animation:{},effects:{},particle:procedural
 }]};
 fs.writeFileSync(path.join(dest,name+".tkie"),JSON.stringify(doc,null,2));
}
console.log(dest);
