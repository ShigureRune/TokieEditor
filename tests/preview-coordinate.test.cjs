const test=require("node:test"),assert=require("node:assert/strict"),Coordinates=require("../engine/tokie-preview-coordinates.js"),fs=require("node:fs"),path=require("node:path");
const html=fs.readFileSync(path.join(__dirname,"../index.html"),"utf8");
test("preview screen coordinates map to centered project coordinates with legacy Y-down",()=>{
 const rect={left:100,top:50,width:400,height:200};
 assert.deepEqual(Coordinates.fromClient(300,150,rect,1920,1080),{x:0,y:0});
 assert.deepEqual(Coordinates.fromClient(100,50,rect,1920,1080),{x:-960,y:-540});
 assert.deepEqual(Coordinates.fromClient(200,100,rect,1280,720),{x:-320,y:-180});
 assert.deepEqual(Coordinates.fromClient(300,100,rect,1920,1080),{x:0,y:-270});
});
test("preview coordinate mapping rejects out-of-bounds and invalid geometry",()=>{
 const rect={left:10,top:20,width:0,height:100};
 assert.equal(Coordinates.fromClient(10,20,rect,1920,1080),null);
 assert.equal(Coordinates.fromClient(110,21,{left:10,top:20,width:100,height:50},1920,1080),null);
 assert.equal(Coordinates.fromClient(11,21,{left:10,top:20,width:100,height:50},0,1080),null);
});
test("2D coordinate copy is limited to the regular project preview",()=>{
 assert.match(html,/screen\.addEventListener\("contextmenu"/);
 assert.match(html,/function canCopyPreviewCoordinates\(\)/);
 assert.match(html,/return projectMode&&!ymDocument&&!presetEdit&&!mobileQuery\.matches&&initialOrthographic&&!cameraView\.enabled&&!hasProjectCamera\(\)&&!previewHasActive3D\(\)/);
 assert.match(html,/materialRenderSettings\(c\)\?\.text3D/);
 assert.match(html,/navigator\.clipboard\.writeText\(value\)/);
});
