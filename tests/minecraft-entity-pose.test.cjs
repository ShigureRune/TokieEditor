const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path"),model=require("../engine/tokie-model-preview.js"),mc=require("../engine/minecraft-ui-importer.js");
function png(){const b=Buffer.alloc(33);Buffer.from([137,80,78,71,13,10,26,10]).copy(b);b.writeUInt32BE(13,8);b.write("IHDR",12);b.writeUInt32BE(64,16);b.writeUInt32BE(32,20);return b;}
function glb(doc){const raw=Buffer.from(JSON.stringify(doc)),n=(raw.length+3)&~3,total=28+n,b=Buffer.alloc(total);b.writeUInt32LE(0x46546c67,0);b.writeUInt32LE(2,4);b.writeUInt32LE(total,8);b.writeUInt32LE(n,12);b.writeUInt32LE(0x4e4f534a,16);b.fill(32,20,20+n);raw.copy(b,20);b.writeUInt32LE(0,20+n);b.writeUInt32LE(0x004e4942,24+n);return b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength);}
test("v0.10 entity GLB exposes stable part names",()=>{
 const buffer=mc.entityGLB(mc.entityPreset("assets/minecraft/textures/entity/creeper/creeper.png"),png()),names=model.entityParts(buffer);assert.equal(names.length,6);assert.ok(names.includes("head"));assert.ok(names.includes("body"));
});
test("hierarchy preserves named parent relationships for indented editor selection",()=>{
 const buffer=glb({asset:{version:"2.0",generator:"Tokie Entity Cuboids"},scene:0,scenes:[{nodes:[0]}],nodes:[{name:"body",children:[1]},{name:"head"}]}),rows=model.entityHierarchy(buffer);assert.deepEqual(rows,[{name:"body",parent:null,depth:0,index:0},{name:"head",parent:"body",depth:1,index:1}]);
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
test("pose transforms keep GLB rest transforms and apply translation and relative scale",()=>{
 const vector=(x,y,z)=>({x,y,z,clone(){return vector(this.x,this.y,this.z)},copy(v){this.x=v.x;this.y=v.y;this.z=v.z;return this}}),quat={clone(){return {...this,clone:this.clone,copy:this.copy,multiply:this.multiply}},copy(){return this},multiply(){return this},setFromEuler(){return this}};
 const obj={quaternion:quat,position:vector(2,3,4),scale:vector(2,2,2)},joints=new Map([["head",{object:obj,rest:quat.clone(),restPosition:obj.position.clone(),restScale:obj.scale.clone()}]]),T={Euler:class{set(){}},Quaternion:class{setFromEuler(){return this}}};
 model.applyEntityPose(joints,[{part:"head",rotation:[0,0,0],translation:[1,-2,3],scale:[.5,2,1]}],T);assert.deepEqual([obj.position.x,obj.position.y,obj.position.z],[3,1,7]);assert.deepEqual([obj.scale.x,obj.scale.y,obj.scale.z],[1,4,2]);model.applyEntityPose(joints,[],T);assert.deepEqual([obj.position.x,obj.position.y,obj.position.z],[2,3,4]);assert.deepEqual([obj.scale.x,obj.scale.y,obj.scale.z],[2,2,2]);
});
test("pose persists in existing clip effect pipeline and participates in render cache",()=>{
 const html=fs.readFileSync(path.join(__dirname,"../index.html"),"utf8"),renderer=fs.readFileSync(path.join(__dirname,"../engine/tokie-model-preview.js"),"utf8");
 for(const fragment of ['entityMotion:"0.13.0"','TokieModelPreview.entityHierarchy','finishNormalHistory(before,mode==="key"?"エンティティモーションキー"','mcPoseKeyDelete','effects:effectCopy(c.workspaceEffects||{})','workspaceEffects:effectCopy(c.effects)','entityPose:minecraftFeatureEnabled("entityPose")','entityMotion:minecraftFeatureEnabled("entityMotion")','timelineTime:position','TokieModelPreview.normalizeEntityMotion(v)'])assert.ok(html.includes(fragment),fragment);
 assert.ok(renderer.includes("row.entityPose??null"));assert.ok(renderer.includes("row.entityMotion??null"));assert.ok(renderer.includes("applyEntityPose(n.loaded.entityJoints,row.entityPose,n.loaded.T,animation??[])"));
});
