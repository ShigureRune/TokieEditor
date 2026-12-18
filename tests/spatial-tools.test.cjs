const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path");
const s=require("../engine/tokie-spatial.js");
test("planar presets are independent and limited to existing spatial axes",()=>{
 assert.equal(Object.keys(s.names).length,7);
 for(const name of Object.keys(s.names)){const p=s.preset(name);for(const k of Object.keys(p.props||{}))assert.ok(s.axes.includes(k));for(const [k,t] of Object.entries(p.animation||{})){assert.ok(s.axes.includes(k));assert.equal(t.easing,"linear");assert.ok(t.values.length>=2);}}
 const p=s.preset("turn");p.animation.rotationY.values[0]=123;assert.deepEqual(s.preset("turn").animation.rotationY.values,[0,360]);
 assert.throws(()=>s.preset("constructor"));assert.deepEqual(s.reset(),{props:{z:0,rotationX:0,rotationY:0},animation:{z:null,rotationX:null,rotationY:null}});
});
test("depth order preserves old center Z, layer and ID semantics, evaluates once",()=>{
 const items=[{id:4,layer:0,z:1001},{id:3,layer:1,z:-600},{id:2,layer:0,z:-600},{id:1,layer:0,z:-600},{id:5,layer:0,z:5000}];let calls=0;
 const rows=s.depthRows(items,true,c=>{calls++;return c.z;});assert.equal(calls,items.length);assert.deepEqual(rows.map(x=>x.id),[1,2,3,4,5]);assert.equal(rows.at(-1).z,5000);assert.equal(items[0].id,4);
 assert.deepEqual(s.depthRows(items,false,()=>{throw Error("must not sample");}).map(x=>x.id),[1,2,4,5,3]);
 assert.throws(()=>s.depthRows(items,true,()=>NaN));
});
test("spatial controls share validated edit and depth order",()=>{
 const html=fs.readFileSync(path.join(__dirname,"../index.html"),"utf8");
 assert.ok(html.includes('id="spatialPreset"'));assert.ok(html.includes('id="spatialDepthOpen"'));
 assert.ok(html.includes("set:TokieSpatial.reset()"));assert.ok(html.includes("const set=TokieSpatial.preset"));
 assert.ok(html.includes('mode==="legacy"?TokieSpatial.depthRows(items,legacyDepth'));assert.ok(html.includes("TokieSpatial.depthRows(visible,depth,"));
 assert.ok(html.includes("!layerClipLocked(c)&&!nativeBusy"));assert.ok(html.includes('既存アニメーションを上書き'));
});
