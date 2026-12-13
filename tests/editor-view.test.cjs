const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path");
const read=p=>fs.readFileSync(path.join(__dirname,"..",p),"utf8");
test("3D editor pose helpers keep source unchanged and constrain axes",async()=>{
 const m=read("engine/tokie-editor-view.mjs"),a=m.indexOf("export function transformedPose("),b=m.indexOf("export function mount(",a);const transformedPose=new Function(m.slice(a,b).replace("export ","")+"return transformedPose;")();
 const p={x:10,y:20,z:30,rx:0,ry:0,rz:0,scale:1};
 assert.deepEqual(transformedPose(p,"g","y",15,40,2,[1,0,0],[0,1,0]),{...p,y:50});
 assert.deepEqual(transformedPose(p,"g",null,15,40,2,[1,0,0],[0,1,0]),{...p,x:40,y:-60});
 assert.equal(transformedPose(p,"r","x",20,0,1,[],[]).rx,10);
 assert.equal(transformedPose(p,"s",null,10000,0,1,[],[]).scale,10);
 assert.equal(p.y,20);
});
test("editor selection hooks do not seek or change the recording camera",()=>{
 const h=read("index.html"),a=h.indexOf("function selectEditorItem("),b=h.indexOf("function commitEditorPose(",a);
 const s=h.slice(a,b);assert.ok(s.includes("select(c,true)"));assert.ok(s.includes("toggleGroupSelection(c)"));assert.doesNotMatch(s,/setPosition\(|projectCamera\s*=|cameraView\s*=/);
 assert.match(h,/function paintGroupSelection\(\)[^\n]+syncEditorSelection\(\)/);
 assert.ok(h.includes('captionMeshDebugToggle'));assert.ok(h.includes('tokie-caption3d-debug-preview.mjs'));
});
test("editor transform uses existing guarded history and does not alter camera",()=>{
 const h=read("index.html"),a=h.indexOf("function editorCanTransform("),b=h.indexOf("function refreshCaptionDebug(",a);
 const s=h.slice(a,b);for(const guard of ["layerClipLocked(c)","workspaceAnimation","groupSelection.size!==1","beginNormalHistory()","finishNormalHistory(before","TokieCamera.worldPoseToLegacy"])assert.ok(s.includes(guard),guard);
 assert.doesNotMatch(s,/projectCamera\s*=|cameraView\s*=/);
});
