/* World-space height fog for the shared Three surface pass. */
(function(root){
"use strict";
const MAX=8,STEPS=8,clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const installed=new WeakMap();
const backgrounds=new WeakMap();
function field(p,x,y,z){
 const height=Math.exp(-Math.max(0,y-p.base)/p.scale);
 if(!p.variation)return height;
 const s=p.noiseScale,xx=(x-p.offset[0])/s,zz=(z-p.offset[1])/s,yy=y/s;
 const wave=(Math.sin(xx*1.31+zz*.73+yy*.91)+Math.sin(zz*1.71-xx*.53+yy*1.17)*.6+
   Math.sin(xx*2.13-zz*1.37+yy*.47)*.4)*.5;
 return height*(1+p.variation*wave);
}
function optical(p,origin,end){
 const d=end.map((v,i)=>v-origin[i]),length=Math.hypot(...d);
 if(!p.scale)return (length*p.density)**2;
 let sum=0;
 for(let i=0;i<STEPS;i++){
  const u=(i+.5)/STEPS,t=u*u;
  sum+=field(p,...origin.map((v,k)=>v+d[k]*t))*2*u;
 }
 return length*p.density*sum/STEPS;
}
// Sky/background rays use the same camera convention and density as surfaces.
// The low-resolution result is composited behind geometry.
function paintBackground(canvas,config,rig,width,height){
 if(!config?.layers){backgrounds.delete(canvas);const ctx=canvas.getContext("2d");ctx?.clearRect(0,0,canvas.width,canvas.height);return false;}
 const ratio=Math.min(1,128/Math.max(width,height)),w=Math.max(1,Math.round(width*ratio)),h=Math.max(1,Math.round(height*ratio));
 const key=JSON.stringify([config,rig,w,h]);
 if(backgrounds.get(canvas)===key&&canvas.width===w&&canvas.height===h)return true;
 if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h;}
 const ctx=canvas.getContext("2d");if(!ctx)throw Error("高度霧のCanvasを作成できません。");
 const image=ctx.createImageData(w,h),out=image.data;
 const [x,y,z]=[rig.rotationX,rig.rotationY,rig.rotationZ].map(v=>(v%360)*Math.PI/180);
 const cx=Math.cos(x),sx=Math.sin(x),cy=Math.cos(y),sy=Math.sin(y),cz=Math.cos(z),sz=Math.sin(z);
 const rotate=(a,b,c)=>{const b1=b*cx-c*sx,c1=b*sx+c*cx,a2=a*cy+c1*sy,c2=-a*sy+c1*cy;return [a2*cz-b1*sz,-(a2*sz+b1*cz),c2];};
 const origin=[rig.x,-rig.y,rig.z],forward=rotate(0,0,-1),ortho=rig.projection==="orthographic";
 const far=clamp(rig.far||10000,1,50000),zoom=rig.zoom/100,span=Math.tan(rig.fov*Math.PI/360)/zoom;
 for(let j=0;j<h;j++)for(let i=0;i<w;i++){
  const u=(i+.5)/w,v=(j+.5)/h;
  let start=origin,dir=forward;
  if(ortho){const d=rotate((u-.5)*width/zoom,(.5-v)*height/zoom,0);start=origin.map((a,k)=>a+d[k]);}
  else{const a=(2*u-1)*span*width/height,b=(1-2*v)*span,n=Math.hypot(a,b,1);dir=rotate(a/n,b/n,-1/n);}
  const end=start.map((a,k)=>a+dir[k]*far),tint=[0,0,0];let total=0;
  for(const p of config.layers){
   const tau=optical(p,start,end);if(!(tau>0))continue;
   let phase=0;
   if(p.sun){const g=p.sun.g,mu=clamp(dir.reduce((s,a,k)=>s+a*p.sun.direction[k],0),-1,1);
    phase=Math.min(4,(1-g*g)/Math.pow(1+g*g-2*g*mu,1.5))*.5;}
   for(let k=0;k<3;k++){
    const energy=p.ambient?(p.ambient[k]+(p.sun?.color[k]||0)*phase):1;
    tint[k]+=p.color[k]*Math.pow(Math.max(0,energy),1/2.2)*tau;
   }
   total+=tau;
  }
  const at=(j*w+i)*4;if(total>0){for(let k=0;k<3;k++)out[at+k]=tint[k]/total;out[at+3]=255*(-Math.expm1(-total));}
 }
 ctx.putImageData(image,0,0);backgrounds.set(canvas,key);return true;
}
// The vertex varying uses the same world-space camera ray for perspective and
// orthographic views, including skinned and displaced vertices.
const vertexDecl=`
#ifdef USE_FOG
varying vec3 tokieFogWorld;
varying vec3 tokieFogOrigin;
#endif
`;
const vertexBody=`
#include <fog_vertex>
#ifdef USE_FOG
tokieFogWorld = cameraPosition + (vec4(mvPosition.xyz, 0.0) * viewMatrix).xyz;
tokieFogOrigin = cameraPosition;
if (isOrthographic) tokieFogOrigin += (vec4(mvPosition.xy, 0.0, 0.0) * viewMatrix).xyz;
#endif
`;
const fragmentDecl=`
#ifdef USE_FOG
varying vec3 tokieFogWorld;
varying vec3 tokieFogOrigin;
uniform int tokieFogCount;
uniform vec4 tokieFogParams[8];
uniform vec4 tokieFogNoise[8];
uniform vec3 tokieFogTint[8];
uniform vec4 tokieFogSun[8];
uniform vec3 tokieFogAmbient[8];
uniform vec3 tokieFogSunColor[8];
float tokieFogField(vec3 p, vec4 h, vec4 n) {
 float height=exp(-max(0.0,p.y-h.y)/h.z);
 vec3 q=vec3(p.x-n.y,p.y,p.z-n.z)/n.x;
 float wave=(sin(q.x*1.31+q.z*.73+q.y*.91)+.6*sin(q.z*1.71-q.x*.53+q.y*1.17)
   +.4*sin(q.x*2.13-q.z*1.37+q.y*.47))*.5;
 return height*(1.0+h.w*wave);
}
#endif
`;
const fragmentBody=`
#ifdef USE_FOG
if (tokieFogCount == 0) {
 #ifdef FOG_EXP2
 float fogFactor = 1.0 - exp(-fogDensity*fogDensity*vFogDepth*vFogDepth);
 #else
 float fogFactor = smoothstep(fogNear,fogFar,vFogDepth);
 #endif
 gl_FragColor.rgb=mix(gl_FragColor.rgb,fogColor,fogFactor);
} else {
 vec3 ray=tokieFogWorld-tokieFogOrigin;
 float distanceToSurface=length(ray);
 vec3 direction=ray/max(distanceToSurface,.00001);
 float total=0.0;
 vec3 radiance=vec3(0.0);
 for(int i=0;i<8;i++){
  if(i>=tokieFogCount)break;
  vec4 h=tokieFogParams[i],n=tokieFogNoise[i];
  float avg=1.0;
  float distanceUsed=vFogDepth;
  if(h.z>0.0){
   avg=0.0;distanceUsed=distanceToSurface;
   for(int j=0;j<8;j++){
    float u=(float(j)+.5)/8.0,t=u*u;
    avg+=tokieFogField(tokieFogOrigin+ray*t,h,n)*(2.0*u)/8.0;
   }
  }
  float optical=(h.z>0.0?distanceUsed*h.x:pow(distanceUsed*h.x,2.0))*max(0.0,avg);
  vec3 tint=tokieFogTint[i];
  if(tokieFogSun[i].w>0.0){
   vec3 sun=tokieFogSun[i].xyz;
   float g=tokieFogSun[i].w-1.0;
   float mu=clamp(dot(direction,sun),-1.0,1.0);
   float phase=min(4.0,(1.0-g*g)/pow(1.0+g*g-2.0*g*mu,1.5));
   tint*=pow(max(vec3(0.0),tokieFogAmbient[i]+tokieFogSunColor[i]*phase*.5),vec3(1.0/2.2));
  }
  total+=optical;radiance+=tint*optical;
 }
 if(total>0.000001)gl_FragColor.rgb=mix(gl_FragColor.rgb,radiance/total,1.0-exp(-total));
}
#endif
`;
function patchShader(shader,uniforms){
 if(!shader.vertexShader.includes("#include <fog_vertex>")||!shader.fragmentShader.includes("#include <fog_fragment>"))return;
 Object.assign(shader.uniforms,uniforms);
 shader.vertexShader=vertexDecl+shader.vertexShader.replace("#include <fog_vertex>",vertexBody);
 shader.fragmentShader=fragmentDecl+shader.fragmentShader.replace("#include <fog_fragment>",fragmentBody);
}
function bind(THREE,material,config){
 if(!material||material.isShaderMaterial||material.fog===false)return;
 let state=installed.get(material);
 if(!state&&!config?.layers)return;
 if(!state){
  const original=material.onBeforeCompile,key=material.customProgramCacheKey();
  const vec4=()=>new THREE.Vector4(),vec3=()=>new THREE.Vector3();
  const array=f=>Array.from({length:MAX},f);
  const uniforms={tokieFogCount:{value:0},tokieFogParams:{value:array(vec4)},tokieFogNoise:{value:array(vec4)},
   tokieFogTint:{value:array(vec3)},tokieFogSun:{value:array(vec4)},tokieFogAmbient:{value:array(vec3)},tokieFogSunColor:{value:array(vec3)}};
  state={uniforms};installed.set(material,state);
  material.onBeforeCompile=function(shader,renderer){original.call(this,shader,renderer);patchShader(shader,uniforms);};
  material.customProgramCacheKey=()=>key+"|tokie-height-fog-1";
  material.needsUpdate=true;
 }
 const u=state.uniforms,layers=config?.layers||[];
 u.tokieFogCount.value=Math.min(MAX,layers.length);
 for(let i=0;i<Math.min(MAX,layers.length);i++){
  const p=layers[i],sun=p.sun;
  u.tokieFogParams.value[i].set(p.density,p.base,p.scale,p.variation);
  u.tokieFogNoise.value[i].set(p.noiseScale,p.offset[0],p.offset[1],0);
  u.tokieFogTint.value[i].set(...p.color.map(v=>v/255));
  u.tokieFogSun.value[i].set(...(sun?.direction||[0,0,0]),sun?1+sun.g:p.ambient?1:0);
  u.tokieFogAmbient.value[i].set(...(p.ambient||[1,1,1]));
  u.tokieFogSunColor.value[i].set(...(sun?.color||[0,0,0]));
 }
}
const api={MAX,STEPS,field,optical,paintBackground,patchShader,bind};
if(typeof module==="object"&&module.exports)module.exports=api;else root.TokieHeightFog=api;
})(globalThis);
