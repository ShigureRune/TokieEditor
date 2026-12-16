
const test=require("node:test"),assert=require("node:assert/strict"),m=require("../engine/tokie-materials.js"),cli=require("../engine/tokie-commands.js");
test("material presets and validation",()=>{
 for(const key of Object.keys(m.names)){const p=m.preset(key);assert.deepEqual(m.normalize(p),p);}
 assert.equal(m.preset("glass").transmission,65);
 assert.equal(m.preset("metal").metallic,90);
 assert.throws(()=>m.normalize({roughness:101}));assert.throws(()=>m.normalize({emissionColor:"red"}));assert.throws(()=>m.normalize({unknown:1}));
 assert.throws(()=>m.normalize({receiveLight:"true"}));assert.throws(()=>m.preset("constructor"));
});
test("fallback illumination multiplies RGB without lifting black; material response and alpha are preserved",()=>{
 assert.deepEqual(m.appearance(null,[.25,0,1]),{slope:[1.25,1,2],intercept:[0,0,0],opacity:1});
 const glass=m.appearance(m.preset("glass"),[.6,.6,.6]);assert.equal(glass.opacity,.35);
 const matte=m.appearance(m.preset("matte"),[.6,.6,.6]),metal=m.appearance(m.preset("metal"),[.6,.6,.6]);assert.notDeepEqual(matte,metal);
 const off=m.appearance(m.normalize({receiveLight:false}),[1,1,1]);assert.deepEqual(off.intercept,[0,0,0]);
 const glow=m.appearance(m.preset("emissive"),[0,0,0]);assert.ok(glow.intercept[2]>0);
 for(const name of Object.keys(m.names)){const a=m.appearance(m.preset(name),[1,1,1]);assert.ok(a.slope.every(v=>v>=0&&v<=2));assert.ok([...a.intercept,a.opacity].every(v=>v>=0&&v<=1));}
 for(const material of [null,m.preset("matte"),m.preset("metal"),m.normalize({receiveLight:false})]){
  assert.deepEqual(m.appearance(material,[1,1,1]).intercept,[0,0,0]);
 }
 assert.deepEqual(m.appearance(null,[0,0,0]),{slope:[1,1,1],intercept:[0,0,0],opacity:1});
 assert.deepEqual(m.appearance(m.normalize({receiveLight:false}),[1,1,1]),m.appearance(m.normalize({receiveLight:false}),[0,0,0]));
});
test("material commands and integrated save/restore/export hooks",()=>{
 assert.equal(cli.parse("/material @s preset glass").name,"material");
 assert.equal(m.commandValue("roughness","20"),20);assert.equal(m.commandValue("receiveLight","false"),false);
 assert.throws(()=>m.commandValue("metallic","NaN"));
 const fs=require("node:fs"),path=require("node:path"),h=fs.readFileSync(path.join(__dirname,"../index.html"),"utf8");
 for(const marker of ['engine/tokie-materials.js','["material",[materialGroup]]','materialRefresh(c);','TokieLightRender.materialResponse(material,rgb,disableStudio,spatial,TokieMaterials.appearance)','state.material=TokieMaterials.normalize(c.material)','c.material=TokieMaterials.normalize(state.material)','d.material=TokieMaterials.normalize(c.material)','"light","cameraItem","compression","material","groupPath"','material:TokieMaterials.normalize(c.material)'])assert.ok(h.includes(marker),marker);
 for(const m of h.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi))if(!/\bsrc\s*=/.test(m[1])&&!/\btype\s*=\s*["'](?:application\/json|module|importmap)/i.test(m[1]))assert.doesNotThrow(()=>new Function(m[2]));
 assert.ok(fs.readFileSync(path.join(__dirname,"../scripts/render_browser.py"),"utf8").includes('c.pop("material",None)'));
 assert.ok(fs.readFileSync(path.join(__dirname,"../scripts/render_project.py"),"utf8").includes("material requires Chromium browser renderer"));
});

const lights=require("../engine/tokie-lights.js"),lr=require("../engine/tokie-light-render.js");
test("shadow follows the dominant eligible light and respects targets",()=>{
 const pt={x:50,y:0,z:0};
 const make=(props)=>({item:lights.create("point",{targetMode:"items",x:0,y:0,z:0,range:200,shadows:true,...props}),time:0});
 const row=make({shadowDistance:40,shadowSoftness:12,shadowStrength:80});
 const s=lr.shadowFor([row],3,pt);
 assert.equal(s.x,40);assert.equal(s.y,0);assert.equal(s.blur,12);assert.ok(s.alpha>0&&s.alpha<1);
 assert.equal(lr.shadowFor([make({shadows:false})],3,pt),null);
 assert.equal(lr.shadowFor([make({targetMode:"selected",targetIds:"7"})],3,pt),null);
 assert.equal(lr.shadowFor([make({range:10})],3,pt),null);
 assert.ok(lr.shadowFor([{...make({targetMode:"scene"}),layer:2}],3,pt,1));
 assert.equal(lr.shadowFor([{...make({targetMode:"scene"}),layer:2}],3,pt,2),null);
 const oblique=lr.shadowFor([make({z:100,shadowDistance:40,range:600})],3,pt);
 assert.equal(oblique.x,40);assert.ok(oblique.alpha>.1);
 assert.equal(lr.shadowFor([row,make({x:100,intensity:1000,shadowStrength:100,shadowDistance:60})],3,pt).x,-60);
 const local=lr.localShadow(s,90,200);
 assert.ok(Math.abs(local.x)<1e-8);assert.equal(local.y,-20);assert.equal(local.blur,6);
 assert.equal(lights.keyFields("point").includes("shadowSoftness"),true);
 assert.equal(lights.schema("ambient").shadows,undefined);
});
test("mirror is opt-in, validates settings and preserves old material defaults",()=>{
 assert.equal(m.reflection(m.preset("metal")),null);
 assert.equal(m.reflection(null),null);
 assert.deepEqual(m.reflection(m.normalize({reflectionStrength:50,reflectionGap:12,reflectionFade:100})),{opacity:.5,gap:12,farOpacity:0});
 assert.equal(m.normalize({}).castShadow,true);assert.equal(m.normalize({castShadow:false}).castShadow,false);assert.throws(()=>m.normalize({reflectionGap:201}));
 assert.equal(m.commandValue("castShadow","true"),true);
 const h=require("node:fs").readFileSync(require("node:path").join(__dirname,"../index.html"),"utf8");
 for(const marker of ['applyMaterialExtras(el,c,groupLook)','removeProperty("-webkit-box-reflect")','TokieLightRender.shadowFor(objectLightRows,c.id,point,c.layer)','drop-shadow(','TokieMaterials.reflection(p)','setProperty("-webkit-box-reflect"'])assert.ok(h.includes(marker),marker);
});

test("section spacing is backward compatible and validated",()=>{
 const M=require("../engine/tokie-materials.js");
 assert.equal(M.normalize({}).sectionSpacing,1);
 assert.equal(M.normalize({sectionSpacing:3.25}).sectionSpacing,3.25);
 assert.throws(()=>M.normalize({sectionSpacing:5}));
 assert.throws(()=>M.normalize({sectionSpacing:0}));
});

test("V6 common material resolves from front without losing individual values",()=>{
 const legacy=m.normalize({color:"#123456",sideColor:"#abcdef",bevelColor:"#ff0000",roughness:38,metallic:80});
 assert.equal(legacy.faceMaterialMode,"individual");assert.equal(legacy.sidePbrOverride,false);assert.equal(legacy.sideRoughness,38);
 assert.equal(m.facePBR(legacy,"side").color,"#abcdef");assert.equal(m.facePBR(legacy,"side").roughness,38);
 const individual=m.normalize({...legacy,sidePbrOverride:true,sideRoughness:12,bevelPbrOverride:true,bevelMetallic:25});
 const common=m.normalize({...individual,faceMaterialMode:"common"});
 for(const face of ["side","bevel"]){assert.equal(m.facePBR(common,face).color,common.color);assert.equal(m.facePBR(common,face).roughness,38);assert.equal(m.facePBR(common,face).metallic,80);assert.equal(m.faceControlVisible(face+"Color",common),false);}
 const restored=m.normalize({...common,faceMaterialMode:"individual"});
 assert.deepEqual(restored,individual);assert.equal(m.facePBR(restored,"side").roughness,12);assert.equal(m.facePBR(restored,"bevel").metallic,25);
 assert.equal(m.faceControlVisible("sideRoughness",restored),true);assert.equal(m.faceControlVisible("sideRoughness",legacy),false);
 assert.equal(m.shapeControlVisible("sidePbrOverride","v5"),false);assert.equal(m.shapeControlVisible("sideColor","v5"),true);
 assert.throws(()=>m.normalize({faceMaterialMode:"bad"}));assert.throws(()=>m.normalize({sideRoughness:101}));
});

test("V6 geometry bevel depth and optical thickness are independent in both modes",()=>{
 assert.equal(m.schema.bevelThickness.label,"ベベル深さ px");
 assert.equal(m.schema.bevelThickness.max,32);
 assert.equal(m.schema.bevelOpticalThickness.label,"光の厚み");
 assert.equal(m.schema.bevelOpticalThickness.max,256);
 assert.equal(m.surfaceField("bevelThickness"),null);
 assert.equal(m.surfaceField("bevelOpticalThickness"),"bevel");
 assert.equal(m.normalize({thickness:9}).bevelThickness,2);
 for(const mode of ["common","individual"]){
  const p=m.normalize({faceMaterialMode:mode,bevelThickness:2.5,thickness:7,bevelOpticalThickness:40,bevelPbrOverride:true});
  assert.equal(p.bevelThickness,2.5);
  assert.equal(m.faceControlVisible("bevelThickness",p),true);
  assert.equal(m.faceControlVisible("bevelOpticalThickness",p),mode==="individual");
  assert.equal(m.facePBR(p,"bevel").thickness,mode==="common"?7:40);
  assert.deepEqual(m.normalize(p),p);
 }
 assert.equal(m.shapeControlVisible("bevelThickness","v5"),true);
 assert.throws(()=>m.normalize({bevelThickness:33}));
 const migrated=m.normalize({bevelThickness:40,bevelPbrOverride:true});
 assert.equal(migrated.bevelThickness,2);assert.equal(migrated.bevelOpticalThickness,40);
 assert.equal(m.normalize({bevelThickness:3,bevelPbrOverride:true,thickness:6}).bevelThickness,3);
});
