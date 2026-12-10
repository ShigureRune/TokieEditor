const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path"),c=require("../engine/tokie-camera.js");
test("camera intervals use separate rows only when overlapping",()=>{
 const base=c.effectPreset("shake"),rows=[{...base,start:2,duration:2},{...base,start:0,duration:3},{...base,start:3,duration:1},{...base,start:4,duration:1,enabled:false}];
 const original=JSON.stringify(rows),layout=c.effectLanes(rows);
 assert.deepEqual(layout.map(x=>[x.index,x.lane]),[[1,0],[0,1],[2,0],[3,0]]);
 assert.equal(JSON.stringify(rows),original);assert.deepEqual(c.effectLanes([]),[]);
 assert.equal(Math.max(...c.effectLanes(Array(64).fill(base)).map(x=>x.lane)),63);
});
test("zero fade and disabled axis are canonical positive zero",()=>{
 for(const type of Object.keys(c.effectNames)){const v=c.effectPreset(type);for(const key of ["x","y","roll","zoom"])assert.ok(!Object.is(c.effectOffset({...v,x:0,y:0,roll:0,zoom:0},.1)[key],-0));}
 assert.deepEqual(c.effectOffset(c.effectPreset("shake"),0),{x:0,y:0,roll:0,zoom:0});
});
test("legacy camera rows are rendered only when needed and handled by mobile",()=>{
 const h=fs.readFileSync(path.join(__dirname,"../index.html"),"utf8");for(const s of ["renderCameraLanes();","resizeCameraLanes();",'t.kind==="cameraButton"','cameraLaneOpen(t.cameraKind,t.index)','list.dispatchEvent(new Event("change"))',"cameraEffects.map(v=>v.start+v.duration+10)"])assert.ok(h.includes(s),s);
 const src=h.slice(h.indexOf("function renderCameraLanes(){"),h.indexOf("// Zoom only changes geometry"));assert.ok(!src.includes("lanes.push"));assert.ok(!src.includes("clips.push"));assert.ok(src.includes("if(ymDocument||presetEdit||(!cameraKeys.length&&!cameraEffects.length))return;"));assert.ok(src.includes('cameraKeys.length?row("key","カメラ"):null'));assert.ok(src.includes("Math.max(0,...placements.map(p=>p.lane+1))"));
});
