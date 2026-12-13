const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path"),M=require("../engine/tokie-materials.js"),P=require("../engine/tokie-model-preview.js");
test("solid media opt-in, validation and old data",()=>{
 assert.equal(M.normalize({}).media3D,false);
 for(const k of ["image","video","psd"]){const v=M.commandMaterial({media3D:true,mediaDepth:80,mediaSideColor:"#112233"},k);assert.equal(v.mediaDepth,80);assert.equal(v.media3D,true);}
 assert.throws(()=>M.commandMaterial({mediaDepth:257},"image"));assert.throws(()=>M.commandMaterial({media3D:true},"text"));
 assert.equal(M.preset("gold").text3D,true);
});
test("solid geometry has separate four sides and two textured caps",()=>{
 class BoxGeometry{constructor(...args){this.args=args;}}
 assert.deepEqual(P.mediaSolidGeometry({BoxGeometry}).args,[1,1,1]);
 assert.deepEqual(P.mediaSolidMaterials("s","f"),["s","s","s","s","f","f"]);
});
test("solid preview and export do not silently export flattened media",()=>{
 const h=fs.readFileSync(path.join(__dirname,"../index.html"),"utf8");
 for(const s of ["solidMediaEnabled(c)","solidMedia:true","renderedSolidMedia.has(c.id)","板状3D素材は現時点ではPC領域キャプチャまたはChromium書き出し専用"])assert.ok(h.includes(s),s);
});
