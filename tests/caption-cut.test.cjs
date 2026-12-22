const test=require("node:test"),assert=require("node:assert/strict");
const cut=require("../engine/tokie-caption-cut.js"),materials=require("../engine/tokie-materials.js");
const three=import("../engine/vendor/three-r170/build/three.module.min.js");

test("caption cut clips all local axes and produces outward-facing caps",async()=>{
 const T=await three;
 for(const axis of ["x","y","z"])for(const invert of [false,true]){
  const source=new T.BoxGeometry(10,10,10),result=cut.cut(T,source,{axis,position:20,invert});
  const p=result.getAttribute("position"),n=result.getAttribute("normal"),k={x:0,y:1,z:2}[axis],sign=invert?-1:1,plane=sign;
  assert.ok(p.count>0);
  for(let i=0;i<p.count;i++)assert.ok(sign*(p.getComponent(i,k)-plane)<1e-5);
  const cap=result.groups.at(-1);assert.equal(cap.materialIndex,0);assert.ok(cap.count>0);
  for(let i=cap.start;i<cap.start+cap.count;i++){
   assert.ok(Math.abs(p.getComponent(i,k)-plane)<1e-5);
   assert.equal(n.getComponent(i,k),sign);
  }
  assert.equal(source.getAttribute("position").count,24);
  result.dispose();source.dispose();
 }
});

test("cut preserves holes, including planes through existing mesh edges",async()=>{
 const T=await three,source=new T.TorusGeometry(10,3,12,48),result=cut.cut(T,source,{axis:"z",position:0});
 const cap=result.groups.at(-1),p=result.getAttribute("position");
 assert.ok(cap.count>0);
 const origin=new T.Vector3(0,0,0),tri=new T.Triangle();
 for(let i=cap.start;i<cap.start+cap.count;i+=3){
  tri.a.fromBufferAttribute(p,i);tri.b.fromBufferAttribute(p,i+1);tri.c.fromBufferAttribute(p,i+2);
  assert.equal(tri.containsPoint(origin),false);
 }
 for(const axis of ["x","y"])assert.doesNotThrow(()=>cut.cut(T,source,{axis,position:0}));
});

test("endpoints, validation and material commands are compatible",async()=>{
 const T=await three,g=new T.BoxGeometry();
 assert.equal(cut.cut(T,g,{position:-100}).getAttribute("position").count,0);
 assert.equal(cut.cut(T,g,{position:100}).index.count,g.index.count);
 assert.throws(()=>cut.cut(T,g,{axis:"w"}));
 assert.throws(()=>cut.cut(T,g,{position:101}));
 assert.equal(materials.normalize({}).captionCutEnabled,false);
 const m=materials.commandMaterial({preset:"gold",captionCutEnabled:true,captionCutAxis:"z",captionCutPosition:12.5},"text");
 assert.equal(m.captionCutAxis,"z");assert.equal(m.captionCutPosition,12.5);
 assert.equal(materials.commandValue("captionCutEnabled","true"),true);
 assert.throws(()=>materials.commandMaterial({captionCutEnabled:true},"image"));
 assert.throws(()=>materials.commandMaterial({captionCutAxis:"w"},"text"));
 assert.equal(materials.shapeControlVisible("captionCutEnabled","v5"),false);
});
