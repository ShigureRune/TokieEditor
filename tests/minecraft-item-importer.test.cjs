const test=require("node:test"),assert=require("node:assert/strict"),mc=require("../engine/minecraft-ui-importer.js");
test("item parent resolution excludes blockstates and block paths",async()=>{
 const path="assets/minecraft/items/demo.json",files=new Map([[path,{model:{type:"minecraft:model",model:"minecraft:item/demo"}}],["assets/minecraft/models/item/demo.json",{parent:"minecraft:item/handheld",textures:{layer0:"minecraft:item/demo"}}],["assets/minecraft/models/item/handheld.json",{parent:"minecraft:item/generated"}],["assets/minecraft/models/item/generated.json",{parent:"builtin/generated"}]]);
 const read=async(p,optional)=>{if(files.has(p))return files.get(p);if(optional)return null;throw Error("missing");};
 assert.deepEqual(await mc.itemLayers(path,read),["assets/minecraft/textures/item/demo.png"]);
 files.set(path.replace("/items/","/blockstates/"),{});await assert.rejects(mc.itemLayers(path,read));assert.equal(mc.itemCandidates([...files.keys()].map(path=>({path}))).length,0);
 files.delete(path.replace("/items/","/blockstates/"));files.get(path).model.model="minecraft:block/demo";await assert.rejects(mc.itemLayers(path,read));
});
test("pixel geometry removes internal faces and generates self-contained GLB",()=>{
 const mesh=mc.itemMesh(2,1,new Uint8Array([255,0,0,255,0,255,0,255]));assert.equal(mesh.position.length/3,60);
 for(let n=0;n<mesh.position.length;n+=9){const p=mesh.position,a=[0,1,2].map(k=>p[n+3+k]-p[n+k]),b=[0,1,2].map(k=>p[n+6+k]-p[n+k]),cross=[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];assert.ok(cross.reduce((s,v,k)=>s+v*mesh.normal[n+k],0)>0);}
 const glb=mc.itemGLB(mesh),v=new DataView(glb),j=JSON.parse(new TextDecoder().decode(new Uint8Array(glb,20,v.getUint32(12,true))));assert.equal(v.getUint32(0,true),0x46546c67);assert.equal(v.getUint32(8,true),glb.byteLength);assert.equal(j.accessors[0].count,60);assert.equal(j.buffers[0].uri,undefined);assert.throws(()=>mc.itemMesh(1,1,new Uint8Array(4)));
});
