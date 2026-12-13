const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path");
const h=fs.readFileSync(path.join(__dirname,"../index.html"),"utf8"),Camera=require("../engine/tokie-camera.js"),Look=require("../engine/tokie-look-at.js");
test("look-at camera projects compressed world target to center with roll",()=>{const raw={...Camera.defaultItem(),x:100,y:40,z:500,rotationZ:35},rig=Camera.compressedRenderItem(raw,10),p={x:12,y:6,z:-5},aim=Look.camera(rig,p),out=Camera.compressedRenderItem({...raw,rotationX:aim.rotationX,rotationY:aim.rotationY},10),v=Camera.worldItemViewPoint(p,out);assert.ok(Math.abs(v.x)<1e-8,JSON.stringify(v));assert.ok(Math.abs(v.y)<1e-8,JSON.stringify(v));assert.ok(v.distance>0);});
test("look-at UI, persistence and preview hooks are present",()=>{for(const marker of ['cameraItemGroup.append(lookAtGroup)','function lookAtTargetFor(c)','TokieLookAt.camera(rig,a.target','lookAt:lookAtSettings(c)','state.lookAt=lookAtSettings(c)','lookAt はカメラ専用です。'])assert.ok(h.includes(marker),marker);});

test("no independent look-at timeline item",()=>{assert.ok(!h.includes('id="tlLookAt"'));assert.ok(!h.includes('add("lookat"'));});
