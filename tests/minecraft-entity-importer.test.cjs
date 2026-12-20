const test=require("node:test"),assert=require("node:assert/strict"),mc=require("../engine/minecraft-ui-importer.js");
const creeper="assets/minecraft/textures/entity/creeper/creeper.png";
function png(w,h){const b=Buffer.alloc(33);Buffer.from([137,80,78,71,13,10,26,10]).copy(b);b.writeUInt32BE(13,8);b.write("IHDR",12);b.writeUInt32BE(w,16);b.writeUInt32BE(h,20);return b;}
function archive(path,raw){
 const name=Buffer.from(path),crc=mc.crc32(raw),l=Buffer.alloc(30),c=Buffer.alloc(46),e=Buffer.alloc(22);
 l.writeUInt32LE(0x04034b50);l.writeUInt32LE(crc,14);l.writeUInt32LE(raw.length,18);l.writeUInt32LE(raw.length,22);l.writeUInt16LE(name.length,26);
 c.writeUInt32LE(0x02014b50);c.writeUInt32LE(crc,16);c.writeUInt32LE(raw.length,20);c.writeUInt32LE(raw.length,24);c.writeUInt16LE(name.length,28);
 e.writeUInt32LE(0x06054b50);e.writeUInt16LE(1,8);e.writeUInt16LE(1,10);e.writeUInt32LE(c.length+name.length,12);e.writeUInt32LE(l.length+name.length+raw.length,16);
 const b=Buffer.concat([l,name,raw,c,name,e]);return b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength);
}
test("entity archive paths require explicit opt-in; model JSON is data only",async()=>{
 const b=archive(creeper,png(64,32));assert.deepEqual(mc.index(b),[]);const rows=mc.index(b,false,false,true);assert.equal(rows.length,1);assert.equal((await mc.extract(b,rows[0])).length,33);
 const p=mc.entityModelPathFor(creeper),data=Buffer.from(JSON.stringify(mc.entityPreset(creeper))),a=archive(p,data);assert.deepEqual(mc.index(a),[]);assert.deepEqual(Buffer.from(await mc.extract(a,mc.index(a,false,false,true)[0])),data);
 assert.throws(()=>mc.entityModelPathFor("assets/minecraft/textures/entity/../bad.png"));
});
test("presets, shared atlas, named nodes and valid outward cube geometry",()=>{
 const model=mc.entityModel(mc.entityPreset(creeper));assert.equal(model.parts.length,6);
 for(const p of model.parts)for(const c of p.cubes){const g=mc.entityCube(c,model.textureSize);assert.equal(g.position.length,108);assert.ok(g.uv.every(x=>x>=0&&x<=1));for(let i=0;i<g.position.length;i+=9){const a=[0,1,2].map(k=>g.position[i+3+k]-g.position[i+k]),b=[0,1,2].map(k=>g.position[i+6+k]-g.position[i+k]),cross=[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];assert.ok(cross.reduce((s,x,k)=>s+x*g.normal[i+k],0)>0);}}
 const glb=mc.entityGLB(model,png(64,32)),v=new DataView(glb),j=JSON.parse(new TextDecoder().decode(new Uint8Array(glb,20,v.getUint32(12,true))));
 assert.equal(v.getUint32(0,true),0x46546c67);assert.equal(v.getUint32(8,true),glb.byteLength);assert.equal(j.nodes.length,6);assert.equal(j.images.length,1);assert.equal(j.samplers[0].magFilter,9728);assert.equal(j.meshes.length,6);
 assert.equal(mc.entityModel(mc.entityPreset("assets/minecraft/textures/entity/zombie/zombie.png")).parts.length,6);
 assert.equal(mc.entityPreset("assets/minecraft/textures/entity/unknown.png"),null);
 assert.throws(()=>mc.entityGLB(model,png(64,64)));
});
test("custom hierarchy, rotations and invalid data",()=>{
 const m=mc.entityPreset(creeper);m.parts[1].parent="head";m.parts[1].rotation=[0,90,0];
 const glb=mc.entityGLB(m,png(128,64)),v=new DataView(glb),j=JSON.parse(new TextDecoder().decode(new Uint8Array(glb,20,v.getUint32(12,true))));assert.deepEqual(j.nodes[0].children,[1]);assert.ok(Math.abs(j.nodes[1].rotation[1]-Math.SQRT1_2)<1e-8);
 m.parts[0].parent="body";assert.throws(()=>mc.entityModel(m));delete m.parts[0].parent;m.parts[0].cubes[0].uv=[64,32];assert.throws(()=>mc.entityModel(m));
});
