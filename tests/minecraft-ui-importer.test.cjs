const test=require("node:test"),assert=require("node:assert/strict");
const mc=require("../engine/minecraft-ui-importer.js"),plugins=require("../engine/tokie-plugins.js"),api=require("../engine/tokie-commands.js"),manifest=require("../plugins/minecraft-ui-importer.json");
const zlib=require("node:zlib");
function archive(path,method=0){
 const name=Buffer.from(path),png=Buffer.alloc(33);Buffer.from([137,80,78,71,13,10,26,10]).copy(png);png.writeUInt32BE(13,8);png.write("IHDR",12);png.writeUInt32BE(1,16);png.writeUInt32BE(1,20);
 const packed=method===8?zlib.deflateRawSync(png):png,crc=mc.crc32(png);
 const l=Buffer.alloc(30);l.writeUInt32LE(0x04034b50);l.writeUInt16LE(method,8);l.writeUInt32LE(crc,14);l.writeUInt32LE(packed.length,18);l.writeUInt32LE(png.length,22);l.writeUInt16LE(name.length,26);
 const c=Buffer.alloc(46);c.writeUInt32LE(0x02014b50);c.writeUInt16LE(method,10);c.writeUInt32LE(crc,16);c.writeUInt32LE(packed.length,20);c.writeUInt32LE(png.length,24);c.writeUInt16LE(name.length,28);
 const e=Buffer.alloc(22);e.writeUInt32LE(0x06054b50);e.writeUInt16LE(1,8);e.writeUInt16LE(1,10);e.writeUInt32LE(c.length+name.length,12);e.writeUInt32LE(l.length+name.length+packed.length,16);
 const b=Buffer.concat([l,name,packed,c,name,e]);return b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength);
}
test("manifest permits only explicitly allowlisted built-in",()=>{assert.deepEqual(plugins.normalize(manifest,api),manifest);for(const patch of [{builtin:"other"},{id:"other"},{commands:["/set @s opacity 50"]},{script:"evil"}])assert.throws(()=>plugins.normalize({...manifest,...patch},api));});
test("indexes old and modern GUI paths, excludes other entries and traversal",async()=>{for(const path of ["assets/minecraft/textures/gui/icons.png","assets/minecraft/textures/gui/sprites/hud/hotbar.png"]){const b=archive(path),rows=mc.index(b);assert.equal(rows.length,1);assert.equal(rows[0].path,path);assert.equal((await mc.extract(b,rows[0])).length,33);}for(const path of ["assets/minecraft/textures/item/apple.png","assets/minecraft/textures/gui/../bad.png","Test.class"])assert.deepEqual(mc.index(archive(path)),[]);});
test("corrupt data rejects",async()=>{const b=archive("assets/minecraft/textures/gui/icons.png"),r=mc.index(b)[0];new Uint8Array(b)[30+r.path.length+5]^=1;await assert.rejects(mc.extract(b,r));assert.throws(()=>mc.index(new ArrayBuffer(10)));});
test("deflate extraction where supported",async t=>{try{new DecompressionStream("deflate-raw");}catch{return t.skip("runtime lacks deflate-raw");}const b=archive("assets/minecraft/textures/gui/icons.png",8);assert.equal((await mc.extract(b,mc.index(b)[0])).length,33);});
