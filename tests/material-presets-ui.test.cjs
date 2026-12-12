const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path");
const materials=require("../engine/tokie-materials.js");

function harness(initial="[]"){
 const values=new Map([["tokie.materialPresets.v1",initial]]),select={children:[],options:[],value:"",replaceChildren(...nodes){this.children=nodes;this.options=nodes.flatMap(node=>node.options||[node]);},append(...nodes){this.children.push(...nodes);this.options.push(...nodes);}},document={createElement(tag){return {tag,children:[],options:[],append(...nodes){this.children.push(...nodes);this.options.push(...nodes);}};}},localStorage={getItem:key=>values.get(key)??null,setItem:(key,value)=>values.set(key,String(value))},by=id=>id==="materialPreset"?select:null,Option=class{constructor(text,value){this.textContent=text;this.value=value;}};
 const html=fs.readFileSync(path.join(__dirname,"../index.html"),"utf8"),start=html.indexOf('const materialPresetStorageKey="tokie.materialPresets.v1"'),end=html.indexOf("function materialControls(",start);
 assert.ok(start>=0&&end>start,"material preset UI source exists");
 const source=html.slice(start,end)+"\nreturn {readCustomMaterialPresets,refreshMaterialPresetOptions,saveCustomMaterialPresets,materialPresetName,storeMaterialPreset,exportMaterialPreset,get presets(){return customMaterialPresets;}};";
 const api=new Function("TokieMaterials","localStorage","document","by","Option",source)(materials,localStorage,document,by,Option);
 return {api,values,select,localStorage};
}

test("custom material presets persist, overwrite by name, and validate imports",()=>{
 const {api,values,select}=harness(),gold=materials.preset("gold"),silver=materials.preset("silver");
 assert.equal(api.storeMaterialPreset("Crystal",gold),0);
 assert.equal(JSON.parse(values.get("tokie.materialPresets.v1")).length,1);
 api.refreshMaterialPresetOptions("user:0");assert.equal(select.value,"user:0");
 assert.equal(api.storeMaterialPreset("Crystal",silver),0,"same name replaces in place");
 assert.equal(api.presets.length,1);assert.equal(api.presets[0].material.color,silver.color);
 assert.throws(()=>api.materialPresetName("  "));
 assert.throws(()=>api.storeMaterialPreset("invalid",{...gold,unknownField:1}));
 for(let i=1;i<50;i++)api.storeMaterialPreset("preset-"+i,gold);
 assert.equal(api.presets.length,50);assert.throws(()=>api.storeMaterialPreset("overflow",gold),/50件/);
});

test("failed local storage write does not change the in-memory preset list",()=>{
 const {api,localStorage}=harness(),gold=materials.preset("gold");api.storeMaterialPreset("Saved",gold);localStorage.setItem=()=>{throw Error("quota");};
 assert.throws(()=>api.storeMaterialPreset("Unsaved",gold),/quota/);assert.deepEqual(api.presets.map(row=>row.name),["Saved"]);
});

test("custom material preset storage drops malformed and duplicate entries",()=>{
 const data=JSON.stringify([
  {name:" ok ",material:materials.preset("crystal")},
  {name:"ok",material:materials.preset("gold")},
  {name:"bad",material:{unknown:1}},
  {name:"",material:materials.preset("silver")}
 ]),{api}=harness(data);
 assert.deepEqual(api.presets.map(row=>row.name),["ok"]);
 assert.equal(api.presets[0].material.text3D,true);
});

test("material UI wires save, JSON export/import and applied project material",()=>{
 const html=fs.readFileSync(path.join(__dirname,"../index.html"),"utf8");
 for(const marker of [
  'id="materialPresetSave"','id="materialPresetExport"','id="materialPresetImport"',
  'data.schema!=="tokie-material-preset/1"','commitMaterial(find(),materialDraft())',
  'c.material?TokieMaterials.normalize(c.material)'
 ])assert.ok(html.includes(marker),marker);
});

 test("V6 hides obsolete shape controls without discarding legacy preset values",()=>{
 const html=fs.readFileSync(path.join(__dirname,"../index.html"),"utf8");
 for(const key of ["bevelSegments","sectionSpacing"]){assert.equal(materials.shapeControlVisible(key,"v6"),false);assert.equal(materials.shapeControlVisible(key,"v5"),true);}
 for(const key of ["text3D","extrusionDepth","bevelEnabled","bevelSize","bevelThickness","bevelColor"])assert.equal(materials.shapeControlVisible(key,"v6"),true);
 const start=html.indexOf("function materialDraft()"),end=html.indexOf("function materialPresetName",start),base=materials.normalize({bevelSegments:7,sectionSpacing:3,bevelSize:3});
 const input={dataset:{materialProp:"bevelSize"},value:"1.2"};
 const draft=new Function("TokieMaterials","materialDraftBase","materialGroup",html.slice(start,end)+";return materialDraft();")(materials,base,{querySelectorAll:()=>[input]});
 assert.equal(draft.bevelSize,1.2);assert.equal(draft.bevelSegments,7);assert.equal(draft.sectionSpacing,3);
 assert.ok(html.includes("if(!TokieMaterials.shapeControlVisible(key,TokieModelPreview.caption3DVersion()))continue;"));
});

test("bevel geometry depth remains editable in the normal inspector in both material modes",()=>{
 const html=fs.readFileSync(path.join(__dirname,"../index.html"),"utf8");
 const start=html.indexOf("function materialDraft()"),end=html.indexOf("function materialPresetName",start);
 for(const mode of ["common","individual"]){
  const base=materials.normalize({faceMaterialMode:mode,bevelThickness:2,bevelOpticalThickness:70,bevelPbrOverride:true});
  assert.equal(materials.shapeControlVisible("bevelThickness","v6"),true);
  assert.equal(materials.faceControlVisible("bevelThickness",base),true);
  assert.equal(materials.surfaceField("bevelThickness"),null);
  const input={dataset:{materialProp:"bevelThickness"},value:"3.5"};
  const draft=new Function("TokieMaterials","materialDraftBase","materialGroup",html.slice(start,end)+";return materialDraft();")(materials,base,{querySelectorAll:()=>[input]});
  assert.equal(draft.bevelThickness,3.5);assert.equal(draft.bevelOpticalThickness,70);
 }
});

test("all built-in material presets including ice remain in the inspector",()=>{
 const {select}=harness();
 for(const [key,label] of Object.entries(materials.names)){
  assert.ok(select.options.some(o=>o.value===key&&o.textContent===label),key);
  assert.deepEqual(materials.normalize(materials.preset(key)),materials.preset(key));
 }
 assert.equal(materials.names.ice,"氷");assert.equal(materials.preset("ice").textureStyle,"facets");
 assert.equal(materials.preset("ice").transmission,62);
});
