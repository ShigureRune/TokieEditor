const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path");
const html=fs.readFileSync(path.join(__dirname,"../index.html"),"utf8");
const code=html.slice(html.indexOf("function timelineOverlap("),html.indexOf("function timelineCollision("))+html.slice(html.indexOf("function freeSpawnLayer("),html.indexOf("function spawnLayer("));
const {freeSpawnLayer,freeSpawnBlock}=new Function(code+"\nreturn {freeSpawnLayer,freeSpawnBlock};")();
const clip=(layer,start=0,length=5)=>({layer,start,length});
const unlocked=()=>false;
test("spawn below a full interval, keeping the time and existing clips",()=>{
 const items=[clip(2,1,1),clip(3,4,3)],before=JSON.stringify(items);
 assert.equal(freeSpawnLayer(items,clip(2),unlocked),4);
 assert.equal(JSON.stringify(items),before);
 assert.equal(freeSpawnLayer(items,clip(2,2,2),unlocked),2);
 assert.equal(freeSpawnLayer(items,clip(0),unlocked),0);
});
test("skip locked destination layers and grow only within 512",()=>{
 assert.equal(freeSpawnLayer([clip(0)],clip(0),n=>n===1),2);
 assert.equal(freeSpawnLayer([],clip(0),n=>n===0),1);
 assert.equal(freeSpawnLayer([clip(510)],clip(510),unlocked),511);
 assert.equal(freeSpawnLayer([clip(511)],clip(511),unlocked),null);
 assert.equal(freeSpawnLayer([],clip(512),unlocked),null);
});
test("group copies shift together without changing relative layer spacing or time",()=>{
 const additions=[clip(1),clip(3)],items=[clip(1),clip(4)];
 assert.equal(freeSpawnBlock(items,additions,unlocked),2);
 assert.equal(freeSpawnBlock([],additions,n=>n===1),1);
 assert.equal(freeSpawnBlock([],additions,n=>n===3),1);
 assert.equal(freeSpawnBlock([],additions,unlocked),0);
 assert.equal(freeSpawnBlock([], [clip(1),clip(1)],unlocked),null);
 assert.equal(freeSpawnBlock([clip(511)],[clip(509),clip(511)],unlocked),null);
});
test("direct creation, paste, effects and JSON addition use auto placement while edits retain collision validation",()=>{
 assert.ok(html.includes("newClipTiming(start,len,requireSpawnLayer(start,len,track))"));
 assert.ok(html.includes("layerCount=Math.max(layerCount,timing.layer+1)"));
 assert.ok(html.includes("d.layer=target;layerCount=Math.max(layerCount,target+1)"));
 assert.ok(html.includes("emptyEffectCommand(position,target,maxTime,fps)"));
 assert.ok(html.includes("freeSpawnLayer(projected,item,layerLocked,limit)"));
 assert.ok(html.includes("timelineCollision(plans.map"));
 assert.ok(html.includes("freeSpawnBlock(clips,src.map"));
 assert.doesNotMatch(html.match(/async function addFiles\(files,track,start\)\{[\s\S]*?\n\}/)[0],/layerLocked\(track\)/);
 assert.doesNotMatch(html.match(/function pasteClip\(\)\{[\s\S]*?\n/)[0],/layerLocked\(layer\)/);
 assert.doesNotMatch(html.match(/function insertDockAsset\(assetId\)\{[\s\S]*?\n[\s\S]*?\n\}/)[0],/layerLocked\(layer\)/);
});

test("auto placement cannot cross a world boundary",()=>{
 assert.equal(freeSpawnLayer([clip(6)],clip(6),unlocked,7),null);
 assert.equal(freeSpawnLayer([clip(5)],clip(5),unlocked,7),6);
 assert.equal(freeSpawnLayer([],clip(7),unlocked,7),null);
});
