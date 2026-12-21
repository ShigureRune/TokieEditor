// Render all comparisons with the production Three material hook.
import * as T from "../../engine/vendor/three-r170/build/three.module.min.js";
const W=372,H=276;
const renderer=new T.WebGLRenderer({antialias:true,preserveDrawingBuffer:true});
renderer.setSize(W,H);
const camera=new T.OrthographicCamera(-W/2,W/2,H/2,-H/2,1,1800);
camera.position.z=360;
const gl=renderer.getContext(),ext=gl.getExtension("WEBGL_debug_renderer_info");
const gpu=ext?gl.getParameter(ext.UNMASKED_RENDERER_WEBGL):"unknown";
const timing=[],pixels=new Uint8Array(W*H*4);
const probe=()=>gl.readPixels(0,0,W,H,gl.RGBA,gl.UNSIGNED_BYTE,pixels);
const Tints=["#c5e2ff","#ffc979"];

function make(index){
 const scene=new T.Scene(),lights=[],triangles=[];
 const fog={id:1,layer:0,fogWorld:1,item:TokieLights.create("fog",{fogMode:"volume",fogProfile:"height",
  fogSceneShadows:true,fogSceneLights:true,intensity:450,fogDistance:970,fogHeightScale:900,
  fogVariation:10,fogLightGain:index<2?800:500,color:"#222c37",fogAnisotropy:.12})};
 const noFog=index>=5;
 function light(type,opts){
  const props={x:0,y:0,z:0,color:Tints[0],intensity:400,volumeStrength:400,
   volumeMode:noFog?"air":"medium",volumeDensity:440,volumePreview:"fine",
   range:435,autoRange:false,rotationX:0,volumeProfile:"native",...opts};
  for(const key of Object.keys(props))if(!(key in TokieLights.schema(type)))delete props[key];
  const row={id:2+lights.length,layer:1,fogWorld:1,item:TokieLights.create(type,props)};
  lights.push(row);return row;
 }
 function mesh(geometry,color,x,y,z,lit=true){
  const m=new T.Mesh(geometry,new T.MeshBasicMaterial({color,fog:lit}));
  m.position.set(x,y,z);scene.add(m);return m;
 }
 const box=(w,h,x,y,z,color=0x05090e,lit=true)=>mesh(new T.BoxGeometry(w,h,2),color,x,y,z,lit);
 const bulb=(x,y,color)=>mesh(new T.SphereGeometry(4,16,8),color,x,y,2,false);
 function slat(x0,x1,y){
  const z=700;
  triangles.push([x0,y,-z,x1,y,-z,x0,y,z],[x0,y,z,x1,y,-z,x1,y,z]);
  box(x1-x0,4,(x1+x0)*.5,y,180);
 }
 function lamp(){
  mesh(new T.CylinderGeometry(2,3,228,16),0x04080c,0,-42,-10);
  mesh(new T.CylinderGeometry(4,20,11,24),0x090d13,0,95,0);
  box(37,2,0,90,0);box(24,5,0,86,0,0xf9fbff,false);
  bulb(0,84,0xffffff);
  // Fixture glow is separate from the scattering below the lamp.
  const texture=document.createElement("canvas");texture.width=texture.height=96;
  const ctx=texture.getContext("2d"),g=ctx.createRadialGradient(48,48,0,48,48,48);
  for(const [r,a] of [[0,1],[.25,.55],[.6,.1],[1,0]])g.addColorStop(r,"rgba(222,240,255,"+a+")");
  ctx.fillStyle=g;ctx.fillRect(0,0,96,96);
  const glow=new T.Sprite(new T.SpriteMaterial({map:new T.CanvasTexture(texture),fog:false,depthWrite:false,blending:T.AdditiveBlending}));
  glow.position.set(0,83,14);glow.scale.set(86,76,1);scene.add(glow);
 }
 if(index<2){
  lamp();
  light("spot",{y:-84,color:"#eef5ff",angle:91,range:358,falloff:1.65,softness:2,
   volumeSpread:index?100:0,volumeEdge:0});
 }else if(index===2){
  light("point",{range:275,color:"#ffb962"});bulb(0,0,0xfff6d8);
 }else if(index===3||index===4){
  // Horizontal shutters span the camera depth. The dark gaps are physical shadows.
  const window=index===3;
  light("directional",{rotationZ:-29,rotationX:-12,intensity:48,volumeStrength:100,
    volumeSpread:window?65:100,color:window?"#ffda9b":"#ace1cf"});
  if(window){
   for(const x of [[-850,-135],[-91,-84],[-40,-33],[11,850]])slat(...x,108);
  }else{
   for(const x of [[-850,-167],[-143,-92],[-83,-63],[-49,-38],[-15,8],[41,850]])slat(...x,110);
   for(const [x,h] of [[-154,198],[-110,124],[126,89],[173,152]]){
    for(let j=0;j<4;j++){
     const r=h*(.24-.032*j),y=-138+h*(.15+j*.2);
     mesh(new T.ConeGeometry(r,h*.48,16),0x030b0a,x,y,148);
     triangles.push([x-r,y-h*.24,148,x+r,y-h*.24,148,x,y+h*.24,148]);
    }
   }
  }
 }else if(index===5){
  light("area",{width:82,height:58,x:-90,range:180,color:Tints[1]});
  light("fluorescent",{x:90,tubeLength:98,rotationZ:0,range:180});
 }else if(index===6){
  light("spot",{x:-85,y:-84,rotationZ:-31,angle:62,range:620,volumeSpread:75,falloff:1,color:"#9cf7e1"});
  bulb(-85,84,0xe0fffc);
 }else if(index===7){
  const source=light("point",{x:0,z:30,range:550,color:"#86dfff"});
  const entry=TokiePortal.frame([0,0,0],[0,0,0],52,122);
  const exit=TokiePortal.frame([-58,0,0],[0,180,0],52,122);
  const routed=TokiePortalLight.routes([{id:20,from:2,to:1,entry,exit}],
   [{world:2,id:source.id,type:"point",props:source.item.props,range:550}],new Map()).get(1)[0];
  source.mask=routed.mask;source.item.props=routed.props;
  const ring=mesh(new T.TorusGeometry(61,1,8,80),0x4493aa,-58,0,0,false);
  ring.scale.x=26/61;
  light("point",{x:86,y:28,range:224,color:"#ff8264"});
  bulb(86,-28,0xffdecb);
 }else{
  light("mirrorBall",{dotSize:19,dotCount:28,range:230,colorMode:"rainbow",emitterSize:160,falloff:.9});
  mesh(new T.IcosahedronGeometry(14,1),0x486985,0,0,0);
 }
 box(W,H,0,0,-360,0x081019);
 const config=TokieLightRender.depthFog(noFog?[]:[fog],lights,triangles);
 scene.fog=new T.FogExp2(config.color,config.density);
 for(const m of scene.children)TokieHeightFog.bind(T,m.material,config);
 return scene;
}
const names=["街灯　距離ぼかし 0%","街灯　距離ぼかし 100%","ポイントライト","窓枠と平行光","屋根と木の隙間","エリアライトと線光源","専用媒体のみ・霧なし","ポータル W2 → W1 と現地の光","ミラーボール"];
for(const [i,name] of names.entries()){
 const scene=make(i);
 const draw=()=>{renderer.render(scene,camera);probe();};
 draw();
 const origin=pixels.slice();
 const times=[];
 for(let n=0;n<5;n++){
  const start=performance.now();draw();times.push(performance.now()-start);
 }
 if(origin.some((v,j)=>v!==pixels[j]))throw Error("unstable frame: "+i);
 const at=(x,y)=>pixels[4*((H/2+y)*W+W/2+x)];
 timing.push({name,medianMs:times.sort((a,b)=>a-b)[2],samples:[at(7,60),at(7,10),at(7,-55),at(7,-118)]});
 const card=document.createElement("figure"),canvas=document.createElement("canvas");
 canvas.width=W;canvas.height=H;canvas.getContext("2d").drawImage(renderer.domElement,0,0);
 const label=document.createElement("figcaption");label.innerHTML="<b>0"+(i+1)+"</b>"+name;
 card.append(canvas,label);document.querySelector("main").append(card);
 for(const m of scene.children){m.geometry.dispose();m.material.dispose();}
}
window.result={gpu,timing};
