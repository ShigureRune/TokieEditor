const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path");
const {meshShatterPose,buildMeshShatter}=require("../engine/tokie-model-preview.js");
const p={count:64,duration:2,spread:470,gravity:300,spin:240,hold:15,seed:1};
test("mesh shatter pose is deterministic, holds, disperses and fades",()=>{const a=meshShatterPose(p,0,[.2,.1,.3],0);assert.equal(a.active,false);assert.equal(a.opacity,1);assert.ok(a.translation.every(x=>x===0));const b=meshShatterPose(p,1,[.2,.1,.3],0);assert.deepEqual(b,meshShatterPose(p,1,[.2,.1,.3],0));assert.notDeepEqual(b,meshShatterPose(p,1,[.2,.1,.3],1));assert.equal(meshShatterPose(p,2,[.2,.1,.3],0).opacity,0);});
const three=async()=>{const source=fs.readFileSync(path.join(__dirname,"../engine/vendor/three-r170/build/three.module.min.js"),"utf8");return import("data:text/javascript;base64,"+Buffer.from(source).toString("base64"));};
function volume(T,g){const a=g.attributes.position,i=g.index;let v=0;for(let k=0;k<i.count;k+=3){const [x,y,z]=[0,1,2].map(j=>new T.Vector3().fromBufferAttribute(a,i.getX(k+j)));v+=x.dot(y.cross(z))/6;}return v;}
function verify(T,geometry,material,count,seed=19){
 const pivot=new T.Group(),model=new T.Mesh(geometry,material);pivot.add(model);
 const initial=geometry.index.count,expected=volume(T,geometry),effect=buildMeshShatter(T,pivot,model,count,seed);
 assert.ok(effect&&effect.fragments.length>1,"solid fracture should succeed");
 const meshes=effect.fragments.flatMap(f=>f.meshes.map(x=>x.mesh));
 assert.ok(meshes.every(x=>x.material===material));assert.ok(meshes.some(x=>x.geometry.userData.fractureCapTriangles>0));
 const sum=meshes.reduce((s,x)=>s+volume(T,x.geometry),0);
 assert.ok(Math.abs(sum-expected)<Math.abs(expected)*.001,[sum,expected]);
 assert.ok(meshes.every(x=>volume(T,x.geometry)>0));
 assert.equal(geometry.index.count,initial);
 effect.update(p,1);effect.dispose();assert.equal(pivot.children.length,1);return meshes.length;
}
test("Plane slicing splits and caps a solid box without losing volume or materials",async()=>{const T=await three(),g=new T.BoxGeometry(8,8,8,3,3,3),mat=new T.MeshBasicMaterial();try{assert.ok(verify(T,g,mat,64)>10);}finally{g.dispose();mat.dispose();}});
test("Plane slicing preserves the volume of a V6 glyph with a hole",async()=>{const T=await three(),v6=require("../engine/tokie-caption3d-v6.js"),rect=(x,y,X,Y)=>[{x,y},{x:X,y},{x:X,y:Y},{x,y:Y}],doc=v6.makeOutline([rect(-10,-8,10,8),rect(-3,-3,3,3)]),g=v6.flatGeometry(T,doc,4),mat=[new T.MeshBasicMaterial(),new T.MeshBasicMaterial()];try{verify(T,g,mat,24);}finally{g.dispose();mat.forEach(x=>x.dispose());}});

test("Plane slicing caps a bevelled disconnected V6 outline across multiple seeds",async()=>{const T=await three(),v6=require("../engine/tokie-caption3d-v6.js"),w=60,h=36,mask=Uint8Array.from({length:w*h},(_,i)=>{const x=i%w,y=Math.floor(i/w);return ((x>3&&x<25&&y>3&&y<30&&!(x>9&&x<18&&y>10&&y<22))||(x>30&&x<56&&((y>3&&y<8)||(y>14&&y<20)||(y>25&&y<32)||x>39&&x<44&&y>4&&y<30)))?255:0;});const g=v6.flatGeometry(T,v6.maskOutline(mask,w,h,2,0,0),8,{bevelEnabled:true,bevelSize:1,bevelThickness:1,bevelSegments:1}),mat=Array.from({length:3},()=>new T.MeshBasicMaterial());try{assert.equal(g.userData.v6.bevelApplied,true);for(const seed of [1,19,42])verify(T,g,mat,64,seed);}finally{g.dispose();mat.forEach(x=>x.dispose());}});
test("unsupported open plane falls back without mutating the scene",async()=>{const T=await three(),g=new T.PlaneGeometry(8,8),mat=new T.MeshBasicMaterial(),model=new T.Mesh(g,mat),pivot=new T.Group();pivot.add(model);try{assert.equal(buildMeshShatter(T,pivot,model,16,1),null);assert.equal(pivot.children.length,1);assert.equal(model.visible,true);}finally{g.dispose();mat.dispose();}});

test("recursive cuts recover complex V6 shapes that failed all-cell fracture",async()=>{const T=await three(),v6=require("../engine/tokie-caption3d-v6.js"),n=8,w=36*n+4,h=40,mask=Uint8Array.from({length:w*h},(_,i)=>{const x=(i%w-2)%36,y=Math.floor(i/w);if(i%w<2||i%w>=w-2||x<2||x>31||y<3||y>36)return 0;return ((x>2&&x<6)||(x>26&&x<31)||(y%9>=3&&y%9<=5)||((x+y)%17<3&&y>5&&y<32))?255:0;});const g=v6.flatGeometry(T,v6.maskOutline(mask,w,h,1,0,0),16,{bevelEnabled:true,bevelSize:1.5,bevelThickness:1.5,bevelSegments:1}),mat=Array.from({length:3},()=>new T.MeshBasicMaterial());try{assert.ok(verify(T,g,mat,64,1)>8);assert.ok(verify(T,g,mat,125,1)>8);}finally{g.dispose();mat.forEach(x=>x.dispose());}});
