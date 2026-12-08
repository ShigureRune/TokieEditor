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

function dispatchHarness(){
 const clips=items.map(c=>({...c,asset:c.id,start:2,length:20,layer:1})),assets=new Map([[12,{file:{name:"IMG1942.mp4"},url:"blob:test"}]]),nodes=new Map(),calls=[],pauseDialog={open:false};
 const by=id=>{if(!nodes.has(id))nodes.set(id,{value:"",disabled:false,checked:false,open:false,textContent:"",classList:{remove(){},contains(){return false;}},dispatchEvent(e){calls.push([id,e.type]);},click(){calls.push(id);if(id==="pauseOpen")pauseDialog.open=true;if(id==="projectSizeOpen")by("projectSizeDialog").open=true;if(id==="tlSplit")clips.push({id:99});}});return nodes.get(id);};
 const env={TokieCommands:api,tokieCommandItems:()=>items,clips,selected:12,assets,maxTime:3600,position:0,px:60,labelW:58,rowH:48,scroller:{clientWidth:390,scrollLeft:0,scrollTop:0},stopClock:()=>{},setPosition:t=>calls.push(["seek",t]),select:c=>calls.push(["select",c.id]),note:t=>calls.push(["note",t]),fmt:String,frame:x=>x,fps:60,GroupCore:{path:()=>[],locked:()=>false},confirm:()=>true,by,showCommandReference:(title,lines)=>calls.push([title,lines]),applyCodeText:(json,ask)=>{calls.push(["edit",JSON.parse(json),ask]);return true;},analysisAssetChoices:()=>[[12,assets.get(12)]],pauseDialog,ymDocument:null,presetEdit:false,projectSizeValues:(w,h)=>({width:Number(w),height:Number(h)}),Event:class{constructor(type){this.type=type;}}};
 const start=html.indexOf("function runTokieCommand(source){"),end=html.indexOf("function setupTokieSuggestions(){",start);
 const run=new Function(...Object.keys(env),html.slice(start,end)+";return runTokieCommand;")(...Object.values(env));return {run,by,calls};
}
test("TCL analysis selects exact media and starts the existing analyzer",()=>{
 const h=dispatchHarness();assert.equal(h.run("/analysis Item_IMG1942"),true);assert.equal(h.by("analysisAsset").value,"12");assert.ok(h.calls.includes("analysisRun"));assert.throws(()=>h.run("/analysis #13"));
});
test("TCL shared scene search selects the requested filter",()=>{
 const h=dispatchHarness();assert.equal(h.run("/pauses #12"),true);assert.equal(h.by("pauseEditorialFilter").value,"rest");assert.ok(h.calls.includes("pauseAnalyze"));
 const k=dispatchHarness();assert.equal(k.run("/highlights #12"),true);assert.equal(k.by("pauseActivityMode").value,"high");
});
test("TCL move uses validated edit and resolution opens manual apply",()=>{
 const h=dispatchHarness();assert.equal(h.run("/move #12 10 2"),true);assert.deepEqual(h.calls[0],["edit",[{match:{id:12},set:{start:10,layer:2}}],true]);
 assert.equal(h.run("/resolution 1080 1920"),true);assert.equal(h.by("projectSizeWidth").value,"1080");assert.equal(h.by("projectSizeHeight").value,"1920");assert.ok(!h.calls.includes("projectSizeApply"));
});
