const test=require("node:test"),assert=require("node:assert/strict"),pa=require("../engine/pause-analysis.js");
test("quiet windows across channels and protected categories",()=>{
 const rate=1000,a=new Float32Array(10000),b=new Float32Array(10000);a.fill(.5,0,1000);b.fill(.5,8000,10000);
 const frames=pa.features([a,b],rate),source={id:1,start:10,length:10},p=pa.settings();
 const guards=pa.context([{id:2,kind:"text",start:14,length:1,text:"！？",workspaceEffects:{subtitle:{preset:"void"}}}],source,p,[{start:16,end:16.5}]);
 const rows=pa.classify(frames,source,p,guards);
 assert.ok(rows.some(x=>x.type==="tail"));assert.ok(rows.some(x=>x.type==="lead"));assert.ok(rows.some(x=>x.type==="intent"));assert.ok(rows.some(x=>x.type==="silence"));
 assert.ok(rows.every(x=>x.type!=="silence"||x.end<=16||x.start>=16.5));
});
test("ripple across media preserves source offsets and does not mutate input",()=>{
 const items=[{id:1,kind:"video",start:0,length:10,offset:3,layer:0},{id:2,kind:"audio",start:0,length:10,offset:1,layer:1},{id:3,kind:"text",start:8,length:1,layer:2}];
 const out=pa.plan(items,[{start:2,end:4},{start:3,end:5}],{fps:60,nextId:3});
 assert.equal(out.removed,3);assert.equal(out.items.length,5);assert.equal(out.items[1].offset,8);assert.equal(out.items[1].start,2);assert.equal(out.items[3].offset,6);assert.equal(out.items[4].start,5);assert.equal(items[0].length,10);
 assert.equal(new Set(out.items.map(c=>c.id)).size,5);
});
test("prevent unsafe splits and preserve frame boundaries",()=>{
 const items=[{id:1,kind:"video",start:0,length:10,workspaceAnimation:{x:{values:[0,10]}}}];
 assert.throws(()=>pa.plan(items,[{start:2,end:4}],{fps:60,nextId:1}));
 const r=pa.ranges([{start:1.011,end:2.019}],30)[0];assert.ok(r.start>=1.011&&r.end<=2.019);
 assert.throws(()=>pa.settings({threshold:0}));
});
