const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path");
const f=require("../engine/renderer/frame.js");
test("shared scene samples half-open clip times, layer ordering, media and compression",()=>{
 const clips=[{id:4,kind:"video",layer:2,start:0,length:3},{id:1,kind:"image",layer:1,start:1,length:1},{id:2,kind:"image",layer:2,start:0,length:1},{id:3,kind:"image",layer:2,start:1,length:1},{id:5,kind:"image",portrait:true,layer:3,start:0,length:3},{id:6,kind:"text",layer:3,start:0,length:3},{id:7,kind:"video",layer:4,start:0,length:3,hidden:true}];
 const scene=f.sampleScene({clips,at:1,include:c=>!c.hidden,mediaReady:c=>c.id!==4,compile:at=>({at})});
 assert.deepEqual(scene.active.map(c=>c.id),[1,3,4,5,6]);
 assert.deepEqual(scene.media.map(c=>c.id),[1,3]);assert.equal(scene.primary.id,3);
 assert.deepEqual(scene.compression,{at:1});
 assert.deepEqual(clips.map(c=>c.id),[4,1,2,3,5,6,7]);assert.equal(f.sampleScene({clips,at:3}).primary,null);
 assert.throws(()=>f.activeClips(clips,NaN));
});
test("fixed frame stages wait in order before committing",async()=>{
 const events=[],steps={};
 for(const name of ["prepare","draw","settle","present","validate","commit"])steps[name]=async()=>{events.push(name+":start");await Promise.resolve();events.push(name+":done");};
 await f.confirm(steps);
 assert.deepEqual(events,Object.keys(steps).flatMap(k=>[k+":start",k+":done"]));
});
test("failed or cancelled frame cannot reach commit; next frame can succeed",async()=>{
 let commits=0;const commit=()=>commits++;
 await assert.rejects(f.confirm({draw:()=>{throw Error("draw failed")},commit}),/draw failed/);
 await assert.rejects(f.confirm({validate:()=>{throw Error("invalid frame")},commit}),/invalid frame/);
 const c=new AbortController();
 await assert.rejects(f.confirm({signal:c.signal,settle:async()=>c.abort(Error("cancelled")),commit}),/cancelled/);
 assert.equal(commits,0);await f.confirm({draw:()=>{},commit});assert.equal(commits,1);
});
test("all three entry points use shared frame foundation",()=>{
 const html=fs.readFileSync(path.join(__dirname,"../index.html"),"utf8"),encoder=fs.readFileSync(path.join(__dirname,"../engine/tokie-frame-export.js"),"utf8");
 const preview=html.slice(html.indexOf("function showFrame(){"),html.indexOf('pvideo.addEventListener("loadedmetadata"',html.indexOf("function showFrame(){")));
 const pc=html.slice(html.indexOf("function setupOfflineFrames(){"),html.indexOf("function setupRenderExport(){"));
 const web=html.slice(html.indexOf("function setupRenderExport(){"),html.indexOf("function setupCharacterProfiles"));
 assert.ok(html.indexOf("engine/renderer/frame.js")<html.indexOf("engine/tokie-frame-export.js"));
 for(const s of [preview,pc,web])assert.match(s,/TokieRenderFrame\.sampleScene/);
 assert.match(pc,/TokieRenderFrame\.confirm/);assert.match(encoder,/framePipeline\.confirm/);
 assert.doesNotMatch(web,/captureStream|TokieWebExport\.(open|record)/);
});
