/* Shared GLSL material for flat and volumetric caption surfaces. */
(function(root,factory){
 const api=factory();if(typeof module==="object"&&module.exports)module.exports=api;else root.TokieProceduralSurface=api;
})(globalThis,()=>{
 "use strict";
 const noiseSource=`float stoneHash(vec3 p) {
  return fract(sin(dot(p,vec3(127.1,311.7,74.7)))*43758.5453);
}
float stoneNoise(vec3 p) {
  vec3 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
  float a=mix(stoneHash(i),stoneHash(i+vec3(1,0,0)),f.x);
  float b=mix(stoneHash(i+vec3(0,1,0)),stoneHash(i+vec3(1,1,0)),f.x);
  float c=mix(stoneHash(i+vec3(0,0,1)),stoneHash(i+vec3(1,0,1)),f.x);
  float d=mix(stoneHash(i+vec3(0,1,1)),stoneHash(i+vec3(1,1,1)),f.x);
  return mix(mix(a,b,f.y),mix(c,d,f.y),f.z);
}
float stoneFbm(vec3 p) {
  return 0.57*stoneNoise(p)+0.28*stoneNoise(p*2.03+4.1)+0.15*stoneNoise(p*4.09+8.2);
}
`;
 const defaultSource=noiseSource+`vec3 material(vec3 p, float t) {
  vec3 q=p+vec3(uSeed*0.13,0.0,t*0.08);
  float warp=stoneFbm(q*3.0);
  float v=sin(18.0*q.x+7.0*q.y+5.0*q.z+12.0*warp);
  float vein=smoothstep(0.88,0.999,v);
  vec3 stone=uColor*(0.75+0.25*warp);
  return mix(stone,uColor*0.12,vein*0.9);
}`;
 const sourcePresets=Object.freeze({
  marble:defaultSource,
  lava:noiseSource+`vec3 material(vec3 p, float t) {
  vec3 q=p*3.0+vec3(uSeed*0.13,t*0.22,0.0);
  float n=stoneFbm(q+vec3(0,0,stoneFbm(q*1.8)*1.4));
  float hot=1.0-smoothstep(0.035,0.15,abs(n-0.51));
  return mix(vec3(0.055,0.018,0.012),mix(vec3(0.8,0.06,0.0),vec3(1.0,0.85,0.22),hot*hot),hot);
}`,
  wood:noiseSource+`vec3 material(vec3 p, float t) {
  vec3 q=p+vec3(uSeed*0.13,0.0,t*0.08);
  float warp=stoneFbm(q*2.0);
  float rings=0.5+0.5*sin(length(q.xz+vec2(0.0,0.4))*35.0+warp*7.0);
  return uColor*mix(0.25,1.0,smoothstep(0.12,0.85,rings));
}`
 });
 function validateSource(source){
  if(typeof source!=="string"||!source.trim()||source.length>16000)throw Error("GLSLコードは1〜16000文字で指定してください。");
  const code=source.replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g," ");
  if(/#|\b(for|while|do|discard|sampler\w*|uniform|attribute|varying|gl_\w+)\b/.test(code))throw Error("ループ、外部入力、プリプロセッサは使用できません。");
  if(!/\bvec3\s+material\s*\(\s*vec3\s+\w+\s*,\s*float\s+\w+\s*\)/.test(code))throw Error("vec3 material(vec3 p, float t) が必要です。");
  return source;
 }
 function namespaced(source){
  const clean=source.replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g," ");
  const names=new Set([...clean.matchAll(/\b(?:void|float|int|bool|vec[234]|ivec[234]|mat[234])\s+(\w+)\s*\(/g)].map(m=>m[1]));
  // Remove comments before renaming so identifiers in them cannot affect GLSL.
  return clean.replace(/\b[A-Za-z_]\w*\b/g,name=>names.has(name)?"tokieProc_"+name:name);
 }
 // Compile user code before it reaches the scene renderer. Keep a bounded
 // cache of successful sources; project loading itself remains GPU independent.
 let validationGL=null;
 const validated=new Set();
 function validateGpu(source){
  validateSource(source);
  if(validated.has(source))return source;
  if(typeof document==="undefined")return source;
  if(!validationGL){
   validationGL=document.createElement("canvas").getContext("webgl2");
   if(!validationGL)throw Error("プロシージャル字幕には WebGL 2 が必要です。");
  }
  const gl=validationGL,shader=gl.createShader(gl.FRAGMENT_SHADER);
  if(!shader)throw Error("GLSL検証を開始できません。");
  try{
   gl.shaderSource(shader,`#version 300 es
    precision highp float;
    uniform float uTime,uSeed,uScale;
    uniform vec3 uColor;
    out vec4 outputColor;
    `+namespaced(source)+`
    void main(){outputColor=vec4(tokieProc_material(vec3(uScale),uTime),1.0);}
   `);
   gl.compileShader(shader);
   if(!gl.getShaderParameter(shader,gl.COMPILE_STATUS))throw Error("GLSLコンパイル失敗: "+(gl.getShaderInfoLog(shader)||"詳細不明"));
  }finally{gl.deleteShader(shader);}
  if(validated.size>=32)validated.delete(validated.values().next().value);
  validated.add(source);return source;
 }
 function attach(T,material,coordinateScale=[1,1,1]){
  const priorCompile=material.onBeforeCompile,priorKey=material.customProgramCacheKey.bind(material);
  const uniforms={uTime:{value:0},uSeed:{value:1},uScale:{value:1},uColor:{value:new T.Color()},tokieProcCoord:{value:new T.Vector3(...coordinateScale)},tokieProcStrength:{value:1}};
  let enabled=false,source="",time=0,rate=0;
  function update(p={}){
   const next=!!p.captionProcedural,code=next?validateGpu(p.captionProceduralSource??defaultSource):"";
   if(next!==enabled||code!==source){
    enabled=next;source=code;
    material.onBeforeCompile=function(shader,renderer){
     priorCompile.call(this,shader,renderer);
     if(!enabled)return;
     Object.assign(shader.uniforms,uniforms);
     shader.vertexShader="varying vec3 tokieProcPosition;\nuniform vec3 tokieProcCoord;\n"+shader.vertexShader.replace("#include <begin_vertex>","#include <begin_vertex>\ntokieProcPosition = position * tokieProcCoord;");
     shader.fragmentShader="varying vec3 tokieProcPosition;\nuniform float uTime,uSeed,uScale,tokieProcStrength;\nuniform vec3 uColor;\n"+namespaced(source)+"\n"+shader.fragmentShader.replace("#include <color_fragment>","#include <color_fragment>\ndiffuseColor.rgb = mix(diffuseColor.rgb, max(vec3(0.0), tokieProc_material(tokieProcPosition * uScale, uTime)), tokieProcStrength);");
    };
    material.customProgramCacheKey=()=>priorKey()+"|caption-proc|"+(enabled?source:"off");
    material.needsUpdate=true;
   }
   uniforms.uSeed.value=p.captionProceduralSeed??1;uniforms.uScale.value=p.captionProceduralScale??1;
   uniforms.uColor.value.set(p.color||"#ffffff");uniforms.tokieProcStrength.value=(p.captionProceduralStrength??100)/100;
   rate=p.captionProceduralSpeed??0;uniforms.uTime.value=time*rate;
  }
  return {update,updateTime(t){time=Number.isFinite(t)?t:0;uniforms.uTime.value=time*rate;},setCoordinateScale(x,y,z){uniforms.tokieProcCoord.value.set(x,y,z);}};
 }
 return Object.freeze({defaultSource,sourcePresets,validateSource,validateGpu,attach,namespaced});
});
