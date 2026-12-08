const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path");
const api=require("../engine/timeline-keyframes.js");
const read=p=>fs.readFileSync(path.join(__dirname,"..",p),"utf8");
test("keyframes preserve existing linear values and refuse lossy curve conversion",()=>{
 assert.deepEqual(api.points(null,20),[{t:0,value:20},{t:1,value:20}]);
 assert.deepEqual(api.points({easing:"linear",values:[0,50,200]},0),[{t:0,value:0},{t:.5,value:50},{t:1,value:200}]);
 assert.throws(()=>api.points({easing:"bezier",values:[0,100],control:[0,0,1,1]},0));
 assert.deepEqual(api.points({easing:"segments",start:0,segments:[{end:1,value:100,control:[0,0,1,1]}]},0),[{t:0,value:0},{t:1,value:100,control:[0,0,1,1]}]);
});
test("keyframe time snaps to frames and ends at last visible frame",()=>{
 assert.equal(api.normalized(0,5,60),0);assert.equal(api.normalized(4.983333333333333,5,60),1);
 assert.equal(api.normalized(.02,1,60),1/59);
 assert.throws(()=>api.normalized(5,5,60));assert.throws(()=>api.normalized(0,1/60,60));
});
test("keyframes insert, move, update and remove using native segments",()=>{
 const base=api.points(null,10),added=api.upsert(base,.25,30);
 assert.deepEqual(added,{easing:"segments",start:10,segments:[{end:.25,value:30},{end:1,value:10}]});
 const moved=api.upsert(api.points(added,0),.75,50,.25);
 assert.deepEqual(moved,{easing:"segments",start:10,segments:[{end:.75,value:50},{end:1,value:10}]});
 assert.deepEqual(api.upsert(api.points(moved,0),1,60,1).segments.at(-1),{end:1,value:60});
 assert.deepEqual(api.remove(api.points(moved,0),.75),{easing:"segments",start:10,segments:[{end:1,value:10}]});
 assert.deepEqual(base,[{t:0,value:10},{t:1,value:10}]);
});
test("keyframes protect endpoints, collisions and maximum size",()=>{
 const p=[{t:0,value:0},{t:.5,value:1},{t:1,value:2}];
 assert.throws(()=>api.remove(p,0));assert.throws(()=>api.remove(p,1));assert.throws(()=>api.upsert(p,.1,1,0));assert.throws(()=>api.upsert(p,1,1,.5));assert.throws(()=>api.upsert(p,.500001,2));assert.throws(()=>api.upsert(p,.3,Infinity));
 const many=Array.from({length:65},(_,i)=>({t:i/64,value:i}));assert.throws(()=>api.upsert(many,.0078125,1));
});
test("keyframe editor reuses existing validation, native animation schema, and undo",()=>{
 const html=read("index.html"),css=read("ui/workspace.css");
 assert.ok(html.includes('engine/timeline-keyframes.js?rev='+html.match(/<title>時描 v(\d+\.\d+\.\d+) \| Timeline<\/title>/)[1]));
 assert.ok(html.includes('decorateClip(el,c);decorateKeyframeMarkers(el,c);'));
 assert.ok(html.includes('["tlKeyframes","キーフレーム"]'));
 assert.ok(html.includes('validateWorkspaceAnimation({[key]:track});'));
 assert.ok(html.includes('applyCodeText(JSON.stringify([{match:{id:c.id},set:{animation:{[key]:track}}}]),false)'));
 assert.ok(html.includes('!ymDocument&&groupSelection.size===1&&!GroupCore.locked(c)'));
 assert.ok(html.includes('if(track&&advancedNames.has(track.easing)){validateAdvanced(track,k);continue;}'));
 assert.ok(css.includes('.tlKeyframeMarkers{position:absolute;inset:0;pointer-events:none;'));
});

test("per-segment easing presets and custom curves survive editing",()=>{
 const base=[{t:0,value:0},{t:.4,value:40,control:[.1,-.2,.8,1.2]},{t:1,value:100}];
 const moved=api.upsert(base,.6,50,.4);
 assert.deepEqual(moved.segments[0],{end:.6,value:50,control:[.1,-.2,.8,1.2]});
 assert.equal(api.mode(moved.segments[0].control),"custom");
 for(const name of ["in","out","inOut","linear"]){
  const changed=api.withMode(api.points(moved,0),1,name);
  assert.equal(api.mode(changed.segments[1].control),name);
  assert.deepEqual(changed.segments[0].control,base[1].control);
 }
 assert.throws(()=>api.withMode(base,0,"in"));
 assert.throws(()=>api.withMode(base,1,"custom"));
 assert.throws(()=>api.track([{t:0,value:0},{t:1,value:1,control:[.9,0,.2,1]}]));
});
test("drag commits only on pointerup and retains keyboard selection",()=>{
 const html=read("index.html"),css=read("ui/workspace.css");
 assert.ok(html.includes('strip.addEventListener("pointerup",e=>finishDrag(e,false))'));
 assert.ok(html.includes('strip.addEventListener("pointercancel",e=>finishDrag(e,true))'));
 assert.ok(html.includes('b.onclick=()=>selectPoint(c,p)'));
 assert.ok(css.includes('touch-action:none'));
});
