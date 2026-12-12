const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path");
const {meshShatterPose,buildMeshShatter}=require("../engine/tokie-model-preview.js");
const p={count:64,duration:2,spread:470,gravity:300,spin:240,hold:15,seed:1};
test("mesh shatter pose is deterministic, holds, disperses and fades",()=>{const a=meshShatterPose(p,0,[.2,.1,.3],0);assert.equal(a.active,false);assert.equal(a.opacity,1);assert.ok(a.translation.every(x=>x===0));const b=meshShatterPose(p,1,[.2,.1,.3],0);assert.deepEqual(b,meshShatterPose(p,1,[.2,.1,.3],0));assert.notDeepEqual(b,meshShatterPose(p,1,[.2,.1,.3],1));assert.equal(meshShatterPose(p,2,[.2,.1,.3],0).opacity,0);});
const three=async()=>{const source=fs.readFileSync(path.join(__dirname,"../engine/vendor/three-r170/build/three.module.min.js"),"utf8");return import("data:text/javascript;base64,"+Buffer.from(source).toString("base64"));};
function volume(T,g){const a=g.attributes.position,i=g.index;let v=0;for(let k=0;k<i.count;k+=3){const [x,y,z]=[0,1,2].map(j=>new T.Vector3().fromBufferAttribute(a,i.getX(k+j)));v+=x.dot(y.cross(z))/6;}return v;}
function verify(T,geometry,material,count){
 const pivot=new T.Group(),model=new T.Mesh(geometry,material);pivot.add(model);
 const initial=geometry.index.count,expected=volume(T,geometry),effect=buildMeshShatter(T,pivot,model,count,19);
 assert.ok(effect&&effect.fragments.length>1,"solid fracture should succeed");
 const meshes=effect.fragments.flatMap(f=>f.meshes.map(x=>x.mesh));
 assert.ok(meshes.every(x=>x.material===material));assert.ok(meshes.some(x=>x.geometry.userData.fractureCapTriangles>0));
 const sum=meshes.reduce((s,x)=>s+volume(T,x.geometry),0);
 assert.ok(Math.abs(sum-expected)<Math.abs(expected)*.001,[sum,expected]);
 assert.ok(meshes.every(x=>volume(T,x.geometry)>0));
 assert.equal(geometry.index.count,initial);
 effect.update(p,1);effect.dispose();assert.equal(pivot.children.length,1);return meshes.length;
}
test("Voronoi splits and caps a solid box without losing volume or materials",async()=>{const T=await three(),g=new T.BoxGeometry(8,8,8,3,3,3),mat=new T.MeshBasicMaterial();try{assert.ok(verify(T,g,mat,64)>10);}finally{g.dispose();mat.dispose();}});
test("Voronoi preserves the volume of a V6 glyph with a hole",async()=>{const T=await three(),v6=require("../engine/tokie-caption3d-v6.js"),rect=(x,y,X,Y)=>[{x,y},{x:X,y},{x:X,y:Y},{x,y:Y}],doc=v6.makeOutline([rect(-10,-8,10,8),rect(-3,-3,3,3)]),g=v6.flatGeometry(T,doc,4),mat=[new T.MeshBasicMaterial(),new T.MeshBasicMaterial()];try{verify(T,g,mat,24);}finally{g.dispose();mat.forEach(x=>x.dispose());}});
