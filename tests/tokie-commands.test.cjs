const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path");
const api=require("../engine/tokie-commands.js");
const html=fs.readFileSync(path.join(__dirname,"../index.html"),"utf8");
const items=[{id:12,name:"画像 1",assetName:"IMG1942.mp4",kind:"video"},{id:13,name:"字幕",text:"hello",kind:"text"}];
test("TCL parses all thirty-five commands and quoted arguments without evaluation",()=>{
 assert.equal(Object.keys(api.specs).length,35);
 assert.deepEqual(api.parse('/set "画像 1" text "hello world"'),{name:"set",args:["画像 1","text","hello world"]});
 assert.deepEqual(api.parse('/duplicate #12'),{name:"duplicate",args:["#12"]});
 assert.deepEqual(api.parse('/delete #12'),{name:"delete",args:["#12"]});
 assert.ok(api.itemCommands.has("duplicate")&&api.itemCommands.has("delete"));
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
 assert.ok(html.includes('engine/tokie-commands.js?rev='+html.match(/<title>時描 v(\d+\.\d+\.\d+) \| Timeline<\/title>/)[1]));assert.ok(html.includes('runTokieCommand(source):typeof applyInteractiveCode==="function"?applyInteractiveCode(source,true):applyCodeText(source,true)'));
 assert.ok(html.includes('applyCodeText(TokieCommands.edit(name,args,c.id,maxTime),true)'));assert.ok(html.includes('by("analysisRun").click()'));assert.ok(html.includes('by("pauseAnalyze").click()'));
 assert.ok(html.includes('name==="pauses"?"rest":"all"'));assert.ok(html.includes('setupTokieSuggestions();'));
});

function dispatchHarness(){
 const clips=items.map(c=>({...c,asset:c.id,start:2,length:20,layer:1})),assets=new Map([[12,{file:{name:"IMG1942.mp4"},url:"blob:test"}]]),nodes=new Map(),calls=[],pauseDialog={open:false};
 const by=id=>{if(!nodes.has(id))nodes.set(id,{value:"",disabled:false,checked:false,open:false,textContent:"",classList:{remove(){},contains(){return false;}},dispatchEvent(e){calls.push([id,e.type]);},click(){calls.push(id);if(id==="pauseOpen")pauseDialog.open=true;if(id==="projectSizeOpen")by("projectSizeDialog").open=true;if(id==="tlSplit")clips.push({id:99});}});return nodes.get(id);};
 const env={TokieCommands:api,tokieCommandItems:()=>items,clips,selected:12,assets,maxTime:3600,position:0,px:60,labelW:58,rowH:48,scroller:{clientWidth:390,scrollLeft:0,scrollTop:0},stopClock:()=>{},setPosition:t=>calls.push(["seek",t]),select:c=>calls.push(["select",c.id]),note:t=>calls.push(["note",t]),fmt:String,frame:x=>x,fps:60,GroupCore:{path:()=>[],locked:()=>false},confirm:()=>true,by,showCommandReference:(title,lines)=>calls.push([title,lines]),applyCodeText:(json,ask)=>{calls.push(["edit",JSON.parse(json),ask]);return true;},analysisAssetChoices:()=>[[12,assets.get(12)]],pauseDialog,ymDocument:null,presetEdit:false,projectSizeValues:(w,h)=>({width:Number(w),height:Number(h)}),Event:class{constructor(type){this.type=type;}}};
 const start=html.indexOf("function runTokieCommand(source){"),end=html.indexOf("function setupTokieSuggestions(){",start);
 env.editorCommandConsole=env.tokieConsole;const run=new Function(...Object.keys(env),html.slice(start,end)+";return runTokieCommand;")(...Object.values(env));return {run,by,calls};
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

function completionHarness(){
 const nodes=new Map(),docEvents={};
 function node(tag="div"){
  return {tag,children:[],attrs:{},events:{},hidden:false,value:"",append(...v){this.children.push(...v);},replaceChildren(){this.children=[];},setAttribute(k,v){this.attrs[k]=v;},removeAttribute(k){delete this.attrs[k];},contains(t){return t===this||this.children.some(c=>c.contains(t));},addEventListener(k,f){this.events[k]=f;},focus(){this.events.focus?.();},setSelectionRange(a,b){this.range=[a,b];},scrollIntoView(){}};
 }
 const by=id=>{if(!nodes.has(id))nodes.set(id,Object.assign(node(),{id}));return nodes.get(id);};
 const document={createElement:node,addEventListener(k,f){docEvents[k]=f;}};
 const start=html.indexOf("function setupTokieSuggestions(){"),end=html.indexOf("\n/* The compact command line",start);
 new Function("by","document","TokieCommands","tokieCommandItems",html.slice(start,end)+"\nsetupTokieSuggestions();")(by,document,api,()=>items);
 const input=by("commandLineInput"),panel=by("commandSuggestions");
 const event=(target,opts={})=>({target,button:0,preventDefault(){this.prevented=true;},stopImmediatePropagation(){this.stopped=true;},...opts});
 function type(v){input.value=v;input.events.input();}
 return {input,panel,docEvents,event,type};
}
test("TCL candidate survives touch blur before click and completes next argument",()=>{
 const h=completionHarness();h.type("/an");const b=h.panel.children[0],e=h.event(b,{pointerType:"touch"});h.docEvents.pointerdown(e);b.onpointerdown(e);assert.ok(!e.prevented);
 h.input.events.blur?.();h.docEvents.focusin(h.event(b));assert.ok(!h.panel.hidden);b.onclick();assert.equal(h.input.value,"/analysis ");assert.deepEqual(h.input.range,[10,10]);
 const item=h.panel.children[1];item.onclick();assert.equal(h.input.value,"/analysis #12 ");
});
test("TCL mouse candidate click retains focus and outside click dismisses",()=>{
 const h=completionHarness();h.type("/se");const b=h.panel.children[0],e=h.event(b,{pointerType:"mouse"});h.docEvents.pointerdown(e);b.onpointerdown(e);assert.ok(e.prevented);b.onclick();assert.equal(h.input.value,"/select ");
 h.docEvents.pointerdown(h.event({}));assert.ok(h.panel.hidden);
});
test("TCL keyboard selection still fills command without submitting",()=>{
 const h=completionHarness();h.type("/an");h.input.events.keydown(h.event(h.input,{key:"ArrowDown"}));const e=h.event(h.input,{key:"Enter"});h.input.events.keydown(e);assert.ok(e.prevented&&e.stopped);assert.equal(h.input.value,"/analysis ");
});

test("TCL batch compiles all moves and sets in one JSON array",()=>{
 const cmd=api.parse('/batch "/move #12 10 2" "/set #12 opacity 50"');
 assert.deepEqual(JSON.parse(api.batch(cmd.args,items,12,3600)),[{match:{id:12},set:{start:10,layer:2}},{match:{id:12},set:{props:{opacity:50}}}]);
 const multi=api.parse("/batch\n/move #12 10 2\n/set @s opacity 50");
 assert.deepEqual(JSON.parse(api.batch(multi.args,items,12,3600)),JSON.parse(api.batch(cmd.args,items,12,3600)));
 assert.throws(()=>api.batch(["/move #12 10 2","/save"],items,12,3600));
 assert.throws(()=>api.batch(["/set #999 opacity 50"],items,12,3600));
});
test("console query commands and controls are available",()=>{
 for(const cmd of ["get","project","timeline","history","batch","export","clear"])assert.ok(api.specs[cmd]);
 assert.equal(api.suggestions("/get #12",items)[0].value,"/get #12 ");
 assert.ok(html.includes('id="tokieConsolePanel" class="wsConsolePanel" aria-label="Tokie Console" hidden'));
 assert.ok(html.includes('tokieConsole.result(source,tokieQueryItem(target()))'));
 assert.ok(html.includes('applyCodeText(TokieCommands.batch(args,tokieCommandItems(),selected,maxTime),true)'));
});

test("console stores session history and JSON result, clears both and limits retained logs",()=>{
 const nodes=new Map();const by=id=>{if(!nodes.has(id))nodes.set(id,{hidden:true,disabled:true,textContent:"",value:"",scrollHeight:0,setAttribute(k,v){this[k]=v;}});return nodes.get(id);};
 const start=html.indexOf("function createTokieConsole(){"),end=html.indexOf("const tokieConsole=createTokieConsole();",start);
 const console=new Function("by",html.slice(start,end)+"return createTokieConsole();")(by);
 console.setup();assert.ok(by("tokieConsolePanel").hidden);
 console.result("/project",{width:1920,height:1080});assert.ok(!by("tokieConsolePanel").hidden);
 assert.deepEqual(JSON.parse(by("tokieConsoleOutput").value),{schema:"tokie-command-result/1",command:"/project",data:{width:1920,height:1080}});
 assert.ok(!by("tokieConsoleCopy").disabled);assert.ok(!by("tokieConsoleDownload").disabled);
 for(let i=0;i<105;i++)console.record("/seek "+i,"OK");
 assert.equal(console.history().length,100);assert.equal(console.history()[0].command,"/seek 5");
 console.clear();assert.equal(console.history().length,0);assert.equal(by("tokieConsoleOutput").value,"");assert.ok(by("tokieConsoleCopy").disabled);
});
test("query and batch dispatch route through structured output and one confirmation-enabled edit",()=>{
 const outputs=[],edits=[],target={id:12},env={TokieCommands:api,tokieCommandItems:()=>items,clips:[target],selected:12,maxTime:3600,tokieConsole:{result:(command,data)=>outputs.push({command,data}),history:()=>[{command:"/project",status:"OK"}],clear:()=>outputs.push("cleared")},tokieQueryItem:c=>({id:c.id}),tokieQueryProject:()=>({width:1920}),applyCodeText:(json,ask)=>{edits.push([JSON.parse(json),ask]);return true;},analysisResult:{data:{duration:5}},pauseFresh:()=>false};
 const start=html.indexOf("function runTokieCommand(source){"),end=html.indexOf("function setupTokieSuggestions(){",start);
 env.editorCommandConsole=env.tokieConsole;const run=new Function(...Object.keys(env),html.slice(start,end)+";return runTokieCommand;")(...Object.values(env));
 assert.equal(run("/get @s"),true);assert.deepEqual(outputs[0],{command:"/get @s",data:{id:12}});
 run("/timeline");assert.deepEqual(outputs[1].data.items,[{id:12}]);
 run("/export analysis");assert.deepEqual(outputs[2].data,{mediaAnalysis:{duration:5},sceneAnalysis:null});
 run("/history");assert.equal(outputs[3].data[0].status,"OK");
 run('/batch "/move #12 2 1" "/set #12 opacity 50"');assert.equal(edits.length,1);assert.equal(edits[0][0].length,2);assert.equal(edits[0][1],true);
 run("/clear");assert.equal(outputs.at(-1),"cleared");
});

test("AI command queries and bounded bulk edits",()=>{
 const list=[{id:1,kind:"text",text:"Hello"},{id:2,kind:"text",text:"World"},{id:3,kind:"video",assetName:"HELLO.mp4"}];
 assert.deepEqual(api.findItems(list,"all","hello").map(c=>c.id),[1,3]);
 assert.deepEqual(JSON.parse(api.setKind(["text","fontSize","56"],list,3600)).map(c=>c.match.id),[1,2]);
 assert.throws(()=>api.setKind(["all","fontSize","56"],list,3600));
 assert.throws(()=>api.setKind(["text","fontSize","56"],Array.from({length:101},(_,id)=>({id:id+1,kind:"text"})),3600));
 const d=api.inspect([{id:1,kind:"video",start:2,length:3,linked:false,locked:true},{id:2,kind:"text",start:0,length:7}]);
 assert.equal(d.duration,7);assert.deepEqual(d.missingMediaIds,[1]);assert.deepEqual(d.lockedIds,[1]);
});
test("preview parser and differences never apply mutations",()=>{
 const raw='[{"match":{"id":12},"set":{"start":10}}]';
 assert.deepEqual(api.parse("/previewjson\n"+raw),{name:"previewjson",args:[raw]});
 assert.deepEqual(api.parse("/preview\n/move #12 10 2").args,["/move #12 10 2"]);
 const before={id:12,start:2,props:{opacity:100}},after={...before,start:10,props:{opacity:50}};
 const plan={plans:[[before,after]],additions:[],overlaps:0,maxLayer:2};
 const preview=api.previewPlan(plan,c=>c);
 assert.equal(preview.applied,false);assert.deepEqual(preview.changes[0].changes.start,{before:2,after:10});assert.equal(before.start,2);
 assert.ok(html.includes("const plan=planCodeEdits(source);"));assert.ok(html.includes("tokieConsole.result(source,tokiePreviewEdit(json))"));
});

// Screen JSON preview must expose the link and dimensions, not silently omit them.
require("node:test")("screen JSON preview includes settings and additions",()=>{
 const api=require("../engine/tokie-commands.js"), assert=require("node:assert/strict");
 const before={id:1,kind:"screen",screenItem:{cameraId:null,width:320,height:180}};
 const after={...before,screenItem:{cameraId:3,width:160,height:90}};
 const p=api.previewPlan({plans:[[before,after]],additions:[after],overlaps:0,maxLayer:3},c=>c);
 assert.deepEqual(p.changes[0].changes.screenItem,{before:before.screenItem,after:after.screenItem});
 assert.deepEqual(p.additions[0].screenItem,after.screenItem);
});

test("AI JSON preview preserves spatial material, light, camera, compression and look-at fields",()=>{
 const before={id:4,kind:"model",material:{emission:0},light:{props:{intensity:10}},cameraItem:{fov:45},compression:{rate:100},lookAt:{mode:"point",x:0}};
 const after=JSON.parse(JSON.stringify(before));
 after.material.emission=75;after.light.props.intensity=30;after.cameraItem.fov=70;after.compression.rate=150;after.lookAt.x=22;
 const addition={kind:"camera",start:0,length:2,layer:1,material:{emission:20},light:{props:{intensity:40}},cameraItem:{fov:60},compression:{rate:125},lookAt:{mode:"point",x:5}};
 const p=api.previewPlan({plans:[[before,after]],additions:[addition],overlaps:0,maxLayer:1},c=>c);
 for(const key of ["material","light","cameraItem","compression","lookAt"]){
  assert.deepEqual(p.changes[0].changes[key],{before:before[key],after:after[key]});
  assert.deepEqual(p.additions[0][key],addition[key]);
 }
});
