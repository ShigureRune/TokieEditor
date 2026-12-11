const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path"),model=require("../engine/tokie-model-preview.js"),mc=require("../engine/minecraft-ui-importer.js");
function png(){const b=Buffer.alloc(33);Buffer.from([137,80,78,71,13,10,26,10]).copy(b);b.writeUInt32BE(13,8);b.write("IHDR",12);b.writeUInt32BE(64,16);b.writeUInt32BE(32,20);return b;}
test("v0.10 entity GLB exposes stable part names",()=>{
 const buffer=mc.entityGLB(mc.entityPreset("assets/minecraft/textures/entity/creeper/creeper.png"),png()),names=model.entityParts(buffer);assert.equal(names.length,6);assert.ok(names.includes("head"));assert.ok(names.includes("body"));
});
test("pose validation rejects duplicates, invalid angles and names",()=>{
 const p={part:"head",rotation:[90,0,-180]};assert.deepEqual(model.normalizeEntityPose([p]),[p]);assert.throws(()=>model.normalizeEntityPose([p,p]));assert.throws(()=>model.normalizeEntityPose([{...p,rotation:[181,0,0]}]));assert.throws(()=>model.normalizeEntityPose([{...p,part:"bad/name"}]));assert.throws(()=>model.normalizeEntityPose({}));
});
test("joint mapping uses glTF indices and rotation always starts from rest",()=>{
 const makeQ=v=>({v,clone(){return makeQ(this.v)},copy(q){this.v=q.v;return this},multiply(q){this.v+=q.v;return this},setFromEuler(e){this.v=e.x;return this}});
 const obj={name:"loader_renamed",quaternion:makeQ(1)},doc={asset:{generator:"Tokie Entity Cuboids"},nodes:[{name:"head"}]},root={traverse(fn){fn(obj)}};
 const joints=model.entityJoints(doc,new Map([[obj,{nodes:0}]]),root),T={Euler:class{set(x){this.x=x}},Quaternion:class{setFromEuler(e){this.v=e.x;return this;}}};
 assert.equal(joints.size,1);
 for(let i=0;i<2;i++){model.applyEntityPose(joints,[{part:"head",rotation:[90,0,0]}],T);assert.ok(Math.abs(obj.quaternion.v-(1+Math.PI/2))<1e-10);}
 model.applyEntityPose(joints,undefined,T);assert.equal(obj.quaternion.v,1);
 assert.equal(model.entityJoints({asset:{generator:"other"},nodes:doc.nodes},new Map([[obj,{nodes:0}]]),root).size,0);
});
test("pose persists in existing clip effect pipeline and participates in render cache",()=>{
 const html=fs.readFileSync(path.join(__dirname,"../index.html"),"utf8"),renderer=fs.readFileSync(path.join(__dirname,"../engine/tokie-model-preview.js"),"utf8");
 for(const fragment of ['entityPose:"0.11.0"','c.workspaceEffects.minecraftEntityPose=next','finishNormalHistory(before,"エンティティ部位ポーズ")','effects:effectCopy(c.workspaceEffects||{})','workspaceEffects:effectCopy(c.effects)','entityPose:minecraftFeatureEnabled("entityPose")'])assert.ok(html.includes(fragment),fragment);
 assert.ok(renderer.includes("row.entityPose??null"));assert.ok(renderer.includes("applyEntityPose(n.loaded.entityJoints,row.entityPose,n.loaded.T,animation??[])"));
});
