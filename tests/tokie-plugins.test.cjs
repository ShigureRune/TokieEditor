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
 const run=new Function("TokiePlugins","TokieCommands","localStorage","confirm","tokieConsole","tokieCommandItems","selected","maxTime","tokiePreviewEdit","applyCodeText",source+";return runTokiePlugin;")(plugins,api,s,()=>consent,{result:(cmd,data)=>outputs.push(data)},()=>[{id:12}],12,3600,j=>{previews.push(j);return {applied:false}},(j,ask)=>{edits.push({j,ask});return true;});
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
