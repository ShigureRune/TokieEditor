/* Direct portal light paths, in Y-up project units. CPU and WebGL share the
   packed aperture and wall planes. A negative tag is a wall in segment -tag-1. */
(function(root){
 "use strict";
 const P=typeof module==="object"&&module.exports?require("./tokie-portal.js"):root.TokiePortal;
 const LIMIT=4, SURFACES=8, STRIDE=1+3*SURFACES;
 const dot=(a,b)=>a.reduce((v,x,i)=>v+x*b[i],0);
 const sub=(a,b)=>a.map((x,i)=>x-b[i]);
 function surface(f,tag,id){
  return {id,tag,o:f.origin,u:f.basis[0].map(x=>2*x/f.width),v:f.basis[1].map(x=>2*x/f.height),n:f.basis[2]};
 }
 function transfer(f,a,b){return {...f,...P.transferView(a,b,f)};}
 function routes(gates,sources,walls,warn=()=>{}){
  const edges=[],out=new Map();
  for(const g of gates){
   if(!(g.entry.width>0&&g.entry.height>0))continue;
   const exit={...g.exit,width:g.entry.width,height:g.entry.height};
   edges.push({...g,exit},{from:g.to,to:g.from,entry:exit,exit:g.entry,id:g.id});
  }
  let budget=128;
  const queue=sources.map(s=>({...s,visited:[s.world],holes:[],blocks:[]}));
  for(let i=0;i<queue.length;i++){
   const s=queue[i];
   if(s.holes.length>=3)continue;
   for(const g of edges){
    if(g.from!==s.world||s.visited.includes(g.to))continue;
    if(--budget<0){warn("光の経路探索上限");return out;}
    const p=s.props,d=P.localPoint(g.entry,[p.x,-p.y,p.z])[2];
    if(d<=1e-6||d>=s.range)continue;
    const target=out.get(g.to)||[];
    if(target.length>=LIMIT){warn("通過光は1次元4経路まで");continue;}
    const move=f=>transfer(f,g.entry,g.exit);
    const holes=[...s.holes.map(move),g.exit];
    const blocks=[...s.blocks,...(walls.get(g.from)||[]).map(w=>({...w,stage:s.holes.length}))].map(move);
    const last=(walls.get(g.to)||[]).map(w=>({...w,stage:holes.length}));
    if(holes.length+blocks.length+last.length>SURFACES){warn("遮蔽面の上限を超えた光路は停止");continue;}
    const props=P.lightPose(p,g.entry,g.exit);
    const mask={id:s.id,source:[props.x,-props.y,props.z],planes:[
     ...holes.map(h=>surface(h,1)),...[...blocks,...last].map(w=>surface(w,-1-w.stage,w.id))]};
    target.push({id:s.id,type:s.type,props,mask});out.set(g.to,target);
    queue.push({...s,props,world:g.to,visited:[...s.visited,g.to],holes,blocks});
   }
  }
  return out;
 }
 function hit(mask,point){
  const dir=sub(point,mask.source),times=[0];
  for(const f of mask.planes){
   const den=dot(dir,f.n);
   if(Math.abs(den)<1e-7){if(f.tag>0)return false;continue;}
   const a=sub(mask.source,f.o),t=-dot(a,f.n)/den;
   const uv=a.map((v,i)=>v+t*dir[i]),x=dot(uv,f.u),y=dot(uv,f.v);
   if(f.tag>0){
    if(t<=times.at(-1)||t>=1||x*x+y*y>1)return false;
    times.push(t);
   }else{
    const k=-f.tag-1;
    if(t>times[k]+1e-5&&t<(times[k+1]??1)-1e-5&&Math.max(Math.abs(x),Math.abs(y))<=1)return false;
   }
  }
  return true;
 }
 function forReceiver(mask,id){
  if(!mask)return undefined;
  const n=mask.planes.filter(p=>p.tag>0).length;
  return {...mask,planes:mask.planes.filter(p=>p.id!==id||p.tag!==-1-n)};
 }
 const glsl=`
 uniform vec4 tokieGateData[${LIMIT*STRIDE}];
 bool tokiePass(int base,vec3 target){
  vec3 origin=tokieGateData[base].xyz,ray=target-origin;
  vec4 times=vec4(0.,1.,1.,1.);
  int count=0;
  for(int k=0;k<${SURFACES};k++){
   int j=base+1+k*3;
   vec4 f=tokieGateData[j];
   if(f.w==0.)break;
   vec3 u=tokieGateData[j+1].xyz,v=tokieGateData[j+2].xyz;
   vec3 n=normalize(cross(u,v));
   float den=dot(ray,n);
   if(abs(den)<1e-7){if(f.w>0.)return false;continue;}
   float t=dot(f.xyz-origin,n)/den;
   vec3 q=origin+t*ray-f.xyz;
   vec2 xy=vec2(dot(q,u),dot(q,v));
   if(f.w>0.){
    if(t<=times[count]||t>=1.||dot(xy,xy)>1.)return false;
    count++;times[count]=t;
   }else{
    int m=int(-f.w)-1;
    float endT=m==count?1.:times[m+1];
    if(t>times[m]+1e-5&&t<endT-1e-5&&max(abs(xy.x),abs(xy.y))<=1.)return false;
   }
  }
  return true;
 }
 float tokieGate(vec3 pos,vec3 target){
  for(int i=0;i<${LIMIT};i++){
   int b=i*${STRIDE};
   vec4 s=tokieGateData[b];
   if(s.w==0.||distance(s.xyz,pos)>max(.005,length(pos)*.000002))continue;
   for(int k=0;k<${LIMIT};k++){
    int j=k*${STRIDE};
    if(tokieGateData[j].w==s.w&&tokiePass(j,target))
     return distance(tokieGateData[j].xyz,pos)<=max(.005,length(pos)*.000002)?1.:0.;
   }
   return 0.;
  }
  return 1.;
 }
 vec3 tokieGateWorld(vec3 p){return (vec4(p,0.)*viewMatrix).xyz+cameraPosition;}
 `;
 const bindings=new WeakMap();
 function bind(T,material,masks){
  let data=bindings.get(material);
  if(!data&&!masks.length)return;
  if(!data){
   data=new Float32Array(LIMIT*STRIDE*4);bindings.set(material,data);
   const old=material.onBeforeCompile,key=material.customProgramCacheKey();
   material.customProgramCacheKey=()=>key+"-portal-direct-v1";
   material.onBeforeCompile=function(shader,renderer){
    old.call(this,shader,renderer);
    shader.uniforms.tokieGateData={value:data};
    let src=shader.fragmentShader;
    if(src.includes("#include <lights_fragment_begin>"))src=src.replace("#include <lights_fragment_begin>",T.ShaderChunk.lights_fragment_begin);
    for(const kind of ["Point","Spot"]){
     const name=kind.toLowerCase()+"Light",call="get"+kind+"LightInfo( "+name+", geometryPosition, directLight );";
     src=src.replaceAll(call,call+"\n directLight.color *= tokieGate(tokieGateWorld("+name+".position),tokieGateWorld(geometryPosition));");
    }
    src=src.replace("remaining *= 1.0 - tokieLightColors[i] * gain;","remaining *= 1.0 - tokieLightColors[i] * gain * tokieGate(source.xyz,tokieWorldPosition);");
    shader.fragmentShader=glsl+src;
   };
   material.needsUpdate=true;
  }
  pack(data,masks);
 }
 function pack(data,masks){
  data.fill(0);
  const ids=new Map();
  for(const [i,m] of masks.slice(0,LIMIT).entries()){
   if(!ids.has(m.id))ids.set(m.id,ids.size+1);
   let j=i*STRIDE*4;data.set([...m.source,ids.get(m.id)],j);j+=4;
   for(const f of m.planes){data.set([...f.o,f.tag,...f.u,0,...f.v,0],j);j+=12;}
  }
 }
 // Share the aperture/wall intersection function between direct and volume passes.
 const volumeGLSL=glsl.slice(0,glsl.indexOf(" float tokieGate("))
  .replaceAll("tokieGateData","tokieFogGateData").replaceAll("tokiePass","tokieFogPass");
 const api={routes,hit,forReceiver,bind,pack,volumeGLSL,STRIDE,LIMIT};
 if(typeof module==="object"&&module.exports)module.exports=api;else root.TokiePortalLight=api;
})(globalThis);
