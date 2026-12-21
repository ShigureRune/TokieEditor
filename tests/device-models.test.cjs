const {test}=require("node:test");
const assert=require("node:assert/strict");
const models=require("../engine/device-models.js");

test("each supported device has independent finite geometry",()=>{
 for(const kind of models.kinds){
  const parts=models.parts(kind);
  assert.ok(parts.length>0,kind);
  for(const p of parts){
   assert.ok(["box","cylinder","sphere","ring"].includes(p.shape));
   assert.ok(p.position.every(Number.isFinite));
   assert.ok(p.rotation.every(Number.isFinite));
   assert.ok(p.size.every(v=>Number.isFinite(v)&&v>0));
  }
  parts[0].position[0]=999;
  assert.notEqual(models.parts(kind)[0].position[0],999);
 }
 assert.deepEqual(models.parts("fog"),[]);
 assert.equal(models.kindFor({kind:"light",light:{lightType:"spot"}}),"spot");
});
test("screen frame follows aspect ratio",()=>{
 const width=p=>Math.abs(p[0].size[0]),height=p=>Math.abs(p[2].size[1]);
 const wide=models.parts("screen",16/9),square=models.parts("screen",1);
 assert.ok(width(wide)/height(wide)>width(square)/height(square));
});
