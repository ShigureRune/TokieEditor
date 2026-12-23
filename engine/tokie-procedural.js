/* Bounded, deterministic GLSL procedural surfaces. No project code is evaluated. */
const TokieProcedural=(()=>{
 "use strict";
 const terrain=typeof module==="object"&&module.exports?require("./tokie-terrain.js"):globalThis.TokieTerrain;
 const type="procedural", defaults=Object.freeze({type,mode:"auto",terrainSea:50,terrainMount:60,terrainDetail:50,terrainPlants:0,worldRadius:150,worldScale:500,worldRelief:80,worldTrees:35,worldTreeDetail:true,worldTreeDetailDistance:25,worldResolution:16,worldHazeColor:"#91b9df",worldShadows:true,worldReflections:true,worldTectonics:false,worldPlateSize:700,worldContinents:30,worldPlateWarp:55,worldPlateRotation:30,worldPlateWidth:55,worldPlateUplift:100,worldWave:45,worldWind:40,worldDepth:100,worldClarity:35,worldFoam:25,worldChaos:75,worldRipple:75,worldRoughness:35,clipEnabled:false,clipAxis:"x",clipOffset:0,clipSpeed:0,width:1920,height:1080,seed:1,speed:1,scale:1,yaw:30,pitch:15,color:"#d4dce8",source:`vec3 material(vec3 p, float t) {\n  float vein = sin(8.0*p.x + 3.0*sin(4.0*p.y + t));\n  return mix(vec3(0.18,0.23,0.32), uColor, smoothstep(-0.8,0.4,vein));\n}\nfloat sdf(vec3 p) { return length(p)-0.7; }`});
 const ranges=Object.freeze({terrainSea:[0,100],terrainMount:[0,100],terrainDetail:[0,100],terrainPlants:[0,100,true],worldRadius:[50,1500],worldScale:[50,10000000],worldRelief:[0,500],worldTrees:[0,100],worldTreeDetailDistance:[0,1500],worldResolution:[8,32,true],worldPlateSize:[100,10000000],worldContinents:[5,95],worldPlateWarp:[0,100],worldPlateRotation:[0,100],worldPlateWidth:[0,100],worldPlateUplift:[0,200],worldWave:[0,100],worldWind:[0,100],worldDepth:[0,100],worldClarity:[0,100],worldFoam:[0,100],worldChaos:[0,100],worldRipple:[0,100],worldRoughness:[0,100],width:[16,4096,true],height:[16,4096,true],seed:[0,4294967295,true],speed:[-10,10],scale:[0.01,100],yaw:[-360,360],pitch:[-90,90],clipOffset:[-1,1],clipSpeed:[-10,10]});
 function normalize(input={}){
  if(!input||typeof input!=="object"||Array.isArray(input))throw Error("プロシージャル設定が不正です。");
  for(const k of Object.keys(input))if(!Object.hasOwn(defaults,k))throw Error("未対応の設定: "+k);
  const p={...defaults,...input};
  if(p.type!==type||!["auto","2d","3d","terrain","world"].includes(p.mode))throw Error("生成モードが不正です。");
  if(typeof p.worldShadows!=="boolean"||typeof p.worldReflections!=="boolean"||typeof p.worldTectonics!=="boolean"||typeof p.worldTreeDetail!=="boolean")throw Error("地球環境の影・反射設定が不正です。");
  if(typeof p.clipEnabled!=="boolean"||!["x","-x","y","-y","z","-z"].includes(p.clipAxis))throw Error("切断面設定が不正です。");
  for(const [k,[a,b,integer]] of Object.entries(ranges))if(!Number.isFinite(p[k])||p[k]<a||p[k]>b||integer&&!Number.isInteger(p[k]))throw Error(k+" は "+a+"〜"+b+" で指定してください。");
  if(p.width*p.height>8388608)throw Error("生成範囲は合計838万画素までです。");
  if(!/^#[0-9a-f]{6}$/i.test(p.worldHazeColor)||!/^#[0-9a-f]{6}$/i.test(p.color)||typeof p.source!=="string"||p.source.length>16000||!p.source.trim())throw Error("色またはGLSLコードが不正です。");
  // Bound user code to straight-line functions. The renderer supplies its own fixed loop.
  const code=p.source.replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g," ");
  if(/#|\b(for|while|do|discard|sampler\w*|uniform|attribute|varying|gl_\w+)\b/.test(code))throw Error("ループ、外部入力、プリプロセッサ等は使用できません。");
  if(p.mode==="3d"&&!/\bfloat\s+sdf\s*\(/.test(code))throw Error("3D モードには sdf 関数が必要です。");
  return p;
 }
 let gl,canvas,lastSource,lastProgram,buffer;
 function init(){
  if(gl)return;
  if(typeof document==="undefined")throw Error("WebGLを利用できません。");
  canvas=document.createElement("canvas");gl=canvas.getContext("webgl",{alpha:true,preserveDrawingBuffer:true,antialias:false});
  if(!gl)throw Error("プロシージャル描画にはWebGLが必要です。");
  buffer=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,buffer);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,1,-1,-1,1,-1,1,1,-1,1,1]),gl.STATIC_DRAW);
 }
 function program(source){
  if(source===lastSource&&lastProgram)return lastProgram;
  const compile=(kind,src)=>{const s=gl.createShader(kind);gl.shaderSource(s,src);gl.compileShader(s);if(!gl.getShaderParameter(s,gl.COMPILE_STATUS)){const msg=gl.getShaderInfoLog(s);gl.deleteShader(s);throw Error(msg||"GLSLコンパイル失敗");}return s;};
  const hasSdf=/\bfloat\s+sdf\s*\(/.test(source.replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g," "));
  const v=compile(gl.VERTEX_SHADER,"attribute vec2 a; varying vec2 uv; void main(){uv=a;gl_Position=vec4(a,0.,1.);}"),f=compile(gl.FRAGMENT_SHADER,`precision highp float;
   varying vec2 uv; uniform float uTime,uSeed,uScale,uMode,uYaw,uPitch,uAspect,uClipEnabled,uClipOffset; uniform vec3 uColor,uClipNormal;
   ${source}
   ${hasSdf?"":"float sdf(vec3 p){return length(p)-0.7;}"}
   float field(vec3 p){float s=sdf(p);return uClipEnabled>0.5?max(s,dot(p,uClipNormal)-uClipOffset):s;}
   vec3 rot(vec3 p){float a=uYaw,b=uPitch; p=vec3(cos(a)*p.x+sin(a)*p.z,p.y,-sin(a)*p.x+cos(a)*p.z);return vec3(p.x,cos(b)*p.y-sin(b)*p.z,sin(b)*p.y+cos(b)*p.z);}
   void main(){vec2 q=uv;q.x*=uAspect;
    if(uMode<0.5){gl_FragColor=vec4(clamp(material(vec3(q*uScale,0.),uTime),0.,1.),1.);return;}
    vec3 ro=rot(vec3(q,2.5)),rd=rot(vec3(0.,0.,-1.));float d=0.;bool hit=false;vec3 p=ro;
    for(int i=0;i<64;i++){p=ro+rd*d;float s=field(p);if(abs(s)<0.003){hit=true;break;}d+=max(abs(s)*0.75,0.003);if(d>6.)break;}
    if(!hit||any(greaterThan(abs(p),vec3(1.)))){gl_FragColor=vec4(0.);return;}
    vec2 e=vec2(0.002,0.);vec3 n=normalize(vec3(field(p+e.xyy)-field(p-e.xyy),field(p+e.yxy)-field(p-e.yxy),field(p+e.yyx)-field(p-e.yyx)));
    float light=0.28+0.72*max(dot(n,normalize(rot(vec3(-0.4,0.7,1.)))),0.);gl_FragColor=vec4(clamp(material(p*uScale,uTime)*light,0.,1.),1.);
   }`);
  const p=gl.createProgram();gl.attachShader(p,v);gl.attachShader(p,f);gl.linkProgram(p);gl.deleteShader(v);gl.deleteShader(f);
  if(!gl.getProgramParameter(p,gl.LINK_STATUS)){const msg=gl.getProgramInfoLog(p);gl.deleteProgram(p);throw Error(msg||"GLSLリンク失敗");}
  if(lastProgram)gl.deleteProgram(lastProgram);lastSource=source;return lastProgram=p;
 }
 function draw(ctx,input,time,w,h,projectW=w,projectH=h){
  const p=normalize(input);if(p.mode==="terrain"||p.mode==="world"){terrain.draw(ctx,p,time,w,h,projectW,projectH);return;}init();const prog=program(p.source);
  const dw=Math.max(1,Math.round(p.width*w/projectW)),dh=Math.max(1,Math.round(p.height*h/projectH));
  const factor=Math.min(1,w/dw,h/dh),rw=Math.max(1,Math.round(dw*factor)),rh=Math.max(1,Math.round(dh*factor));
  if(canvas.width!==rw||canvas.height!==rh){canvas.width=rw;canvas.height=rh;}
  gl.viewport(0,0,rw,rh);gl.useProgram(prog);gl.bindBuffer(gl.ARRAY_BUFFER,buffer);const a=gl.getAttribLocation(prog,"a");gl.enableVertexAttribArray(a);gl.vertexAttribPointer(a,2,gl.FLOAT,false,0,0);
  const u=(name,value)=>gl.uniform1f(gl.getUniformLocation(prog,name),value);
  const auto3d=p.mode==="auto"&&/\bfloat\s+sdf\s*\(/.test(p.source.replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g," "));
  u("uTime",time*p.speed);u("uSeed",p.seed%16777216);u("uScale",p.scale);u("uMode",p.mode==="3d"||auto3d?1:0);u("uYaw",p.yaw*Math.PI/180);u("uPitch",p.pitch*Math.PI/180);u("uAspect",rw/rh);
  u("uClipEnabled",p.clipEnabled?1:0);u("uClipOffset",Math.max(-1,Math.min(1,p.clipOffset+Math.sin(time*p.clipSpeed)*0.75)));
  const axis=p.clipAxis.replace("-",""),sign=p.clipAxis.startsWith("-")?-1:1;
  gl.uniform3f(gl.getUniformLocation(prog,"uClipNormal"),axis==="x"?sign:0,axis==="y"?sign:0,axis==="z"?sign:0);
  gl.uniform3f(gl.getUniformLocation(prog,"uColor"),...([1,3,5].map(i=>parseInt(p.color.slice(i,i+2),16)/255)));
  gl.drawArrays(gl.TRIANGLES,0,6);ctx.clearRect(0,0,w,h);ctx.drawImage(canvas,(w-rw)/2,(h-rh)/2);
 }
 return Object.freeze({type,defaults,ranges,normalize,draw});
})();
if(typeof module!=="undefined"&&module.exports)module.exports=TokieProcedural;
