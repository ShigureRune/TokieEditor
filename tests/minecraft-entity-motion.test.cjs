const test=require("node:test"),assert=require("node:assert/strict"),model=require("../engine/tokie-model-preview.js"),mc=require("../engine/minecraft-ui-importer.js");
const key=(time,angle,easing="linear")=>({time,rotation:[angle,0,0],translation:[angle/10,0,0],easing});
const sample=(m,t)=>model.sampleEntityMotion(m,t)[0];
test("keyframe editing, interpolation, loop and speed",()=>{
 let m=model.newEntityMotion(2);m=model.editEntityMotion(m,"head",key(0,0));m=model.editEntityMotion(m,"head",key(2,100));assert.equal(sample(m,1).rotation[0],50);assert.equal(sample(m,1).translation[0],5);assert.equal(sample(m,3).rotation[0],50);
 assert.equal(sample({...m,speed:200,loop:false},2).rotation[0],100);assert.equal(sample({...m,speed:0},2).rotation[0],0);
 m=model.editEntityMotion(m,"head",key(0,0,"hold"));assert.equal(sample(m,1).rotation[0],0);
 m=model.editEntityMotion(m,"head",key(0,0,"smooth"));assert.equal(sample(m,.5).rotation[0],15.625);
 assert.equal(model.editEntityMotion(m,"head",{time:2},true).tracks[0].keys.length,1);
});
test("archive mode requires conversion; reject unknown parts and malformed keys",()=>{
 let m=model.editEntityMotion(model.newEntityMotion(1),"head",key(0,0));assert.throws(()=>model.entityMotionForParts(m,["body"]));assert.throws(()=>model.editEntityMotion({...m,source:"archive"},"head",key(1,1)));assert.throws(()=>model.editEntityMotion(m,"head",key(2,0)));assert.throws(()=>model.editEntityMotion(m,"head",key(1,721)));
 assert.equal(model.entityMotionForParts(m,["head"]).tracks[0].part,"head");
});
test("archive path opt-in and JSON extraction",async()=>{
 const raw=Buffer.from(JSON.stringify(model.newEntityMotion(1))),name=Buffer.from("assets/minecraft/animations/entity/demo/walk.json"),crc=mc.crc32(raw),l=Buffer.alloc(30),c=Buffer.alloc(46),e=Buffer.alloc(22);
 l.writeUInt32LE(0x04034b50);l.writeUInt32LE(crc,14);l.writeUInt32LE(raw.length,18);l.writeUInt32LE(raw.length,22);l.writeUInt16LE(name.length,26);
 c.writeUInt32LE(0x02014b50);c.writeUInt32LE(crc,16);c.writeUInt32LE(raw.length,20);c.writeUInt32LE(raw.length,24);c.writeUInt16LE(name.length,28);
 e.writeUInt32LE(0x06054b50);e.writeUInt16LE(1,8);e.writeUInt16LE(1,10);e.writeUInt32LE(c.length+name.length,12);e.writeUInt32LE(l.length+name.length+raw.length,16);
 const b=Buffer.concat([l,name,raw,c,name,e]),buffer=b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength);
 assert.deepEqual(mc.index(buffer),[]);const rows=mc.entityMotionRows(buffer);assert.equal(rows.length,1);assert.deepEqual(await mc.readEntityMotion(buffer,rows[0]),model.newEntityMotion(1));
});

test("interpolated entity frame participates in the render cache key and fixed timeline handoff",()=>{
 const renderer=require("fs").readFileSync(require("path").join(__dirname,"../engine/tokie-model-preview.js"),"utf8"),html=require("fs").readFileSync(require("path").join(__dirname,"../index.html"),"utf8");assert.ok(renderer.includes("row.entityMotion??null,animation,row.shatter"));assert.ok(html.includes("entityMotion:c.workspaceEffects?.minecraftEntityMotion,start:c.start"));assert.ok(html.includes("timelineTime:position,rasterSize:raster"));assert.ok(html.includes("Object.keys(c.workspaceEffects||{}).some(k=>![\"minecraftEntityPose\",\"minecraftEntityMotion\"].includes(k))"));
});
