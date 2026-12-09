const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path");
const c=require("../engine/tokie-camera.js"),w=require("../engine/workflow.js");
const a={time:0,frame:c.defaultFrame(),ease:"linear"},b={time:4,frame:{x:400,y:200,zoom:200,roll:90},ease:"linear"};
test("camera interpolation and endpoint holds",()=>{const k=c.keyframes([a,b]);assert.deepEqual(c.sample(c.defaultFrame(),k,2),{x:200,y:100,zoom:150,roll:45});assert.deepEqual(c.sample(c.defaultFrame(),k,-1),a.frame);assert.deepEqual(c.sample(c.defaultFrame(),k,5),b.frame);assert.equal(c.sample(c.defaultFrame(),[{...a,ease:"smooth"},b],1).x,62.5);assert.equal(c.sample(c.defaultFrame(),[{...a,ease:"hold"},b],3.9).x,0);assert.equal(c.sample(c.defaultFrame(),[{...a,ease:"hold"},b],4).x,400);});
test("key validation and replacement do not mutate",()=>{const k=c.keyframes([a,b]);assert.throws(()=>c.keyframes([b,a]));assert.throws(()=>c.keyframes([a,a]));assert.throws(()=>c.keyframes([{...a,time:NaN}]));assert.throws(()=>c.keyframes([{...a,ease:"unknown"}]));assert.throws(()=>c.keyframes(Array.from({length:129},(_,time)=>({...a,time}))));assert.equal(c.putKey(k,{...a,ease:"smooth"})[0].ease,"smooth");assert.equal(k[0].ease,"linear");});
test("selection capture does not import global camera",()=>{const doc={camera:a.frame,cameraKeys:[a,b],assets:[],items:[{id:1,start:0,asset:null}]};assert.equal(w.capture(doc,[1],"part").cameraKeys,undefined);assert.deepEqual(w.capture(doc,null,"all").cameraKeys,[a,b]);});
test("saved keys and rendering are connected",()=>{const h=fs.readFileSync(path.join(__dirname,"../index.html"),"utf8");assert.ok(h.includes("TokieCamera.sample(projectCamera,cameraKeys,position)"));assert.ok(h.includes("doc.cameraKeys=TokieCamera.keyframes(cameraKeys)"));assert.ok(h.includes("cameraKeys=state.cameraKeys===undefined"));assert.ok(h.includes("cameraKeys:TokieCamera.keyframes(cameraKeys)"));assert.ok(h.includes("cameraKeyPut"));});

test("binary key search preserves exact keys, finite bounded interpolation",()=>{
 const keys=c.keyframes(Array.from({length:128},(_,i)=>({time:i,frame:{x:i%2?3840:-3840,y:0,zoom:i%2?400:10,roll:i%2?180:-180},ease:"smooth"})));
 for(let i=0;i<128;i++)assert.deepEqual(c.sample(c.defaultFrame(),keys,i),keys[i].frame);
 for(let t=0;t<127;t+=.137){const f=c.sample(c.defaultFrame(),keys,t);assert.deepEqual(c.frame(f),f);}
 for(const bad of [NaN,Infinity,-Infinity])assert.throws(()=>c.sample(c.defaultFrame(),keys,bad));
});
test("camera stage has its own inline-size container and fixed capture frame",()=>{
 const h=fs.readFileSync(path.join(__dirname,"../index.html"),"utf8");
 assert.match(h,/<div id="cameraStage" style="[^"]*container-type:inline-size"/);
 assert.ok(h.includes("document.body.append(previewFrame)"));
 assert.equal(c.frameTransform({x:108,y:192,zoom:100,roll:0},1080,1920),"scale(1) rotate(0deg) translate(-10%,-10%)");
});
