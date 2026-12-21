/* World-space height fog for the shared Three surface pass. */
(function(root){
"use strict";
const MAX=8,STEPS=8,clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const installed=new WeakMap();
const textures=new Map();
const backgrounds=new WeakMap();
function field(p,x,y,z){
 const height=Math.exp(-Math.max(0,y-p.base)/p.scale);
 if(!p.variation)return height;
 const s=p.noiseScale,xx=(x-p.offset[0])/s,zz=(z-p.offset[1])/s,yy=y/s;
 const wave=(Math.sin(xx*1.31+zz*.73+yy*.91)+Math.sin(zz*1.71-xx*.53+yy*1.17)*.6+
   Math.sin(xx*2.13-zz*1.37+yy*.47)*.4)*.5;
 return height*(1+p.variation*wave);
}
// Exact mean density for a height profile without noise. Sorting the heights
// makes the result independent of ray direction, including crossings of the base.
function meanHeight(y0,y1,base,scale){
 const low=Math.min(y0,y1)-base,high=Math.max(y0,y1)-base,span=high-low;
 if(span<1e-8)return Math.exp(-Math.max(0,low)/scale);
 const below=clamp(-low,0,span),above=span-below;
 if(!above)return 1;
 const start=Math.max(0,low),x=above/scale;
 return (below+above*Math.exp(-start/scale)*(-Math.expm1(-x)/x))/span;
}
// The noise is a sum of three sine waves in world space. Integrate each
// wave against the exponential height profile along a straight ray.
function fogPhase(p,q){
 const x=(q[0]-p.offset[0])/p.noiseScale,y=q[1]/p.noiseScale,z=(q[2]-p.offset[1])/p.noiseScale;
 return [x*1.31+z*.73+y*.91,z*1.71-x*.53+y*1.17,x*2.13-z*1.37+y*.47];
}
function fogSegmentMean(p,a,b){
 const start=Math.max(0,a[1]-p.base),decay=(Math.max(0,b[1]-p.base)-start)/p.scale;
 const base=Math.exp(-start/p.scale),phase=fogPhase(p,a),end=fogPhase(p,b);
 let sum=0;
 for(let k=0;k<3;k++){
  const d=end[k]-phase[k],den=decay*decay+d*d;
  let re,im;
  if(den<.0001){
   re=1-decay/2+(decay*decay-d*d)/6;
   im=d/2-decay*d/3;
  }else{
   const e=Math.exp(-decay),oneMinusC=-Math.expm1(-decay)+e*2*Math.sin(d/2)**2,v=e*Math.sin(d);
   re=(decay*oneMinusC+d*v)/den;
   im=(d*oneMinusC-decay*v)/den;
  }
  sum+=[1,.6,.4][k]*(Math.sin(phase[k])*re+Math.cos(phase[k])*im);
 }
 return base*((decay<1e-8?1:-Math.expm1(-decay)/decay)+p.variation*.5*sum);
}
function variedMean(p,a,b){
 if(a[1]>b[1])return variedMean(p,b,a);
 if(a[1]<p.base&&b[1]>p.base){
  const t=(p.base-a[1])/(b[1]-a[1]),mid=a.map((v,k)=>v+(b[k]-v)*t);
  return t*fogSegmentMean(p,a,mid)+(1-t)*fogSegmentMean(p,mid,b);
 }
 return fogSegmentMean(p,a,b);
}
function optical(p,origin,end){
 const d=end.map((v,i)=>v-origin[i]),length=Math.hypot(...d);
 if(!p.scale)return (length*p.density)**2;
 if(!p.variation)return length*p.density*meanHeight(origin[1],end[1],p.base,p.scale);
 return Math.max(0,length*p.density*variedMean(p,origin,end));
}
// Optical depth is dimensionless; transmittance composes multiplicatively.
function transmittance(tau){return Math.exp(-Math.max(0,tau));}
// Directional lights have no finite source boundary; their incoming energy is
// supplied by the scene. Local lights lose energy along the source-to-sample ray.
function lightTransmission(p,source,sample){return transmittance(optical(p,source,sample));}
function areaSource(l,q){
 const [w,h,c,s]=l.shape,dx=q[0]-l.pos[0],dy=q[1]-l.pos[1];
 const x=clamp(dx*c-dy*s,-w,w),y=clamp(dx*s+dy*c,-h,h);
 return [l.pos[0]+x*c+y*s,l.pos[1]-x*s+y*c,l.pos[2]];
}
function hue(h){
 const x=((h%360)+360)%360/60,f=n=>1-Math.max(0,Math.min((n+x)%6,4-(n+x)%6,1));
 return [f(5),f(3),f(1)];
}
function mirrorScatter(l,q){
 const [size,count,base,total]=l.shape,[mode,h]=l.mirror,dx=q[0]-l.pos[0],dy=l.pos[1]-q[1],dz=q[2]-l.pos[2];
 const cross=Math.sqrt(Math.max(0,l.range*l.range-dz*dz)),out=[0,0,0];
 if(!cross)return out;
 for(let j=0;j<count;j++){
  const i=Math.floor(j*total/count),fraction=(i+.5)/total,theta=i*2.399963229728653+base,r=cross*Math.sqrt(fraction);
  const hit=Math.max(0,1-Math.hypot(dx-Math.cos(theta)*r,dy-Math.sin(theta)*r)/size);
  const shade=hit*Math.pow(Math.max(0,1-(dz/l.range)**2),l.falloff*.5)*Math.pow(1-fraction,l.falloff*.5);
  const col=mode?hue(i*137.508+(mode===2?h:0)).map((v,k)=>v*l.color[k]):l.color;
  for(let k=0;k<3;k++)out[k]=1-(1-out[k])*(1-col[k]*shade);
 }
 return out;
}
// Intersect the camera segment with the forward spot cone before sampling.
function coneRange(origin,dir,source,aim,cosine,lo,hi){
 const v=origin.map((x,k)=>x-source[k]),dot=(a,b)=>a.reduce((s,x,k)=>s+x*b[k],0);
 const va=dot(v,aim),da=dot(dir,aim),c=cosine*cosine;
 const a=da*da-c*dot(dir,dir),b=2*(va*da-c*dot(v,dir)),d=va*va-c*dot(v,v);
 const cuts=[lo,hi],disc=b*b-4*a*d;
 if(Math.abs(a)<1e-8){if(Math.abs(b)>1e-8)cuts.push(clamp(-d/b,lo,hi));}
 else if(disc>=0){const r=Math.sqrt(disc);cuts.push(clamp((-b-r)/(2*a),lo,hi),clamp((-b+r)/(2*a),lo,hi));}
 cuts.sort((x,y)=>x-y);
 let first=hi,last=lo;
 for(let i=0;i+1<cuts.length;i++){
  const t=(cuts[i]+cuts[i+1])*.5,w=v.map((x,k)=>x+dir[k]*t);
  if(dot(w,aim)>=cosine*Math.hypot(...w)){first=Math.min(first,cuts[i]);last=Math.max(last,cuts[i+1]);}
 }
 return [first,last];
}
// Single scattering along a ray, with the same bounded samples as the shader.
function pointScatter(p,origin,dir,length,points){
 if(!p.scale||!p.points?.some(Boolean)||!points?.length)return [0,0,0];
 const out=[0,0,0],g=p.lightG||0;
 for(let j=0;j<points.length;j++){
  const l=points[j];if(!p.points[j])continue;
  const directional=l.kind===2||l.kind===4;
  const v=l.pos.map((a,k)=>a-origin[k]),along=v.reduce((s,a,k)=>s+a*dir[k],0);
  const disc=l.range*l.range-(v.reduce((s,a)=>s+a*a,0)-along*along);
  if(!directional&&disc<=0)continue;
  const radius=directional?0:Math.sqrt(disc);
  let lo=directional?0:Math.max(0,along-radius),hi=directional?length:Math.min(length,along+radius);
  if(l.kind===1)[lo,hi]=coneRange(origin,dir,l.pos,l.aim,l.cone,lo,hi);
  if(hi<=lo)continue;
  const at=t=>origin.map((a,k)=>a+dir[k]*t);
  let depth=lo>0?optical(p,origin,at(lo)):0;
  // Shadow boundaries are sampled at segment endpoints to reduce visible
  // bands as the camera moves. Unshadowed rays retain the original budget.
  const shadowed=p.shadows&&l.kind!==4&&!!p.occluders?.length;
  const count=l.kind===1?32:shadowed?STEPS*2:STEPS,step=(hi-lo)/count;
  const shadowAt=t=>{
   const q=at(t),source=l.kind===3?areaSource(l,q):l.pos;
   return visible(l,q,directional?q.map((v,k)=>v-l.aim[k]*100000):source,p.occluders,p.world);
  };
  let previous=shadowed?shadowAt(lo):1;
  for(let i=0;i<count;i++){
   const next=shadowed?shadowAt(lo+(i+1)*step):1;
   const q=at(lo+(i+.5)*step),source=l.kind===3?areaSource(l,q):l.pos;
   const to=directional?l.aim.map(a=>-a):source.map((a,k)=>a-q[k]),d=Math.hypot(...to);
   const delta=step*p.density*field(p,...q),weight=transmittance(depth)*(-Math.expm1(-delta));
   const mu=d?clamp(-to.reduce((s,a,k)=>s+a*dir[k],0)/d,-1,1):0;
   const phase=l.kind===4?1:Math.min(4,(1-g*g)/Math.pow(1+g*g-2*g*mu,1.5));
   let attenuation=directional?1:Math.pow(Math.max(0,1-d/(l.reach||l.range)),l.falloff);
   if(l.kind===1){
    const cosine=d?-to.reduce((s,a,k)=>s+a*l.aim[k],0)/d:1;
    {const t=clamp((cosine-l.cone)/Math.max(.00001,l.inner-l.cone),0,1);attenuation*=t*t*(3-2*t);}
   }
   let visibility=previous;
   if(previous!==next){
    // Locate a hard shadow boundary within this segment.
    let a=lo+i*step,b=a+step;
    for(let j=0;j<4;j++){const m=(a+b)*.5;if(shadowAt(m)===previous)a=m;else b=m;}
    const fraction=((a+b)*.5-(lo+i*step))/step;
    visibility=previous*fraction+next*(1-fraction);
   }
   previous=next;
   const color=l.kind===5?mirrorScatter(l,q):l.color;
   const incoming=directional||!visibility||!attenuation?1:lightTransmission(p,source,q);
   const gain=weight*(p.universal?l.gain:(l.legacy??l.gain))*(l.kind===5?1:attenuation)*phase*.5*visibility*incoming;
   for(let k=0;k<3;k++)out[k]+=color[k]*gain;
   depth+=delta;
  }
 }
 return out.map(v=>v*(p.lightGain??1));
}
// Segment / triangle intersection in world coordinates. Endpoints are biased to
// avoid self shadowing a surface at the light or the scattering sample.
function visible(light,a,b,triangles,world=0){
 const d=b.map((v,k)=>v-a[k]),length=Math.hypot(...d);
 if(length<.001||!triangles?.length)return 1;
 const cross=(u,v)=>[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]];
 const dot=(u,v)=>u.reduce((s,n,k)=>s+n*v[k],0);
 for(const entry of triangles){
  if(world&&entry.world&&world!==entry.world)continue;
  const t=entry.vertices||entry;
  const v=t.slice(0,3),e1=t.slice(3,6).map((n,k)=>n-v[k]),e2=t.slice(6,9).map((n,k)=>n-v[k]);
  const h=cross(d,e2),det=dot(e1,h);if(Math.abs(det)<1e-8)continue;
  const inv=1/det,s=a.map((n,k)=>n-v[k]),u=dot(s,h)*inv;if(u<0||u>1)continue;
  const q=cross(s,e1),w=dot(d,q)*inv;if(w<0||u+w>1)continue;
  const x=dot(e2,q)*inv;if(x*length>.5&&(1-x)*length>.5)return 0;
 }
 return 1;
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
  const end=start.map((a,k)=>a+dir[k]*far),tint=[0,0,0],scatter=[0,0,0];let total=0;
  for(const p of config.layers){
   const tau=optical(p,start,end);if(!(tau>0))continue;
   let phase=0;
   if(p.sun){const g=p.sun.g,mu=clamp(dir.reduce((s,a,k)=>s+a*p.sun.direction[k],0),-1,1);
    phase=Math.min(4,(1-g*g)/Math.pow(1+g*g-2*g*mu,1.5))*.5;}
   for(let k=0;k<3;k++){
    const energy=p.ambient?(p.ambient[k]+(p.sun?.color[k]||0)*phase):1;
    tint[k]+=p.color[k]*Math.pow(Math.max(0,energy),1/2.2)*tau;
   }
   const local=pointScatter({...p,occluders:config.occluders},start,dir,far,config.points);
   for(let k=0;k<3;k++)scatter[k]+=local[k]*tau;
   total+=tau;
  }
  const at=(j*w+i)*4;if(total>0){const alpha=-Math.expm1(-total);for(let k=0;k<3;k++)out[at+k]=tint[k]/total+255*scatter[k]/total/Math.max(alpha,1e-6);out[at+3]=255*alpha;}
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
uniform vec4 tokieFogPointPos[8];
uniform vec4 tokieFogPointColor[8];
uniform vec4 tokieFogPointFalloff[2];
uniform vec4 tokieFogPointAim[8];
uniform vec4 tokieFogPointCone[8];
uniform vec4 tokieFogPointShape[8];
uniform vec4 tokieFogPointMirror[8];
uniform sampler2D tokieFogTriangles;
uniform int tokieFogTriangleCount;
uniform vec4 tokieFogWorldIds[8];
float tokieFogVisibility(vec3 a,vec3 b,float world){
 vec3 d=b-a;float len=length(d);
 for(int j=0;j<256;j++){
  if(j>=tokieFogTriangleCount)break;
  float y=(float(j)+.5)/256.0;
  vec4 vertex=texture2D(tokieFogTriangles,vec2(.16666667,y));
  if(world>0.0&&vertex.w>0.0&&world!=vertex.w)continue;
  vec3 v=vertex.xyz;
  vec3 e1=texture2D(tokieFogTriangles,vec2(.5,y)).xyz-v;
  vec3 e2=texture2D(tokieFogTriangles,vec2(.83333333,y)).xyz-v;
  vec3 h=cross(d,e2);float det=dot(e1,h);
  if(abs(det)<.00000001)continue;
  float inv=1.0/det;vec3 s=a-v;float u=dot(s,h)*inv;
  if(u<0.0||u>1.0)continue;
  vec3 q=cross(s,e1);float w=dot(d,q)*inv;
  if(w<0.0||u+w>1.0)continue;
  float t=dot(e2,q)*inv;
  if(t*len>.5&&(1.0-t)*len>.5)return 0.0;
 }
 return 1.0;
}
uniform vec4 tokieFogPointMask[16];
uniform int tokieFogPointCount;
float tokieFogField(vec3 p, vec4 h, vec4 n) {
 float height=exp(-max(0.0,p.y-h.y)/h.z);
 if(h.w==0.0)return height;
 vec3 q=vec3(p.x-n.y,p.y,p.z-n.z)/n.x;
 float wave=(sin(q.x*1.31+q.z*.73+q.y*.91)+.6*sin(q.z*1.71-q.x*.53+q.y*1.17)
   +.4*sin(q.x*2.13-q.z*1.37+q.y*.47))*.5;
 return height*(1.0+h.w*wave);
}
// Exact mean for a noise-free height profile. The small-x series avoids
// cancellation in (1-exp(-x))/x on GPUs without expm1.
float tokieFogMeanHeight(float y0,float y1,float base,float scale){
 float low=min(y0,y1)-base,high=max(y0,y1)-base,span=high-low;
 if(span<.00001)return exp(-max(0.0,low)/scale);
 float below=clamp(-low,0.0,span),above=span-below;
 if(above<=0.0)return 1.0;
 float x=above/scale;
 float mean=x<.001?1.0-x*.5+x*x/6.0:(1.0-exp(-x))/x;
 return (below+above*exp(-max(0.0,low)/scale)*mean)/span;
}
vec3 tokieFogPhase(vec3 q,vec4 n){
 vec3 v=vec3(q.x-n.y,q.y,q.z-n.z)/n.x;
 return vec3(v.x*1.31+v.z*.73+v.y*.91,v.z*1.71-v.x*.53+v.y*1.17,v.x*2.13-v.z*1.37+v.y*.47);
}
float tokieFogSegmentMean(vec3 a,vec3 b,vec4 h,vec4 n){
 float start=max(0.0,a.y-h.y),decay=max(0.0,(max(0.0,b.y-h.y)-start)/h.z);
 vec3 phase=tokieFogPhase(a,n),d=tokieFogPhase(b-a,vec4(n.x,0.0,0.0,0.0));
 float sum=0.0;
 for(int k=0;k<3;k++){
  float den=decay*decay+d[k]*d[k],re,im;
  if(den<.0001){
   re=1.0-decay*.5+(decay*decay-d[k]*d[k])/6.0;
   im=d[k]*.5-decay*d[k]/3.0;
  }else{
   float e=exp(-decay);
   float loss=decay<.01?decay*(1.0-decay*.5+decay*decay/6.0):1.0-e;
   float halfSin=sin(d[k]*.5),oneMinusC=loss+e*2.0*halfSin*halfSin,v=e*sin(d[k]);
   re=(decay*oneMinusC+d[k]*v)/den;
   im=(d[k]*oneMinusC-decay*v)/den;
  }
  sum+=(k==0?1.0:k==1?.6:.4)*(sin(phase[k])*re+cos(phase[k])*im);
 }
 float height=decay<.01?1.0-decay*.5+decay*decay/6.0:(1.0-exp(-decay))/decay;
 return exp(-start/h.z)*(height+h.w*.5*sum);
}
float tokieFogVariedMean(vec3 a,vec3 b,vec4 h,vec4 n){
 if(a.y>b.y){vec3 tmp=a;a=b;b=tmp;}
 if(a.y<h.y&&b.y>h.y){
  float t=(h.y-a.y)/(b.y-a.y);vec3 mid=mix(a,b,t);
  return t*tokieFogSegmentMean(a,mid,h,n)+(1.0-t)*tokieFogSegmentMean(mid,b,h,n);
 }
 return tokieFogSegmentMean(a,b,h,n);
}
float tokieFogOptical(vec3 origin,vec3 ray,vec4 h,vec4 n){
 float distanceToEnd=length(ray);
 if(h.z<=0.0)return pow(distanceToEnd*h.x,2.0);
 if(h.w==0.0)return distanceToEnd*h.x*tokieFogMeanHeight(origin.y,origin.y+ray.y,h.y,h.z);
 return max(0.0,distanceToEnd*h.x*tokieFogVariedMean(origin,origin+ray,h,n));
}
vec3 tokieHue(float h){
 vec3 p=abs(fract(vec3(h/360.0)+vec3(0.0,2.0/3.0,1.0/3.0))*6.0-3.0);
 return clamp(p-1.0,0.0,1.0);
}
vec3 tokieMirrorScatter(vec3 q,vec3 pos,float range,float falloff,vec3 color,vec4 shape,vec4 mode){
 float dx=q.x-pos.x,dy=pos.y-q.y,dz=q.z-pos.z;
 float radius=sqrt(max(0.0,range*range-dz*dz));
 vec3 result=vec3(0.0);
 for(int j=0;j<32;j++){
  if(float(j)>=shape.y)break;
  float i=floor(float(j)*shape.w/shape.y),fraction=(i+.5)/shape.w;
  float theta=i*2.399963229728653+shape.z,r=radius*sqrt(fraction);
  float hit=max(0.0,1.0-length(vec2(dx,dy)-vec2(cos(theta),sin(theta))*r)/shape.x);
  float shade=hit*pow(max(0.0,1.0-dz*dz/(range*range)),falloff*.5)*pow(1.0-fraction,falloff*.5);
  vec3 col=mode.x>0.0?tokieHue(i*137.508+(mode.x>1.5?mode.y:0.0))*color:color;
  result=1.0-(1.0-result)*(1.0-col*shade);
 }
 return result;
}
vec2 tokieConeRange(vec3 v,vec3 dir,vec3 aim,float cosine,float lo,float hi){
 float va=dot(v,aim),da=dot(dir,aim),c=cosine*cosine;
 float a=da*da-c*dot(dir,dir),b=2.0*(va*da-c*dot(v,dir)),d=va*va-c*dot(v,v);
 float r0=lo,r1=lo,disc=b*b-4.0*a*d;
 if(abs(a)<.00000001){if(abs(b)>.00000001)r1=clamp(-d/b,lo,hi);}
 else if(disc>=0.0){float r=sqrt(disc);r0=clamp((-b-r)/(2.0*a),lo,hi);r1=clamp((-b+r)/(2.0*a),lo,hi);}
 float x=min(r0,r1),y=max(r0,r1),first=hi,last=lo;
 for(int i=0;i<3;i++){
  float l=i==0?lo:i==1?x:y, r=i==0?x:i==1?y:hi;
  vec3 w=v+dir*((l+r)*.5);
  if(dot(w,aim)>=cosine*length(w)){first=min(first,l);last=max(last,r);}
 }
 return vec2(first,last);
}
vec3 tokieFogSource(int k,float kind,vec3 q){
 vec3 source=tokieFogPointPos[k].xyz;
 if(kind==3.0){
  vec4 shape=tokieFogPointShape[k];vec2 d=q.xy-source.xy;
  float x=clamp(d.x*shape.z-d.y*shape.w,-shape.x,shape.x);
  float y=clamp(d.x*shape.w+d.y*shape.z,-shape.y,shape.y);
  source.xy+=vec2(x*shape.z+y*shape.w,-x*shape.w+y*shape.z);
 }
 return source;
}
float tokieFogShadow(int k,float kind,vec3 q,float world){
 vec3 source=tokieFogSource(k,kind,q);
 return tokieFogVisibility(q,kind==2.0?q-tokieFogPointAim[k].xyz*100000.0:source,world);
}
vec3 tokiePointScatter(vec3 origin,vec3 direction,float len,vec4 h,vec4 n,vec4 maskA,vec4 maskB,float world) {
 vec3 result=vec3(0.0);
 for(int k=0;k<8;k++){
  if(k>=tokieFogPointCount)break;
  float mask=k<4?maskA[k]:maskB[k-4];
  if(mask<.5)continue;
  vec3 v=tokieFogPointPos[k].xyz-origin;
  float along=dot(v,direction),r=tokieFogPointPos[k].w;
  float kind=tokieFogPointAim[k].w;
  float disc=r*r-(dot(v,v)-along*along);
  if(kind!=2.0&&kind!=4.0&&disc<=0.0)continue;
  float radius=sqrt(max(0.0,disc)),lo=(kind==2.0||kind==4.0)?0.0:max(0.0,along-radius),hi=(kind==2.0||kind==4.0)?len:min(len,along+radius);
  if(hi<=lo)continue;
  if(kind==1.0){vec2 bounds=tokieConeRange(origin-tokieFogPointPos[k].xyz,direction,tokieFogPointAim[k].xyz,tokieFogPointCone[k].x,lo,hi);lo=bounds.x;hi=bounds.y;}
  if(hi<=lo)continue;
  float depth=tokieFogOptical(origin,direction*lo,h,n);
  bool shadowed=mask>1.5&&mask<2.5&&kind!=4.0&&tokieFogTriangleCount>0;
  int count=kind==1.0?32:shadowed?16:8;
  float stepLen=(hi-lo)/float(count);
  float previous=shadowed?tokieFogShadow(k,kind,origin+direction*lo,world):1.0;
  for(int j=0;j<32;j++){
   if(j>=count)break;
   float next=shadowed?tokieFogShadow(k,kind,origin+direction*(lo+float(j+1)*stepLen),world):1.0;
   vec3 q=origin+direction*(lo+(float(j)+.5)*stepLen);
   float delta=stepLen*h.x*tokieFogField(q,h,n);
   float weight=exp(-depth)*(1.0-exp(-delta));
   vec3 source=tokieFogSource(k,kind,q);
   vec3 to=(kind==2.0||kind==4.0)?-tokieFogPointAim[k].xyz:source-q;
   float d=length(to),mu=d>.00001?clamp(-dot(to,direction)/d,-1.0,1.0):0.0;
   float g=n.w,phase=kind==4.0?1.0:min(4.0,(1.0-g*g)/pow(1.0+g*g-2.0*g*mu,1.5));
   float falloff=tokieFogPointFalloff[k/4][k-4*(k/4)];
   float reach=kind==3.0?tokieFogPointCone[k].w:r;
   float attenuation=(kind==2.0||kind==4.0||kind==5.0)?1.0:pow(max(0.0,1.0-d/reach),falloff);
   if(kind==1.0){
    float cosine=d>.00001?-dot(to,tokieFogPointAim[k].xyz)/d:1.0;
    {float t=clamp((cosine-tokieFogPointCone[k].x)/max(.00001,tokieFogPointCone[k].y-tokieFogPointCone[k].x),0.0,1.0);attenuation*=t*t*(3.0-2.0*t);}
   }
   float visibility=previous;
   if(previous!=next){
    float a=lo+float(j)*stepLen,b=a+stepLen;
    for(int s=0;s<4;s++){
     float mid=(a+b)*.5;
     float side=tokieFogShadow(k,kind,origin+direction*mid,world);
     if(side==previous)a=mid;else b=mid;
    }
    float fraction=((a+b)*.5-(lo+float(j)*stepLen))/stepLen;
    visibility=mix(next,previous,fraction);
   }
   previous=next;
   vec3 color=tokieFogPointColor[k].rgb;
   if(kind==5.0)color=tokieMirrorScatter(q,source,r,falloff,color,tokieFogPointShape[k],tokieFogPointMirror[k]);
   // Directional and ambient lights have no finite source boundary.
   float incoming=1.0;
   if(kind!=2.0&&kind!=4.0&&visibility>0.0&&attenuation>0.0)
    incoming=exp(-tokieFogOptical(source,q-source,h,n));
   result+=weight*color*(mask>2.5?tokieFogPointCone[k].z:tokieFogPointColor[k].a)*attenuation*phase*.5*visibility*incoming;
   depth+=delta;
  }
 }
 return result;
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
 vec3 pointRadiance=vec3(0.0);
 for(int i=0;i<8;i++){
  if(i>=tokieFogCount)break;
  vec4 h=tokieFogParams[i],n=tokieFogNoise[i];
  float optical;
  if(h.z>0.0){
   optical=tokieFogOptical(tokieFogOrigin,ray,h,n);
   if(tokieFogPointCount>0)pointRadiance+=tokiePointScatter(tokieFogOrigin,direction,distanceToSurface,h,n,tokieFogPointMask[i*2],tokieFogPointMask[i*2+1],tokieFogWorldIds[i].x)*optical*tokieFogWorldIds[i].y;
  }else{
   optical=pow(vFogDepth*h.x,2.0);
  }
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
 if(total>0.000001)gl_FragColor.rgb=mix(gl_FragColor.rgb,radiance/total,1.0-exp(-total))+pointRadiance/total;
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
   tokieFogTint:{value:array(vec3)},tokieFogSun:{value:array(vec4)},tokieFogAmbient:{value:array(vec3)},tokieFogSunColor:{value:array(vec3)},
   tokieFogPointCount:{value:0},tokieFogPointPos:{value:Array.from({length:8},vec4)},
   tokieFogPointShape:{value:Array.from({length:8},vec4)},tokieFogPointMirror:{value:Array.from({length:8},vec4)},
   tokieFogPointAim:{value:Array.from({length:8},vec4)},tokieFogPointCone:{value:Array.from({length:8},vec4)},
   tokieFogTriangles:{value:null},tokieFogTriangleCount:{value:0},tokieFogWorldIds:{value:array(vec4)},
   tokieFogPointColor:{value:Array.from({length:8},vec4)},tokieFogPointFalloff:{value:[vec4(),vec4()]},tokieFogPointMask:{value:Array.from({length:16},vec4)}};
  state={uniforms};installed.set(material,state);
  material.onBeforeCompile=function(shader,renderer){original.call(this,shader,renderer);patchShader(shader,uniforms);};
  material.customProgramCacheKey=()=>key+"|tokie-height-fog-1";
  material.needsUpdate=true;
 }
 const u=state.uniforms,layers=config?.layers||[];
 const triangles=config?.occluders||[];
 u.tokieFogTriangleCount.value=Math.min(256,triangles.length);
 if(triangles.length){
  const key=JSON.stringify(triangles);let texture=textures.get(key);
  if(!texture){
   const data=new Float32Array(3*256*4);
   triangles.slice(0,256).forEach((entry,i)=>{const t=entry.vertices||entry;
    for(let v=0;v<3;v++)data.set([...t.slice(v*3,v*3+3),entry.world||0],(i*3+v)*4);});
   texture=new THREE.DataTexture(data,3,256,THREE.RGBAFormat,THREE.FloatType);
   texture.needsUpdate=true;
   if(textures.size>=16){const oldest=textures.keys().next().value;textures.get(oldest).dispose();textures.delete(oldest);}
   textures.set(key,texture);
  }
  u.tokieFogTriangles.value=texture;
 }else u.tokieFogTriangles.value=null;
 u.tokieFogCount.value=Math.min(MAX,layers.length);
 const points=config?.points||[];u.tokieFogPointCount.value=Math.min(8,points.length);
 for(let k=0;k<Math.min(8,points.length);k++){
  const p=points[k];u.tokieFogPointPos.value[k].set(...p.pos,p.range);
  u.tokieFogPointAim.value[k].set(...(p.aim||[0,0,-1]),p.kind||0);
  u.tokieFogPointCone.value[k].set(p.cone||0,p.inner||0,p.legacy||0,p.reach||p.range);
  u.tokieFogPointShape.value[k].set(...(p.shape||[0,0,0,0]));
  u.tokieFogPointMirror.value[k].set(...(p.mirror||[0,0,0,0]));
  u.tokieFogPointColor.value[k].set(...p.color,p.gain);u.tokieFogPointFalloff.value[Math.floor(k/4)].setComponent(k%4,p.falloff);
 }
 for(let i=0;i<Math.min(MAX,layers.length);i++){
  const p=layers[i],sun=p.sun;
  u.tokieFogWorldIds.value[i].set(p.world||0,p.lightGain??1,0,0);
  u.tokieFogParams.value[i].set(p.density,p.base,p.scale,p.variation);
  u.tokieFogNoise.value[i].set(p.noiseScale,p.offset[0],p.offset[1],p.lightG||0);
  for(let group=0;group<2;group++)u.tokieFogPointMask.value[i*2+group].set(...[0,1,2,3].map(n=>{
   const k=group*4+n;return p.points?.[k]?(p.universal?(p.shadows?2:1):3):0;
  }));
  u.tokieFogTint.value[i].set(...p.color.map(v=>v/255));
  u.tokieFogSun.value[i].set(...(sun?.direction||[0,0,0]),sun?1+sun.g:p.ambient?1:0);
  u.tokieFogAmbient.value[i].set(...(p.ambient||[1,1,1]));
  u.tokieFogSunColor.value[i].set(...(sun?.color||[0,0,0]));
 }
}
const api={MAX,STEPS,field,meanHeight,coneRange,optical,transmittance,lightTransmission,visible,pointScatter,paintBackground,patchShader,bind};
if(typeof module==="object"&&module.exports)module.exports=api;else root.TokieHeightFog=api;
})(globalThis);
