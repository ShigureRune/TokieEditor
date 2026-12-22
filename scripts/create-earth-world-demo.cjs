// Generate the editable example without external assets.
const fs=require("node:fs"),path=require("node:path");
const lights=require("../engine/tokie-lights.js"),camera=require("../engine/tokie-camera.js");
const procedural=require("../engine/tokie-procedural.js");
const base={start:0,length:8,offset:0,fadeIn:0,fadeOut:0,asset:null,text:"",animation:{},effects:{}};
const first={...camera.defaultItem(),projection:"perspective",x:0,y:8000,z:20000,rotationX:-8,far:80000};
const last={...first,x:20000,y:9000,z:-10000,rotationY:12};
const doc={schema:"tokie-project/1",name:"地球環境デモ",fps:24,width:1920,height:1080,layerCount:4,position:0,
 initialProjection:"orthographic",assets:[],items:[
 {...base,id:1,kind:"particle",name:"地球環境",layer:0,props:{x:0,y:0,z:0},
  particle:procedural.normalize({mode:"world",seed:42,worldRadius:600,worldScale:1800,worldRelief:140,worldResolution:24,worldTrees:55})},
 {...base,id:2,kind:"camera",name:"飛行カメラ",layer:1,props:{},cameraItem:{...first,
  keys:[{time:0,frame:first,ease:"smooth"},{time:7,frame:last,ease:"smooth"}]}},
 {...base,id:3,kind:"light",name:"太陽と大気",layer:2,props:{},light:lights.createSky("environment",{
  envSunEnabled:true,envSunRotationX:55,envSunRotationY:150,envSunColor:"#fff1d9",
  envFogEnabled:true,envFogIntensity:8,envFogFogDistance:100000,
  skyCloudEnabled:true,skyCloudDistribution:"natural",skyCloudCount:10,skyCloudSeed:42,
  skyCloudX:0,skyCloudBase:20000,skyCloudZ:-200000,skyCloudSpreadX:330000,skyCloudSpreadZ:280000,
  skyCloudWidth:32000,skyCloudDepth:26000,skyCloudThickness:16000,skyCloudAltitudeVariation:6000,
  skyCloudDensity:65,skyCloudHeight:65,skyCloudDetail:60})},
 {...base,id:4,kind:"light",name:"環境光",layer:3,props:{},light:lights.create("ambient",{intensity:35,color:"#c9e3ff"})}
 ]};
const target=path.join(__dirname,"..","examples","earth-world.tkie");
fs.mkdirSync(path.dirname(target),{recursive:true});fs.writeFileSync(target,JSON.stringify(doc,null,2)+"\n","utf8");
