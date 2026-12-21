const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path");
const api=require("../engine/tokie-commands.js"),plugins=require("../engine/tokie-plugins.js");
const def={schema:"tokie-plugin/1",id:"soft-opacity",name:"半透明",version:"1.0.0",description:"test",commands:["/set @s opacity 50"]};
const storage=()=>{const m=new Map();return {getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,v)};};
test("manifest and install command accept declarative selected-item edits only",()=>{
 const raw=JSON.stringify(def);assert.deepEqual(api.parse("/plugininstall\n"+raw),{name:"plugininstall",args:[raw]});
 assert.deepEqual(plugins.parse(raw,api),def);
 for(const commands of [["/save"],["/set #12 opacity 50"],["/batch \"/set @s opacity 50\""],["/set @s __proto__ x"],["/set @s opacity 50\n/seek 0"]])assert.throws(()=>plugins.normalize({...def,commands},api));
 assert.throws(()=>plugins.normalize({...def,script:"alert(1)"},api));assert.throws(()=>plugins.parse("x".repeat(65537),api));
});
test("registry persists disabled by default, resolves selected id, and rejects duplicates",()=>{
 const s=storage(),r=plugins.registry(s,api),items=[{id:12,kind:"image"},{id:15,kind:"text"}];r.install(def);
 assert.equal(r.get(def.id).enabled,false);assert.throws(()=>r.compile(def.id,items,12,3600));assert.throws(()=>r.install(def));
 r.enable(def.id,true);
 const loaded=plugins.registry(s,api);assert.deepEqual(JSON.parse(loaded.compile(def.id,items,15,3600)),[{match:{id:15},set:{props:{opacity:50}}}]);
 assert.throws(()=>loaded.compile(def.id,items,null,3600));loaded.enable(def.id,false);assert.throws(()=>loaded.compile(def.id,items,12,3600));loaded.remove(def.id);assert.deepEqual(r.list(),[]);
});
test("corrupted storage fails closed and registry limits apply",()=>{
 const s=storage(),r=plugins.registry(s,api);s.setItem(plugins.storageKey,"{}");assert.throws(()=>r.list());assert.throws(()=>r.install(def));s.setItem(plugins.storageKey,"[]");
 for(let i=0;i<32;i++)r.install({...def,id:"p"+i});assert.throws(()=>r.install(def));
});
test("dispatch requires confirmation and uses preview or existing edit engine",()=>{
 const html=fs.readFileSync(path.join(__dirname,"../index.html"),"utf8");
 const source=html.slice(html.indexOf("function runTokiePlugin("),html.indexOf("function runTokieCommand("));
 const s=storage(),outputs=[],edits=[],previews=[];let consent=false;
 const run=new Function("TokiePlugins","TokieCommands","localStorage","confirm","editorCommandConsole","tokieCommandItems","selected","maxTime","tokiePreviewEdit","applyCodeText",source+";return runTokiePlugin;")(plugins,api,s,()=>consent,{result:(cmd,data)=>outputs.push(data)},()=>[{id:12}],12,3600,j=>{previews.push(j);return {applied:false}},(j,ask)=>{edits.push({j,ask});return true;});
 assert.equal(run("plugininstall",[JSON.stringify(def)],""),false);consent=true;run("plugininstall",[JSON.stringify(def)],"");
 assert.throws(()=>run("plugin",["run",def.id],""));consent=false;assert.equal(run("plugin",["enable",def.id],""),false);
 consent=true;run("plugin",["enable",def.id],"");run("plugin",["preview",def.id],"");assert.equal(previews.length,1);assert.equal(edits.length,0);
 run("plugin",["run",def.id],"");assert.equal(edits[0].ask,true);assert.equal(edits[0].j,previews[0]);
});

test("version updates are strictly newer and reset enable state; export excludes state",()=>{
 const s=storage(),r=plugins.registry(s,api);r.install(def);r.enable(def.id,true);
 assert.throws(()=>r.replace({...def,version:"1.0.0"}));assert.throws(()=>r.replace({...def,version:"0.9.9"}));
 r.replace({...def,version:"1.10.0"});assert.equal(r.get(def.id).enabled,false);
 assert.equal(JSON.parse(r.serialize(def.id)).version,"1.10.0");assert.equal(JSON.parse(r.serialize(def.id)).enabled,undefined);
 assert.throws(()=>r.replace({...def,version:"1.2.0"}));
 assert.throws(()=>r.replace({...def,id:"unknown",version:"2.0.0"}));
 assert.equal(plugins.examples().length,3);for(const p of plugins.examples())assert.deepEqual(plugins.normalize(p,api),p);
});
test("GUI is reachable and uses non-mutating preview and confirmed edit",()=>{
 const html=fs.readFileSync(path.join(__dirname,"../index.html"),"utf8");
 assert.ok(html.includes('id="pluginManagerOpen"'));assert.ok(html.includes('["pluginManagerOpen","プラグイン管理"]'));
 assert.ok(html.includes('setupPluginManager();'));
 const body=html.slice(html.indexOf("function setupPluginManager(){"),html.indexOf("function setupCommandLine(){"));
 assert.ok(body.includes("tokiePreviewEdit(compiled())"));assert.ok(body.includes("applyCodeText(json,true)"));
 assert.ok(body.includes("if(!d.open||token!==readToken)return"));assert.ok(body.includes("r.replace(p)"));assert.ok(body.includes("r.install(p)"));
});

function zipFixture(entries,deflated=false){
 const zlib=require("node:zlib"),local=[],central=[];let offset=0;
 function crc(bytes){let c=0xffffffff;for(const b of bytes){c^=b;for(let i=0;i<8;i++)c=(c>>>1)^((c&1)?0xedb88320:0);}return(c^0xffffffff)>>>0;}
 for(const [name,raw] of entries){const n=Buffer.from(name),data=Buffer.from(raw),packed=deflated?zlib.deflateRawSync(data):data,method=deflated?8:0,c=crc(data),l=Buffer.alloc(30),r=Buffer.alloc(46);
 l.writeUInt32LE(0x04034b50);l.writeUInt16LE(20,4);l.writeUInt16LE(method,8);l.writeUInt32LE(c,14);l.writeUInt32LE(packed.length,18);l.writeUInt32LE(data.length,22);l.writeUInt16LE(n.length,26);
 r.writeUInt32LE(0x02014b50);r.writeUInt16LE(20,4);r.writeUInt16LE(20,6);r.writeUInt16LE(method,10);r.writeUInt32LE(c,16);r.writeUInt32LE(packed.length,20);r.writeUInt32LE(data.length,24);r.writeUInt16LE(n.length,28);r.writeUInt32LE(offset,42);
 local.push(l,n,packed);central.push(r,n);offset+=l.length+n.length+packed.length;}
 const cd=Buffer.concat(central),end=Buffer.alloc(22);end.writeUInt32LE(0x06054b50);end.writeUInt16LE(entries.length,8);end.writeUInt16LE(entries.length,10);end.writeUInt32LE(cd.length,12);end.writeUInt32LE(offset,16);
 return Buffer.concat([...local,cd,end]);
}
const fakeFile=(name,b)=>({name,size:b.length,text:async()=>b.toString(),arrayBuffer:async()=>b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength)});
test("ZIP file imports only root declarative manifest and does not execute scripts",async()=>{
 const entries=[["manifest.json",JSON.stringify(def)],["engine/evil.js","throw new Error('must not run')"]];
 assert.deepEqual(await plugins.readFile(fakeFile("plugin.zip",zipFixture(entries)),api),def);
 if(typeof DecompressionStream==="function"){let supported=true;try{new DecompressionStream("deflate-raw");}catch{supported=false;}if(supported)assert.deepEqual(await plugins.readFile(fakeFile("plugin.zip",zipFixture(entries,true)),api),def);}
 assert.deepEqual(await plugins.readFile(fakeFile("plugin.tkplugin",Buffer.from(JSON.stringify(def))),api),def);
 await assert.rejects(plugins.readFile(fakeFile("bundle.zip",zipFixture([["nested.zip","data"]])),api),/ZIP直下/);
 await assert.rejects(plugins.readFile(fakeFile("duplicate.zip",zipFixture([entries[0],entries[0]])),api));
 await assert.rejects(plugins.readFile(fakeFile("traversal.zip",zipFixture([["manifest.json",JSON.stringify(def)],["assets/../../evil.js","x"]])),api));
 await assert.rejects(plugins.readFile(fakeFile("absolute.zip",zipFixture([["/manifest.json",JSON.stringify(def)]])),api));
 const bad=zipFixture(entries);bad[30+"manifest.json".length]^=1;await assert.rejects(plugins.readFile(fakeFile("bad.zip",bad),api));
 await assert.rejects(plugins.readFile(fakeFile("bad.zip",Buffer.from("not a ZIP")),api));
 await assert.rejects(plugins.readFile(fakeFile("bad.js",Buffer.from(JSON.stringify(def))),api));
 await assert.rejects(plugins.readFile({name:"large.zip",size:4*1024*1024+1},api));
});
test("newer built-in manifest is rejected and ZIP import stays data-only",()=>{
 const builtin=require("../plugins/minecraft-ui-importer.json");assert.equal(plugins.checkBuiltinVersion(builtin,builtin),builtin);assert.throws(()=>plugins.checkBuiltinVersion({...builtin,version:"999.0.0"},builtin),/定義を読み込めません/);
 const html=fs.readFileSync(path.join(__dirname,"../index.html"),"utf8"),body=html.slice(html.indexOf("function setupPluginManager(){"),html.indexOf("function setupCommandLine(){"));
 assert.ok(html.includes('accept=".json,.tkplugin,.zip,application/json,application/zip"'));assert.ok(body.includes("TokiePlugins.readFile(chosen,TokieCommands)"));assert.ok(body.includes("TokiePlugins.checkBuiltinVersion"));assert.ok(!body.includes("TokieMinecraftHost"));
});
