const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path");
const host=require("../engine/tokie-minecraft-host.js"),plugins=require("../engine/tokie-plugins.js"),commands=require("../engine/tokie-commands.js");
test("host refuses unknown archive before any source is extracted",async()=>{
 const buf=new Uint8Array(64).buffer;
 assert.equal(await host.inspect(buf,{zipManifest(){throw Error("unexpected extraction");}},commands),null);
 await assert.rejects(host.inspect(new Uint8Array(5).buffer,plugins,commands));
 assert.equal(host.supports("0.15.0"),true);assert.equal(host.supports("0.15.1"),false);
});
test("host actual release archive validates pinned bytes and rejects one-byte mutation",{skip:!process.env.TOKIE_TEST_MINECRAFT_PLUGIN_ZIP},async()=>{
 const b=fs.readFileSync(process.env.TOKIE_TEST_MINECRAFT_PLUGIN_ZIP),buf=b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength);
 const result=await host.inspect(buf,plugins,commands);assert.equal(result.manifest.version,"0.15.1");assert.equal(result.code.length,3);
 const tampered=buf.slice(0);new Uint8Array(tampered)[12]^=1;assert.equal(await host.inspect(tampered,plugins,commands),null);
});
test("host wiring keeps all existing editor source inline and gates package execution",()=>{
 const h=fs.readFileSync(path.join(__dirname,"../index.html"),"utf8");
 assert.ok(h.includes("TokieMinecraftHost.boot(TokiePlugins,TokieCommands).then(startTokieEditor)"));
 assert.ok(h.includes("TokieMinecraftHost.stage(bytes)"));assert.ok(h.includes("TokieMinecraftHost.supports(minimum)"));
 assert.ok(h.includes("TokieMinecraftHost.reset()"));assert.ok(h.includes('d.addEventListener("drop"'));
});
