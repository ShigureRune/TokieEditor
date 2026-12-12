const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path");
const plugins=require("../engine/tokie-plugins.js"),api=require("../engine/tokie-commands.js"),def=require("../plugins/minecraft-ui-importer.json");
test("Minecraft built-in capability requires correct ID, version and enabled state",()=>{
 const data=new Map(),s={getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,v)},r=plugins.registry(s,api),can=(v="0.3.0")=>plugins.builtinEnabled(s,api,def.id,v);
 assert.equal(can(),false);r.install({...def,version:"0.1.0"});assert.equal(can("0.1.0"),false);r.enable(def.id,true);assert.equal(can("0.1.0"),true);assert.equal(can("0.2.0"),false);assert.equal(can(),false);
 r.replace({...def,version:"0.2.0"});assert.equal(can("0.2.0"),false);r.enable(def.id,true);assert.equal(can("0.2.0"),true);assert.equal(can(),false);
 r.replace(def);assert.equal(can(),false);r.enable(def.id,true);assert.equal(can(),true);r.enable(def.id,false);assert.equal(can(),false);r.remove(def.id);assert.equal(can(),false);data.set(plugins.storageKey,"bad");assert.equal(can(),false);
});
test("same ID without builtin is not authorization",()=>{const data=new Map(),s={getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,v)},r=plugins.registry(s,api);const {builtin,...other}=def;r.install({...other,commands:["/set @s opacity 50"]});r.enable(def.id,true);assert.equal(plugins.builtinEnabled(s,api,def.id,"0.3.0"),false);});
test("effect library cannot expose Minecraft particles when disabled",()=>{
 const h=fs.readFileSync(path.join(__dirname,"../index.html"),"utf8"),source=h.slice(h.indexOf("function meshShatterOwner("),h.indexOf("function meshShatterSettings("))+h.slice(h.indexOf("function libraryModes("),h.indexOf("function libraryCommand("));
 for(const enabled of [false,true]){const modes=new Function("minecraftFeatureEnabled",source+";return libraryModes;")(()=>enabled);assert.deepEqual(modes({kind:"particle",id:"minecraftBillboard"},null,false),enabled?["new"]:[]);assert.deepEqual(modes({kind:"particle",id:"snow"},null,false),["new"]);}
});

test("item import requires v0.6.0",()=>{const data=new Map(),s={getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,v)},r=plugins.registry(s,api);r.install({...def,version:"0.5.0"});r.enable(def.id,true);assert.equal(plugins.builtinEnabled(s,api,def.id,"0.6.0"),false);r.replace(def);assert.equal(plugins.builtinEnabled(s,api,def.id,"0.6.0"),false);r.enable(def.id,true);assert.equal(plugins.builtinEnabled(s,api,def.id,"0.6.0"),true);});
