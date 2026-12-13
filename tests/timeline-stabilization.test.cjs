const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path");
const html=fs.readFileSync(path.join(__dirname,"../index.html"),"utf8");
const a=html.indexOf("function nextTimelineEditPoint("),b=html.indexOf("function editPoint(",a);
const next=new Function(html.slice(a,b)+"return nextTimelineEditPoint;")();
test("marker navigation never jumps backward on next at end",()=>{const p=[0,5,10,20];assert.equal(next(p,10,1,60),20);assert.equal(next(p,20,1,60),20);assert.equal(next(p,25,1,60),25);assert.equal(next(p,20,-1,60),10);assert.equal(next(p,0,-1,60),0);});
test("desktop clip drags are horizontal by default and vertical with Shift",()=>{
 const a=html.indexOf("function timelineDragAxis("),b=html.indexOf("function timelinePanOffset(",a);
 const {axis,delta}=new Function(html.slice(a,b)+"return {axis:timelineDragAxis,delta:timelineDragDelta};")();
 assert.equal(axis(),"horizontal");assert.equal(axis(false),"horizontal");assert.equal(axis(true),"vertical");
 assert.deepEqual(delta(30,80,axis(false)),{dx:30,dy:0});
 assert.deepEqual(delta(80,-30,axis(true)),{dx:0,dy:-30});
 assert.deepEqual(delta(-40,20,axis(false)),{dx:-40,dy:0});
 assert.deepEqual(delta(12,5,null),{dx:12,dy:5});
 const single=html.slice(html.indexOf("function startDrag("),html.indexOf("function clipTrimMedia("));
 const group=html.slice(html.indexOf("function startGroupDrag("),html.indexOf("function startGroupDrag(")+2200);
 for(const body of [single,group]){assert.ok(body.includes("timelineDragAxis(e.shiftKey)"));assert.ok(body.includes("timelineDragDelta("));}
 assert.ok(single.includes("if(e.ctrlKey||e.metaKey){toggleGroupSelection(c);return;}"));
 assert.ok(group.includes('dragAxis==="vertical"?{value:0,target:null}'));
});
test("vertical desktop moves never snap the start time, including off-grid clips",()=>{
 const a=html.indexOf("function dragWithSnap("),b=html.indexOf("// Half-open intervals",a);
 const m=html.indexOf("function mobileDragValues("),n=html.indexOf("function mobilePinchZoom(",m);
 let snapped=false,guide="unset";
 const drag=new Function("px","rowH","layerCount","maxTime","fps","showSnapGuide","dragSnapValue",html.slice(m,n)+html.slice(a,b)+"return dragWithSnap;")(100,30,8,60,30,v=>guide=v,()=>{snapped=true;throw Error("unexpected time snap");});
 const initial={start:1.234,length:2,offset:0,layer:2};
 assert.deepEqual(drag(initial,"move",0,60,Infinity,false,[],"vertical"),{...initial,layer:4});
 assert.equal(snapped,false);assert.equal(guide,null);
});
test("timeline pan supports normal, fine, fast, and edge-clamped movement",()=>{const a=html.indexOf("function timelinePanOffset("),b=html.indexOf("function dragWithSnap(",a);const pan=new Function(html.slice(a,b)+"return timelinePanOffset;")();assert.equal(pan(120,100,150,1),70);assert.equal(pan(120,100,150,.35),102.5);assert.equal(pan(120,100,90,3),150);assert.equal(pan(10,100,150,1),0);assert.match(html,/blankCtrl=e\.button===0&&\(e\.ctrlKey\|\|e\.metaKey\)&&!e\.target\.closest\("\.tlclip,\.tlruler,\.tllabel"\)/);assert.match(html,/e\.button===1/);assert.match(html,/scroller\.scrollTop=timelinePanOffset/);});
test("voice and script blocks use shared layer placement",()=>{assert.ok(html.includes("const delta=freeSpawnBlock(clips,timings,layerLocked)"));assert.ok(html.includes("const delta=freeSpawnBlock(clips,timings,layerLocked);if(delta===null)throw Error(\"下方向に台本全体を配置できる空きレイヤーがありません。\")"));assert.doesNotMatch(html,/voiceLayersLocked/);});
test("all new-item entry points delegate to auto placement",()=>{const start=html.indexOf("function insertDockAsset(assetId)"),end=html.indexOf("function setupProfessionalWorkspace(",start),insert=html.slice(start,end);assert.match(insert,/focusLocked\(\)\|\|nativeBusy/);assert.doesNotMatch(insert,/layerLocked\(layer\)/);assert.ok(html.includes("plan.items.some(c=>layerLocked(c.layer))"));assert.ok(html.includes("freeSpawnBlock(clips,timings,layerLocked)"));assert.doesNotMatch(html,/voiceLayersLocked/);assert.ok(html.includes("pyodide/v0.29.4/full"));});
