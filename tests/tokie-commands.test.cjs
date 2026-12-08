const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path");
const api=require("../engine/tokie-commands.js");
const html=fs.readFileSync(path.join(__dirname,"../index.html"),"utf8");
const items=[{id:12,name:"画像 1",assetName:"IMG1942.mp4",kind:"video"},{id:13,name:"字幕",text:"hello",kind:"text"}];
test("TCL parses all fourteen commands and quoted arguments without evaluation",()=>{
 assert.equal(Object.keys(api.specs).length,14);
 assert.deepEqual(api.parse('/set "画像 1" text "hello world"'),{name:"set",args:["画像 1","text","hello world"]});
 for(const source of ["/unknown","/seek","/help a b",'/set #1 text "bad',"/constructor","/seek 1 2"])assert.throws(()=>api.parse(source));
});
test("TCL item targeting rejects ambiguity and unknown IDs",()=>{
 assert.equal(api.resolve("Item_IMG1942",items,null).id,12);assert.equal(api.resolve("IMG1942.mp4",items,null).id,12);assert.equal(api.resolve("#13",items,null).id,13);assert.equal(api.resolve("@s",items,12).id,12);
 assert.throws(()=>api.resolve("Item_IMG1942",[...items,{id:14,assetName:"IMG1942.mp4"}],null));assert.throws(()=>api.resolve("#999",items,null));assert.throws(()=>api.resolve("@s",items,null));
});
test("TCL edits translate into existing JSON commands with typed values",()=>{
 assert.deepEqual(JSON.parse(api.edit("move",["#12","10","2"],12,3600)),[{match:{id:12},set:{start:10,layer:2}}]);
 assert.deepEqual(JSON.parse(api.edit("set",["#12","opacity","50"],12,3600)),[{match:{id:12},set:{props:{opacity:50}}}]);
 assert.deepEqual(JSON.parse(api.edit("set",["#12","visible","false"],12,3600)),[{match:{id:12},set:{visible:false}}]);
 assert.throws(()=>api.edit("move",["#12","-1","2"],12,3600));assert.throws(()=>api.edit("set",["#12","__proto__","1"],12,3600));assert.throws(()=>api.edit("set",["#12","bold","yes"],12,3600));
});
test("TCL autocomplete provides commands, IDs, and properties",()=>{
 assert.equal(api.suggestions("/an",items)[0].value,"/analysis ");assert.equal(api.suggestions("/analysis Item_IMG1942",items)[0].value,"/analysis #12 ");assert.equal(api.suggestions("/analysis #12",items)[0].value,"/analysis #12 ");assert.equal(api.suggestions("/set #12 opa",items)[0].value,"/set #12 opacity ");assert.deepEqual(api.suggestions("[",items),[]);
});
test("TCL dispatch uses existing analysis and editing paths, not eval",()=>{
 assert.ok(html.includes('engine/tokie-commands.js?rev='+html.match(/<title>時描 v(\d+\.\d+\.\d+) \| Timeline<\/title>/)[1]));assert.ok(html.includes('runTokieCommand(source):applyCodeText(source,true)'));
 assert.ok(html.includes('applyCodeText(TokieCommands.edit(name,args,c.id,maxTime),true)'));assert.ok(html.includes('by("analysisRun").click()'));assert.ok(html.includes('by("pauseAnalyze").click()'));
 assert.ok(html.includes('name==="pauses"?"rest":"all"'));assert.ok(html.includes('setupTokieSuggestions();'));
});
