/* Static reader of a restricted Minecraft Java model/animation builder grammar.
 * No JVM, class loading, reflection, or execution. Reject unsupported instructions.
 * Named model and animation definitions. No game assets or motion constants are bundled. */
const TokieMinecraftJava=(()=>{
"use strict";
const bad=()=>{throw Error("未対応のJavaモデル/アニメーション定義です（命令形式を確認）。");};
function classMethod(bytes,name){
 if(!(bytes instanceof Uint8Array)||bytes.length<10||bytes.length>1048576)bad();
 const v=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);let p=0;
 const take=n=>{if(p+n>bytes.length)bad();const old=p;p+=n;return old;};
 const u1=()=>v.getUint8(take(1)),u2=()=>v.getUint16(take(2)),u4=()=>v.getUint32(take(4));
 if(u4()!==0xcafebabe)bad();u2();u2();
 const cp=[null],count=u2();if(count<1)bad();
 for(let i=1;i<count;i++){const tag=u1();let a,b;
  if(tag===1){const n=u2();a=new TextDecoder().decode(bytes.subarray(p,p+n));take(n);}
  else if(tag===3)a=v.getInt32(take(4));else if(tag===4)a=v.getFloat32(take(4));
  else if(tag===5||tag===6){a=tag===6?v.getFloat64(take(8)):(take(8),null);cp.push({tag,a});cp.push(null);i++;continue;}
  else if([7,8,16,19,20].includes(tag))a=u2();
  else if([9,10,11,12,17,18].includes(tag)){a=u2();b=u2();}
  else if(tag===15){a=u1();b=u2();}else bad();
  cp.push({tag,a,b});
 }
 const get=(i,tag)=>{const r=cp[i];if(!r||r.tag!==tag)bad();return r;};
 const str=i=>get(i,1).a,cls=i=>str(get(i,7).a);
 const member=i=>{const r=cp[i];if(!r||![9,10,11].includes(r.tag))bad();const n=get(r.b,12);return {owner:cls(r.a),name:str(n.a),desc:str(n.b)};};
 const constant=i=>{const r=cp[i];if(!r)bad();if([3,4,6].includes(r.tag))return r.a;if(r.tag===8)return str(r.a);bad();};
 take(6);take(u2()*2);
 const attrs=(n,visit)=>{for(let k=0;k<n;k++){const key=str(u2()),len=u4(),start=take(len);visit?.(key,start,len);}};
 for(let i=u2();i>0;i--){take(6);attrs(u2());}
 let code=null;
 for(let i=u2();i>0;i--){const flags=u2(),method=str(u2()),descriptor=str(u2());attrs(u2(),(key,at,len)=>{
  if(method===name&&(flags&8)&&key==="Code"){if(code||len<12)bad();const size=v.getUint32(at+4);if(size>65535||8+size+4>len)bad();code=bytes.subarray(at+8,at+8+size);}
 });}
 if(!code)bad();
 const out=[];let q=0;const cv=new DataView(code.buffer,code.byteOffset,code.byteLength);
 const read=n=>{if(q+n>code.length)bad();const at=q;q+=n;return at;};
 while(q<code.length){const op=cv.getUint8(read(1));let val=null,ref=null;
  if(op>=2&&op<=8)val=op-3;else if(op>=11&&op<=13)val=op-11;else if(op===14||op===15)val=op-14;
  else if(op===16)val=cv.getInt8(read(1));else if(op===17)val=cv.getInt16(read(2));
  else if(op===18||op===19||op===20)val=constant(op===18?cv.getUint8(read(1)):cv.getUint16(read(2)));
  else if([178,179,182,183,184].includes(op))ref=member(cv.getUint16(read(2)));
  else if(op===187||op===189)val=cls(cv.getUint16(read(2)));
  else if(op===25||op===58)val=cv.getUint8(read(1));
  else if(op>=42&&op<=45){out.push({op:25,val:op-42});continue;}
  else if(op>=75&&op<=78){out.push({op:58,val:op-75});continue;}
  else if(![83,87,89,176,177].includes(op))bad();
  out.push({op,val,ref});
 }
 return out;
}
function reader(tokens){
 let i=0;
 const peek=()=>tokens[i],take=op=>{const r=tokens[i++];if(!r||op!==undefined&&r.op!==op)bad();return r;};
 const num=()=>{const t=take();if(![2,3,4,5,6,7,8,11,12,13,14,15,16,17,18,19,20].includes(t.op)||!Number.isFinite(t.val))bad();return t.val;};
 const text=()=>{const t=take();if(![18,19].includes(t.op)||typeof t.val!=="string")bad();return t.val;};
 const call=(op,owner,name,desc)=>{const r=take(op).ref;if(!r||!r.owner.endsWith("/"+owner)||r.name!==name||desc!==undefined&&r.desc!==desc)bad();return r;};
 const clazz=(op,owner)=>{if(!take(op).val.endsWith("/"+owner))bad();};
 return {peek,take,num,text,call,clazz,done:()=>i===tokens.length};
}
const rounded=x=>Number(x.toFixed(6));
function animationDefinitions(tokens){
 const r=reader(tokens),result=[];
 while(r.peek()?.op!==177){
  const authoredDuration=rounded(r.num());if(!(authoredDuration>=0&&authoredDuration<=3600))bad();
  const duration=Math.max(.01,authoredDuration);
  r.call(184,"AnimationDefinition$Builder","withLength");let loop=false;
  if(r.peek()?.ref?.name==="looping"){r.call(182,"AnimationDefinition$Builder","looping");loop=true;}
  const channels=[];
  while(r.peek()?.ref?.name!=="build"){
   const part=r.text();r.clazz(187,"AnimationChannel");r.take(89);
   const target=r.take(178).ref;if(!target.owner.endsWith("/AnimationChannel$Targets")||!["ROTATION","POSITION","SCALE"].includes(target.name))bad();
   const count=r.num();if(!Number.isInteger(count)||count<1||count>512)bad();r.clazz(189,"Keyframe");
   const keys=[];
   for(let i=0;i<count;i++){
    r.take(89);if(r.num()!==i)bad();r.clazz(187,"Keyframe");r.take(89);
    let time=rounded(r.num());const vec=[r.num(),r.num(),r.num()];
    if(time<0||time>authoredDuration+.0001)bad();time=Math.min(time,authoredDuration);
    if(keys.length&&time<=keys.at(-1).time)bad();
    r.call(184,"KeyframeAnimations",target.name==="ROTATION"?"degreeVec":target.name==="SCALE"?"scaleVec":"posVec",target.name==="SCALE"?"(DDD)Lorg/joml/Vector3f;":"(FFF)Lorg/joml/Vector3f;");
    const ease=r.take(178).ref;if(!ease.owner.endsWith("/AnimationChannel$Interpolations")||!["LINEAR","CATMULLROM"].includes(ease.name))bad();
    r.call(183,"Keyframe","<init>","(FLorg/joml/Vector3fc;Lnet/minecraft/client/animation/AnimationChannel$Interpolation;)V");r.take(83);
    // Convert Java's Y-down, -Z front coordinates into Tokie's Y-up, +Z front.
    const value=target.name==="ROTATION"?[vec[0],-vec[1],-vec[2]]:target.name==="SCALE"?vec:[vec[0],vec[1],-vec[2]];
    keys.push({time,value,ease:ease.name});
   }
   r.call(183,"AnimationChannel","<init>");r.call(182,"AnimationDefinition$Builder","addAnimation");
   if(channels.some(c=>c.part===part&&c.target===target.name))bad();
   channels.push({part,target:target.name,keys});if(channels.length>128)bad();
  }
  r.call(182,"AnimationDefinition$Builder","build");const field=r.take(179).ref;
  if(!field.desc.endsWith("/AnimationDefinition;")||!channels.length||! /^[A-Z0-9_]{1,100}$/.test(field.name)||result.some(x=>x.name===field.name))bad();
  result.push({name:field.name,duration,loop,channels});if(result.length>64)bad();
 }
 r.take(177);if(!r.done()||!result.length)bad();return result;
}
function channelValue(keys,time){
 if(!keys?.length)return [0,0,0];if(time<=keys[0].time)return keys[0].value;if(time>=keys.at(-1).time)return keys.at(-1).value;
 let i=1;while(keys[i].time<time)i++;
 const a=keys[i-1],b=keys[i],u=(time-a.time)/(b.time-a.time);
 if(b.ease==="LINEAR")return a.value.map((v,k)=>v+(b.value[k]-v)*u);
 const p=keys[Math.max(0,i-2)].value,q=keys[Math.min(keys.length-1,i+1)].value;
 return a.value.map((v,k)=>.5*((2*v)+(-p[k]+b.value[k])*u+(2*p[k]-5*v+4*b.value[k]-q[k])*u*u+(-p[k]+3*v-3*b.value[k]+q[k])*u*u*u));
}
function toMotion(def){
 const parts=[...new Set(def.channels.map(c=>c.part))],plans=parts.map(part=>{
  const rotation=def.channels.find(c=>c.part===part&&c.target==="ROTATION")?.keys,translation=def.channels.find(c=>c.part===part&&c.target==="POSITION")?.keys;
  const scale=def.channels.find(c=>c.part===part&&c.target==="SCALE")?.keys;
  const times=[...new Set([0,def.duration,...(rotation??[]).map(k=>k.time),...(translation??[]).map(k=>k.time),...(scale??[]).map(k=>k.time)])].sort((a,b)=>a-b);
  return {part,rotation,translation,scale,times};
 });
 const total=plans.reduce((n,p)=>n+p.times.length,0);
 if(total>512||plans.some(p=>p.times.length>128)||parts.length>64)bad();
 // Bake the independent channels at all authored times, plus intermediate samples
 // where the existing editable-key budget permits. Linear interpolation between samples.
 let steps=4;while(steps>1&&(plans.reduce((n,p)=>n+1+(p.times.length-1)*steps,0)>512||plans.some(p=>1+(p.times.length-1)*steps>128)))steps--;
 const tracks=plans.map(p=>{const times=p.times.flatMap((time,i)=>i===p.times.length-1?[time]:Array.from({length:steps},(_,j)=>rounded(time+(p.times[i+1]-time)*j/steps)));
  return {part:p.part,keys:[...new Set(times)].map(time=>({time,rotation:channelValue(p.rotation,time).map(rounded),translation:channelValue(p.translation,time).map(rounded),...(p.scale?{scale:channelValue(p.scale,time).map(rounded)}:{}),easing:"linear"}))};
 });
 return {schema:"tokie-entity-animation/1",name:def.name,source:"archive",duration:def.duration,speed:100,loop:def.loop,order:"ZYX",tracks};
}
function readAnimations(bytes){return animationDefinitions(classMethod(bytes,"<clinit>")).map(toMotion);}
function modelDefinition(tokens){
 const r=reader(tokens),parts=[],locals=new Map();
 r.clazz(187,"MeshDefinition");r.take(89);r.call(183,"MeshDefinition","<init>");const mesh=r.take(58).val;
 if(r.take(25).val!==mesh)bad();r.call(182,"MeshDefinition","getRoot");locals.set(r.take(58).val,null);
 while(r.peek()?.op===25&&r.peek().val!==mesh){
  const parentLocal=r.take(25).val;if(!locals.has(parentLocal))bad();const parent=locals.get(parentLocal),name=r.text();
  r.call(184,"CubeListBuilder","create");let uv=[0,0],mirror=false;const cubes=[];
  while(r.peek()?.ref?.name!=="offset"){
   if(r.peek()?.op===184)break;
   if(r.peek()?.ref?.name==="mirror"){r.call(182,"CubeListBuilder","mirror","()Lnet/minecraft/client/model/geom/builders/CubeListBuilder;");mirror=true;continue;}
   // A constant boolean followed by mirror(Z) is distinct from the three pose constants.
   const nums=[];while(r.peek()&&[2,3,4,5,6,7,8,11,12,13,14,15,16,17,18,19,20].includes(r.peek().op)&&typeof r.peek().val==="number")nums.push(r.num());
   const next=r.peek()?.ref?.name;
   if(next==="texOffs"&&nums.length===2){r.call(182,"CubeListBuilder","texOffs");uv=nums;continue;}
   if(nums.length===6&&(next==="addBox"||r.peek()?.op===187)){let inflate=0;
    if(r.peek()?.op===187){r.clazz(187,"CubeDeformation");r.take(89);inflate=r.num();r.call(183,"CubeDeformation","<init>","(F)V");r.call(182,"CubeListBuilder","addBox","(FFFFFFLnet/minecraft/client/model/geom/builders/CubeDeformation;)Lnet/minecraft/client/model/geom/builders/CubeListBuilder;");}else r.call(182,"CubeListBuilder","addBox","(FFFFFF)Lnet/minecraft/client/model/geom/builders/CubeListBuilder;");
    const [x,y,z,w,h,d]=nums;cubes.push({from:[x,-y-h,-z-d],size:[w,h,d],uv:[...uv],mirror,inflate});continue;}
   if(next==="mirror"&&nums.length===1&&[0,1].includes(nums[0])){r.call(182,"CubeListBuilder","mirror");mirror=!!nums[0];continue;}
   if(next==="offset"&&nums.length===3){r.call(184,"PartPose","offset");r.call(182,"PartDefinition","addOrReplaceChild");
    const part={name,...(parent!==null?{parent}:{}),pivot:[nums[0],-nums[1],-nums[2]],cubes};parts.push(part);
    const store=r.take();if(store.op===58)locals.set(store.val,name);else if(store.op!==87)bad();break;
   }bad();
  }
  if(parts.at(-1)?.name!==name||parts.length>64)bad();
 }
 if(r.take(25).val!==mesh)bad();const textureSize=[r.num(),r.num()];r.call(184,"LayerDefinition","create");r.take(176);if(!r.done()||!parts.length)bad();
 return {schema:"tokie-entity-model/1",textureSize,parts};
}
function readModel(bytes){return modelDefinition(classMethod(bytes,"createBodyLayer"));}
return Object.freeze({classMethod,animationDefinitions,modelDefinition,toMotion,readAnimations,readModel,channelValue});
})();
if(typeof module!=="undefined"&&module.exports)module.exports=TokieMinecraftJava;
