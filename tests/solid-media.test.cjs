const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path");
const M=require("../engine/tokie-materials.js"),P=require("../engine/tokie-model-preview.js");

test("solid media is opt-in, bounded, and restricted to visual media",()=>{
 const defaults=M.normalize({});assert.equal(defaults.media3D,false);assert.equal(defaults.mediaDepth,32);assert.equal(defaults.mediaSideColor,"#707070");
 for(const kind of ["image","video","psd"]){const p=M.commandMaterial({media3D:true,mediaDepth:80,mediaSideColor:"#112233"},kind);assert.equal(p.media3D,true);assert.equal(p.mediaDepth,80);assert.equal(p.mediaSideColor,"#112233");}
 assert.equal(M.commandMaterial({media3D:false},"text").media3D,false);
 assert.throws(()=>M.commandMaterial({media3D:true},"text"));assert.throws(()=>M.commandMaterial({mediaDepth:0},"image"));assert.throws(()=>M.commandMaterial({mediaDepth:257},"image"));assert.throws(()=>M.commandMaterial({mediaSideColor:"red"},"image"));
});

test("solid geometry retains box UVs and separates side material from textured caps",()=>{
 class BoxGeometry{constructor(...args){this.args=args;}}
 const geometry=P.mediaSolidGeometry({BoxGeometry});assert.deepEqual(geometry.args,[1,1,1]);
 assert.deepEqual(P.mediaSolidMaterials("side","texture"),["side","side","side","side","texture","texture"]);
});

test("solid media uses the existing PBR timeline, shared depth scope and fixed export checks",()=>{
 const h=fs.readFileSync(path.join(__dirname,"../index.html"),"utf8"),renderer=fs.readFileSync(path.join(__dirname,"../engine/tokie-model-preview.js"),"utf8");
 for(const s of ["function solidMediaEnabled(c)","solidMedia:true","mediaDepth:p.mediaDepth","sceneDepthScope(c)","screenMediaSolidRow(","videoPlaneState(el,a.url","missingSlabs=visible.filter(solidMediaEnabled)","nativeSnapshot()"] )assert.ok(h.includes(s),s);
 for(const s of ["new T.BoxGeometry(1,1,1)","new T.MeshStandardMaterial","mediaSolidMaterials(n.solidSide,n.pbrMaterial)","node.solidGeometry?.dispose()","node.solidSide?.dispose()"] )assert.ok(renderer.includes(s),s);
});

test("solid textured media retains supported alpha and opacity; reflective combinations stay on guarded paths",()=>{
 const fs=require("node:fs"),path=require("node:path"),lighting=fs.readFileSync(path.join(__dirname,"../engine/renderer/lighting.js"),"utf8"),html=fs.readFileSync(path.join(__dirname,"../index.html"),"utf8");
 for(const mode of ["cutout","blend"])assert.ok(P.imageAlphaSettings(mode).depthWrite=== (mode==="cutout"));
 const materials=P.mediaSolidMaterials({id:"side"},{id:"texturedFace",transparent:true,depthWrite:false});assert.equal(materials[4].id,"texturedFace");assert.equal(materials[5].id,"texturedFace");
 assert.ok(lighting.includes("tokieBaseCoverage = {transparent:base.transparent,alphaTest:base.alphaTest,depthWrite:base.depthWrite}"));assert.ok(lighting.includes("const transparent=coverage.transparent||opacity<1"));assert.ok(html.includes("if(!p||p.transmission||p.reflectionStrength)return null"));
});
