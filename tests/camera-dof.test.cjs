const test=require("node:test"),assert=require("node:assert/strict"),C=require("../engine/tokie-camera.js"),S=require("../engine/tokie-slider.js"),M=require("../engine/tokie-mobile-export.js"),fs=require("node:fs"),path=require("node:path");
test("old cameras default to disabled depth of field",()=>{
 const {focusDistance,focusRange,dofBlur,...legacy}=C.defaultItem();
 assert.equal(C.cameraItem(legacy).dofBlur,0);assert.equal(C.depthOfField(500,C.cameraItem(legacy)),0);
 assert.throws(()=>C.cameraItem({...legacy,dofBlur:51}));
});
test("focus band and smooth symmetric foreground/background falloff",()=>{
 const rig={...C.defaultItem(),focusDistance:2000,focusRange:500,dofBlur:20};
 for(const d of [1750,2000,2250])assert.equal(C.depthOfField(d,rig),0);
 for(const d of [1625,2375])assert.equal(C.depthOfField(d,rig),10);
 for(const d of [1500,2500,5000])assert.equal(C.depthOfField(d,rig),20);
 assert.equal(C.depthOfField(-1,rig),0);
 const a=C.itemViewPoint({x:0,y:0,z:0},rig),b=C.itemViewPoint({x:0,y:0,z:500},rig);
 assert.equal(C.depthOfField(a.distance,rig),0);assert.equal(C.depthOfField(b.distance,rig),20);
 const compressed=C.compressedRenderItem(rig,10);assert.equal(C.depthOfField(237.5,compressed),10);
 const keys=[{time:0,frame:{...rig,focusDistance:1000},ease:"linear"},{time:2,frame:rig,ease:"linear"}];
 assert.equal(C.sampleItem(C.cameraItem({...rig,keys}),1).focusDistance,1500);
 assert.deepEqual(S.baseRange("focusDistance",0,1e12),[0,2000]);
});
test("render and export use the same center distance; solid surface metadata is optional",()=>{
 const h=fs.readFileSync(path.join(__dirname,"../index.html"),"utf8");
 for(const s of ['"被写界深度（簡易）"','TokieCamera.depthOfField(d,rig)','row.dofBlur=TokieCamera.depthOfField(d,row.rig)','row.dofBlur=TokieCamera.depthOfField(TokieCamera.itemViewPoint'])assert.ok(h.includes(s),s);
 const el={tagName:"CANVAS",width:100,height:100,style:{opacity:"1",zIndex:"2"},dataset:{dofBlur:"12"}};
 assert.equal(M.solidRows({children:[el]})[0].dofBlur,12);
});
