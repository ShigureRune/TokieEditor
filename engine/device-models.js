(function(root,factory){
 const api=factory();
 if(typeof module==="object"&&module.exports)module.exports=api;
 else root.TokieDeviceModels=api;
})(typeof globalThis!=="undefined"?globalThis:this,function(){
 "use strict";
 const kinds=Object.freeze(["camera","microphone","speaker","screen","point","area","spot","directional","mirrorBall"]);
 const colors=Object.freeze({body:0x343c49,edge:0x171d26,metal:0x8795a5,glass:0x34738c,accent:0x62b7cf,cone:0x535d6b});
 function supported(kind){return kinds.includes(kind);}
 function kindFor(item){
  if(item?.kind!=="light")return item?.kind;
  const light=item.light;
  if(light?.lightType==="directional"&&["sun","moon"].includes(light.props?.directionalMode))return null;
  return light?.lightType;
 }
 function parts(kind,aspect=16/9){
  if(!supported(kind))return [];
  const out=[];
  const add=(shape,role,position,size,rotation=[0,0,0])=>out.push({shape,role,position,size,rotation});
  const box=(r,x,y,z,a,b,c)=>add("box",r,[x,y,z],[a,b,c]);
  const cyl=(r,x,y,z,d,h,axis="y")=>add("cylinder",r,[x,y,z],[d,h,d],axis==="z"?[Math.PI/2,0,0]:axis==="x"?[0,0,Math.PI/2]:[0,0,0]);
  const ring=(r,x,y,z,d,axis="z")=>add("ring",r,[x,y,z],[d,d,d],axis==="y"?[Math.PI/2,0,0]:[0,0,0]);
  if(kind==="camera"){
   box("body",0,0,0,120,76,62);box("edge",0,38,0,55,18,42);
   cyl("edge",0,0,40,62,24,"z");cyl("metal",0,0,53,52,8,"z");
   cyl("glass",0,0,58,43,4,"z");ring("accent",0,0,60,34);
   box("metal",42,40,-12,18,5,15);
  }else if(kind==="microphone"){
   cyl("edge",0,-62,0,65,10);cyl("metal",0,-38,0,10,42);
   box("body",-24,-1,0,7,42,9);box("body",24,-1,0,7,42,9);
   box("body",0,-22,0,48,7,9);cyl("metal",0,8,0,33,60);
   cyl("edge",0,35,0,36,12);
   for(let i=0;i<4;i++)ring("body",0,13+i*7,0,34,"y");
  }else if(kind==="speaker"){
   box("body",0,0,0,82,128,60);box("edge",0,0,31,76,120,5);
   for(const [y,d] of [[-26,49],[32,25]]){
    cyl("metal",0,y,35,d,5,"z");cyl("cone",0,y,39,d*.78,5,"z");
    cyl("edge",0,y,43,d*.34,4,"z");
   }
  }else if(kind==="screen"){
   const a=Math.max(1/16384,Math.min(16384,Number(aspect)||1));
   const w=a>=1?256:256*a,h=a>=1?256/a:256,t=Math.max(.05,Math.min(w,h)*.025);
   box("edge",0,h/2,0,w+2*t,t,t);box("edge",0,-h/2,0,w+2*t,t,t);
   box("body",-w/2,0,0,t,h,t);box("body",w/2,0,0,t,h,t);
  }else if(kind==="point"){
   cyl("metal",0,-40,0,42,20);add("sphere","glass",[0,0,0],[68,68,68]);
   ring("body",0,0,0,69,"y");
  }else if(kind==="mirrorBall"){
   add("sphere","metal",[0,0,0],[94,94,94]);
   for(const y of [-30,-15,0,15,30])ring("body",0,y,0,2*Math.sqrt(47*47-y*y),"y");
   cyl("edge",0,49,0,15,9);
  }else if(kind==="area"){
   box("body",0,0,0,120,80,15);box("glass",0,0,9,108,68,4);
   box("metal",0,-46,0,15,18,12);
  }else{
   cyl("body",0,0,0,50,55,"z");cyl("metal",0,0,29,45,8,"z");
   cyl("glass",0,0,34,37,4,"z");box("edge",0,-31,0,44,9,32);
   if(kind==="directional")box("accent",0,0,37,5,22,2);
  }
  return out;
 }
 function build(T,key){
  const [kind,aspect]=JSON.parse(key);
  if(!supported(kind))throw Error("未対応の初期モデルです。");
  const model=new T.Group(),geometries=[],materials={};
  for(const [role,color] of Object.entries(colors))materials[role]=new T.MeshStandardMaterial({color,roughness:role==="glass"?.19:.58,metalness:role==="metal"?.65:role==="glass"?.32:.12});
  const shapes={box:()=>new T.BoxGeometry(1,1,1),cylinder:()=>new T.CylinderGeometry(.5,.5,1,24),sphere:()=>new T.SphereGeometry(.5,24,16),ring:()=>new T.TorusGeometry(.5,.025,6,32)};
  for(const p of parts(kind,aspect)){
   const geometry=shapes[p.shape]();geometries.push(geometry);
   const mesh=new T.Mesh(geometry,materials[p.role]);mesh.position.set(...p.position);mesh.rotation.set(...p.rotation);mesh.scale.set(...p.size);model.add(mesh);
  }
  const bounds=new T.Box3().setFromObject(model);
  return {T,model,min:bounds.min.toArray(),max:bounds.max.toArray(),projectSized3D:true,dispose(){geometries.forEach(g=>g.dispose());Object.values(materials).forEach(m=>m.dispose());}};
 }
 return Object.freeze({kinds,supported,kindFor,parts,build});
});
