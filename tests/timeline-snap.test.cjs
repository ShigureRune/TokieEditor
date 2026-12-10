const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path");
const html=fs.readFileSync(path.join(__dirname,"../index.html"),"utf8");
const a=html.indexOf("const SNAP_PIXELS="),b=html.indexOf("function showSnapGuide(",a);
const {snapTargets,timelineSnap,dragSnapValue,groupSnapDelta}=new Function(html.slice(a,b)+"return {snapTargets,timelineSnap,dragSnapValue,groupSnapDelta};")();
test("targets exclude selected clips and include head and zero",()=>{assert.deepEqual(snapTargets([{id:1,start:1,length:2},{id:2,start:4,length:1}],new Set([1]),2),[0,2,4,5]);});
test("both clip ends can snap and closest target wins",()=>{assert.deepEqual(timelineSnap(3.08,[0,1],[0,4],0,99,60,60,true),{value:3,target:4});assert.deepEqual(timelineSnap(3.02,[0,1],[3,4.06],0,99,60,60,true),{value:3,target:3});});
test("disabled snap and threshold use frame rounding",()=>{assert.equal(timelineSnap(3.08,[0],[3],0,99,60,60,false).target,null);assert.equal(timelineSnap(3.2,[0],[3],0,99,60,60,true).target,null);assert.equal(timelineSnap(3.4,[0],[3],0,99,12,60,true).target,null);});
test("trims respect source limits and use actual timeline end",()=>{const i={start:2,length:3,offset:1};assert.deepEqual(dragSnapValue(i,"right",.08,6,true,[5],60,60,100,true),{value:5,target:5});assert.equal(dragSnapValue(i,"right",3,6,true,[7.05],60,60,100,true).value,7);assert.equal(dragSnapValue(i,"left",-3,6,true,[0],60,60,100,true).value,1);});
test("group edge snaps preserve relative movement and bounds",()=>{assert.deepEqual(groupSnapDelta({start:1,end:3},.96,[4],60,60,100,true),{value:1,target:4});assert.equal(groupSnapDelta({start:1,end:3},99,[100.1],60,60,100,true).value,97);});
test("desktop and touch use common snap helpers",()=>{assert.equal((html.match(/dragWithSnap\(/g)||[]).length,3);assert.equal((html.match(/groupSnapDelta\(/g)||[]).length,3);assert.match(html,/showSnapGuide\(null\)/);});

const collisionStart=html.indexOf("function timelineOverlap("),collisionEnd=html.indexOf("function timelineCollision(",collisionStart);
const placementCollision=new Function(html.slice(collisionStart,collisionEnd)+"return placementCollision;")();
test("same-track collision guard allows touching and separate tracks",()=>{
 const items=[{id:1,start:0,length:5,layer:0},{id:2,start:6,length:2,layer:0}];
 assert.equal(placementCollision(items,[],[{start:4,length:2,layer:0}]),true);
 assert.equal(placementCollision(items,[],[{start:5,length:1,layer:0}]),false);
 assert.equal(placementCollision(items,[],[{start:0,length:5,layer:1}]),false);
 assert.equal(placementCollision(items,[{id:2,start:4}]),true);
 assert.equal(placementCollision(items,[{id:2,start:5}]),false);
 assert.equal(placementCollision(items,[],[{start:9,length:2,layer:0},{start:10,length:2,layer:0}]),true);
 assert.equal(placementCollision(items,[{id:1,start:2},{id:2,start:8}]),false);
});
test("existing overlaps can be reduced but not increased",()=>{
 const items=[{id:1,start:0,length:5,layer:0},{id:2,start:4,length:5,layer:0}];
 assert.equal(placementCollision(items,[{id:2,start:4.5}]),false);
 assert.equal(placementCollision(items,[{id:2,start:3}]),true);
});
