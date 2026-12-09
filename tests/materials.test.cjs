
const test=require("node:test"),assert=require("node:assert/strict"),m=require("../engine/tokie-materials.js"),cli=require("../engine/tokie-commands.js");
test("material presets and validation",()=>{
 for(const key of Object.keys(m.names)){const p=m.preset(key);assert.deepEqual(m.normalize(p),p);}
 assert.equal(m.preset("glass").transmission,65);
 assert.equal(m.preset("metal").metallic,90);
 assert.throws(()=>m.normalize({roughness:101}));assert.throws(()=>m.normalize({emissionColor:"red"}));assert.throws(()=>m.normalize({unknown:1}));
 assert.throws(()=>m.normalize({receiveLight:"true"}));assert.throws(()=>m.preset("constructor"));
});
test("legacy lighting stays identical; materials change response and preserve source alpha",()=>{
 assert.deepEqual(m.appearance(null,[.25,0,1]),{slope:[.75,1,0],intercept:[.25,0,1],opacity:1});
 const glass=m.appearance(m.preset("glass"),[.6,.6,.6]);assert.equal(glass.opacity,.35);
 const matte=m.appearance(m.preset("matte"),[.6,.6,.6]),metal=m.appearance(m.preset("metal"),[.6,.6,.6]);assert.notDeepEqual(matte,metal);
 const off=m.appearance(m.normalize({receiveLight:false}),[1,1,1]);assert.deepEqual(off.intercept,[0,0,0]);
 const glow=m.appearance(m.preset("emissive"),[0,0,0]);assert.ok(glow.intercept[2]>0);
 for(const name of Object.keys(m.names)){const a=m.appearance(m.preset(name),[1,1,1]);assert.ok([...a.slope,...a.intercept,a.opacity].every(v=>v>=0&&v<=1));}
});
test("material commands and integrated save/restore/export hooks",()=>{
 assert.equal(cli.parse("/material @s preset glass").name,"material");
 assert.equal(m.commandValue("roughness","20"),20);assert.equal(m.commandValue("receiveLight","false"),false);
 assert.throws(()=>m.commandValue("metallic","NaN"));
 const fs=require("node:fs"),path=require("node:path"),h=fs.readFileSync(path.join(__dirname,"../index.html"),"utf8");
 for(const marker of ['engine/tokie-materials.js','["material",[materialGroup]]','materialRefresh(c);','TokieMaterials.appearance(c.material,rgb)','state.material=TokieMaterials.normalize(c.material)','c.material=TokieMaterials.normalize(state.material)','d.material=TokieMaterials.normalize(c.material)','"light","material","groupPath"','material:TokieMaterials.normalize(c.material)'])assert.ok(h.includes(marker),marker);
 for(const m of h.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi))if(!/\bsrc\s*=/.test(m[1])&&!/\btype\s*=\s*["'](?:application\/json|module)/i.test(m[1]))assert.doesNotThrow(()=>new Function(m[2]));
 assert.ok(fs.readFileSync(path.join(__dirname,"../scripts/render_browser.py"),"utf8").includes('c.pop("material",None)'));
 assert.ok(fs.readFileSync(path.join(__dirname,"../scripts/render_project.py"),"utf8").includes("material requires Chromium browser renderer"));
});
