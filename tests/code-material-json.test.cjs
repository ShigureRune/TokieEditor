const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path");
const lights=require("../engine/tokie-lights.js"),materials=require("../engine/tokie-materials.js"),html=fs.readFileSync(path.join(__dirname,"../index.html"),"utf8");

function stringSet(name){
 const match=html.match(new RegExp("const "+name+"=new Set\\((\\[[^;]+\\])\\);"));
 assert.ok(match,"missing "+name);return new Set(JSON.parse(match[1]));
}
function planHarness({clips=[],ymDocument=null,particleAPI={}}={}){
 const start=html.indexOf("function planCodeEdits(source){"),end=html.indexOf("function countSubtitleOverlaps(items){",start);
 assert.ok(start>=0&&end>start,"planCodeEdits source is present");
 const number=(value,fallback=0)=>Number.isFinite(value)?value:fallback;
 const validateCodeNumber=(value,label,min,max,integer=false)=>{
  if(typeof value!=="number"||!Number.isFinite(value)||value<min||value>max||(integer&&!Number.isInteger(value)))throw Error(label+" invalid");
 };
 const validateCodeProps=(value,label)=>{
  if(!value||typeof value!=="object"||Array.isArray(value))throw Error(label+" invalid");
  const allowed=new Set(["x","y","z","rotationX","rotationY","scale","opacity","rotation","fontSize","color","bold","italic","underline","strike","font","lineHeight","letterSpacing","wrap","maxWidth","strokeWidth","strokeColor","align","basePoint"]);
  for(const key of Object.keys(value))if(!allowed.has(key))throw Error("unsupported prop "+key);
 };
 const codeMaterial=(raw,kind,label)=>{
  if(ymDocument)throw Error(label+" is unavailable in YMMP");
  return materials.commandMaterial(raw,kind);
 };
 const frame=value=>Math.round(value*60)/60;
 const plan=new Function(
  "hasProjectCamera","initialOrthographic","TokieLights","presetEdit","TokieMaterials","codeSetKeys","codePropKeys","codeMatchKeys","ymDocument","TokieCamera","frame","fps","maxTime","layerCount","clips","defaults","validateCodeNumber","validateCodeProps","resolveCodeTextStyle","codeMaterial","countSubtitleOverlaps","number","props","pruneSpecialAnimation","spatialField","minecraftParticleAllowed","validateWorkspaceAnimation","validateWorkspaceEffects","psdValidateSettings","EnvironmentParticles","mergeWorkspaceSettings","assets","audioItem","supportedSpatial","workspace3D","hasCodeTextAnimation","nativeObject","nativeString","minecraftFeatureEnabled","particleSettings","lightSettings","cameraItemSettings","effectCopy",
  "const parseSrt=()=>[{text:'SRT caption',start:0,length:1}];"+html.slice(start,end)+"return planCodeEdits;"
 )(
  ()=>false,true,lights,false,materials,stringSet("codeSetKeys"),stringSet("codePropKeys"),stringSet("codeMatchKeys"),ymDocument,require("../engine/tokie-camera.js"),frame,60,3600,4,clips,
  ()=>({fontSize:48,color:"#ffffff"}),validateCodeNumber,validateCodeProps,(_style,overrides)=>({...overrides}),codeMaterial,
  ()=>0,number,c=>c.props||{},()=>{},()=>false,()=>true,()=>{},()=>{},()=>{},particleAPI,()=>{},new Map(),()=>false,()=>false,()=>false,()=>false,
  (v,keys)=>{if(!v||typeof v!=="object"||Array.isArray(v)||Object.keys(v).some(k=>!keys.includes(k)))throw Error("invalid object");},value=>String(value),()=>false,()=>({}),c=>lights.create(c.light.lightType,c.light.props,c.light.keys||[]),c=>require("../engine/tokie-camera.js").cameraItem(c.cameraItem),value=>structuredClone(value)
 );
 return plan;
}

test("caption cut is accepted by add/set JSON and rejects invalid settings",()=>{
 const plan=planHarness();
 const add=plan('[{"add":[{"text":"B","start":0,"length":2,"layer":1,"material":{"preset":"gold","captionCutEnabled":true,"captionCutAxis":"z","captionCutPosition":25}}]}]');
 assert.equal(add.additions[0].material.captionCutAxis,"z");
 assert.equal(add.additions[0].material.captionCutPosition,25);
 const existing={id:8,kind:"text",text:"B",start:0,length:2,layer:1,props:{},workspaceAnimation:{},workspaceEffects:{}};
 const update=planHarness({clips:[existing]})('[{"match":{"id":8},"set":{"material":{"preset":"gold","captionCutEnabled":true,"captionCutInvert":true}}}]');
 assert.equal(update.plans[0][1].material.captionCutInvert,true);
 assert.throws(()=>plan('[{"add":[{"text":"B","start":0,"length":2,"layer":1,"material":{"captionCutPosition":101}}]}]'));
});

test("material JSON resolves built-in presets with validated per-field overrides",()=>{
 const gold=materials.commandMaterial({preset:"gold",metallic:65,roughness:28,outline1Width:2.5},"text");
 assert.equal(gold.text3D,true);assert.equal(gold.bevelEnabled,true);assert.equal(gold.metallic,65);assert.equal(gold.roughness,28);assert.equal(gold.outline1Width,2.5);
 assert.throws(()=>materials.commandMaterial({preset:"unknown"},"text"),/プリセット名/);
 assert.throws(()=>materials.commandMaterial({preset:"gold",bevelSize:99},"text"),/範囲/);
 assert.throws(()=>materials.commandMaterial({text3D:true},"image"),/テキストアイテム/);
});

test("add JSON creates a new caption with its material and set JSON updates it",()=>{
 const add=planHarness()('[{"add":[{"text":"極上の輝き","start":0,"length":3.5,"layer":2,"props":{"fontSize":96,"bold":true,"color":"#FFD36A"},"material":{"preset":"gold","metallic":65,"roughness":28}}]}]');
 assert.equal(add.additions.length,1);assert.equal(add.additions[0].material.text3D,true);assert.equal(add.additions[0].material.metallic,65);
 const existing={id:8,kind:"text",text:"極上の輝き",start:0,length:3,layer:2,props:{},workspaceAnimation:{},workspaceEffects:{}};
 const update=planHarness({clips:[existing]})('[{"match":{"id":8},"set":{"material":{"preset":"gold","metallic":60}}}]');
 assert.equal(update.plans[0][1].material.text3D,true);assert.equal(update.plans[0][1].material.metallic,60);
 const remove=planHarness({clips:[{...existing,material:materials.preset("gold")}]})('[{"match":{"id":8},"set":{"material":null}}]');
 assert.equal(Object.hasOwn(remove.plans[0][1],"material"),false);
 const srt=planHarness()('[{"addSrt":{"content":"stub","layer":2,"material":{"preset":"gold"}}}]');
 assert.equal(srt.additions[0].material.text3D,true);
 const lines=planHarness()('[{"addLines":{"content":"A\\nB","start":0,"length":1,"layer":2,"material":{"preset":"gold","metallic":65}}}]');
 assert.equal(lines.additions.length,2);assert.equal(lines.additions[1].material.metallic,65);
 assert.ok(html.includes('...(item.material?{material:TokieMaterials.normalize(item.material)}:{})'));
});

test("text material commands reject invalid targets and unsupported YMMP projects",()=>{
 const image={id:2,kind:"image",text:"",start:0,length:3,layer:1,props:{},workspaceAnimation:{},workspaceEffects:{}};
 assert.throws(()=>planHarness({clips:[image]})('[{"match":{"id":2},"set":{"material":{"preset":"gold"}}}]'),/テキストアイテム/);
 assert.throws(()=>planHarness({ymDocument:{}})('[{"add":[{"text":"Gold","start":0,"length":2,"layer":1,"material":{"preset":"gold"}}]}]'),/YMMP/);
});

test("existing light JSON fixture edits preserve other props, validate atomically and evaluate keys",()=>{
 const original={id:7,kind:"light",text:"tube",start:0,length:5,layer:2,props:{},workspaceAnimation:{},workspaceEffects:{},light:lights.createNew("fluorescent",{intensity:0,tubeLength:300})};
 const json=JSON.stringify([{match:{id:7,kind:"light"},set:{light:{props:{fixtureType:"trough",fixtureMount:"ceiling"},keys:[{field:"fixtureWidth",time:2,value:200,ease:"linear"}]}}}]);
 const next=planHarness({clips:[original]})(json).plans[0][1];
 assert.equal(next.light.props.fixtureType,"trough");assert.equal(next.light.props.tubeLength,300);
 assert.equal(lights.sample(next.light,1).props.fixtureWidth,150);
 assert.equal(original.light.props.fixtureType,"none");assert.equal(original.light.keys,undefined);
 assert.throws(()=>planHarness({clips:[original]})('[{"match":{"id":7},"set":{"light":{"props":{"fixtureType":"invalid"}}}}]'));
 assert.throws(()=>planHarness({clips:[original]})('[{"match":{"id":7},"set":{"light":{"props":{"fixtureWidth":999}}}}]'));
});

test("grass count can be set through the existing light JSON command",()=>{
 const original={id:7,kind:"light",text:"sky",start:0,length:5,layer:2,props:{},workspaceAnimation:{},workspaceEffects:{},light:lights.createSky("environment",{envGrassEnabled:true})};
 const next=planHarness({clips:[original]})(JSON.stringify([{match:{id:7},set:{light:{props:{envGrassCount:600000}}}}])).plans[0][1];
 assert.equal(next.light.props.envGrassCount,600000);assert.equal(original.light.props.envGrassCount,0);
 assert.throws(()=>planHarness({clips:[original]})('[{"match":{"id":7},"set":{"light":{"props":{"envGrassCount":600001}}}}]'));
});

test("grass appearance supports validated JSON edits and color keys",()=>{
 const original={id:7,kind:"light",text:"sky",start:0,length:5,layer:2,props:{},workspaceAnimation:{},workspaceEffects:{},light:lights.createSky("environment",{envGrassEnabled:true})};
 const cmd=[{match:{id:7},set:{light:{props:{envGrassRootColor:"#123456",envGrassWidth:70,envGrassPatchSize:500,envGrassSeasonal:true},
  keys:[{field:"envGrassTipColor",time:2,value:"#ff0000",ease:"linear"}]}}}];
 const next=planHarness({clips:[original]})(JSON.stringify(cmd)).plans[0][1];
 assert.equal(next.light.props.envGrassRootColor,"#123456");assert.equal(next.light.props.envGrassWidth,70);
 assert.equal(lights.sample(next.light,2).props.envGrassTipColor,"#ff0000");
 assert.throws(()=>planHarness({clips:[original]})('[{"match":{"id":7},"set":{"light":{"props":{"envGrassRootColor":"red"}}}}]'));
 assert.equal(original.light.props.envGrassWidth,40);
});

test("existing fluorescent JSON can edit startup and flicker without mutating source",()=>{
 const original={id:7,kind:"light",text:"tube",start:0,length:5,layer:2,props:{},workspaceAnimation:{},workspaceEffects:{},light:lights.createNew("fluorescent",{intensity:300})};
 const next=planHarness({clips:[original]})(JSON.stringify([{match:{id:7},set:{light:{props:{startupDuration:2,flickerRate:1,flickerAmount:20},keys:[{field:"flickerAmount",time:2,value:0,ease:"linear"}]}}}])).plans[0][1];
 assert.equal(next.light.props.intensity,300);
 assert.equal(next.light.props.startupDuration,2);
 assert.equal(lights.sample(next.light,1).props.flickerAmount,10);
 assert.equal(original.light.props.startupDuration,0);
 assert.throws(()=>planHarness({clips:[original]})('[{"match":{"id":7},"set":{"light":{"props":{"flickerRate":3}}}}]'));
});

test("existing tube bloom JSON edits preserve the original lamp",()=>{
 const original={id:7,kind:"light",text:"tube",start:0,length:5,layer:2,props:{},workspaceAnimation:{},workspaceEffects:{},light:lights.createNew("fluorescent",{intensity:300})};
 const next=planHarness({clips:[original]})(JSON.stringify([{match:{id:7},set:{light:{props:{tubeBloomStrength:80,tubeBloomRadius:300}}}}])).plans[0][1];
 assert.equal(next.light.props.intensity,300);assert.equal(next.light.props.tubeBloomStrength,80);
 assert.equal(original.light.props.tubeBloomStrength,0);
 assert.throws(()=>planHarness({clips:[original]})('[{"match":{"id":7},"set":{"light":{"props":{"tubeBloomStrength":101}}}}]'));
});

test("existing fluorescent JSON edits local fog scattering independently",()=>{
 const original={id:7,kind:"light",text:"tube",start:0,length:5,layer:2,props:{},workspaceAnimation:{},workspaceEffects:{},light:lights.createNew("fluorescent",{intensity:300})};
 const next=planHarness({clips:[original]})(JSON.stringify([{match:{id:7},set:{light:{props:{tubeFogStrength:80}}}}])).plans[0][1];
 assert.equal(next.light.props.intensity,300);assert.equal(next.light.props.tubeFogStrength,80);
 assert.equal(original.light.props.tubeFogStrength,0);
 assert.throws(()=>planHarness({clips:[original]})('[{"match":{"id":7},"set":{"light":{"props":{"tubeFogStrength":201}}}}]'));
});

test("existing fluorescent JSON edits global scatter without altering local scatter",()=>{
 const original={id:7,kind:"light",text:"tube",start:0,length:5,layer:2,props:{},workspaceAnimation:{},workspaceEffects:{},light:lights.createNew("fluorescent",{tubeFogStrength:50})};
 const next=planHarness({clips:[original]})(JSON.stringify([{match:{id:7},set:{light:{props:{tubeGlobalFogStrength:80}}}}])).plans[0][1];
 assert.equal(next.light.props.tubeFogStrength,50);assert.equal(next.light.props.tubeGlobalFogStrength,80);
 assert.equal(original.light.props.tubeGlobalFogStrength,0);
 assert.throws(()=>planHarness({clips:[original]})('[{"match":{"id":7},"set":{"light":{"props":{"tubeGlobalFogStrength":201}}}}]'));
});

test("existing fluorescent JSON edits shadow and GI independently",()=>{
 const original={id:7,kind:"light",text:"tube",start:0,length:5,layer:2,props:{},workspaceAnimation:{},workspaceEffects:{},light:lights.createNew("fluorescent",{tubeFogStrength:50})};
 const next=planHarness({clips:[original]})(JSON.stringify([{match:{id:7},set:{light:{props:{shadows:true,shadowSoftness:45,giStrength:80}}}}])).plans[0][1];
 assert.equal(next.light.props.tubeFogStrength,50);assert.equal(next.light.props.shadows,true);assert.equal(next.light.props.giStrength,80);
 assert.equal(original.light.props.giStrength,0);assert.equal(original.light.props.shadows,false);
 assert.throws(()=>planHarness({clips:[original]})('[{"match":{"id":7},"set":{"light":{"props":{"shadowSoftness":101}}}}]'));
});

test("camera bloom JSON creates and edits actual scoped camera items",()=>{
 const camera=require("../engine/tokie-camera.js"),base=camera.defaultItem();
 const result=planHarness()(JSON.stringify([{addCameras:[{start:0,length:5,layer:3,cameraItem:{bloomStrength:200,bloomRadius:120,bloomThreshold:20}}]}]));
 assert.equal(result.additions[0].kind,"camera");assert.equal(result.additions[0].cameraItem.bloomStrength,200);
 const item={id:7,kind:"camera",text:"camera",start:0,length:5,layer:3,props:{},workspaceAnimation:{},workspaceEffects:{},cameraItem:base};
 const updated=planHarness({clips:[item]})(JSON.stringify([{match:{id:7},set:{cameraItem:{bloomStrength:300}}}])).plans[0][1];
 assert.equal(updated.cameraItem.bloomStrength,300);assert.equal(item.cameraItem.bloomStrength,0);
 assert.throws(()=>planHarness({clips:[item]})('[{"match":{"id":7},"set":{"cameraItem":{"bloomRadius":401}}}]'));
 const keys=[{time:0,frame:base,ease:"linear"},{time:2,frame:{...base,bloomStrength:200},ease:"linear"}];
 const keyed=planHarness({clips:[item]})(JSON.stringify([{match:{id:7},set:{cameraItem:{keys}}}])).plans[0][1];
 assert.equal(camera.sampleItem(keyed.cameraItem,1).bloomStrength,100);
});

test("JSON edits standalone celestial bloom contribution with validation",()=>{
 const original={id:7,kind:"light",text:"sun",start:0,length:5,layer:2,props:{},workspaceAnimation:{},workspaceEffects:{},light:lights.createNew("directional",{directionalMode:"sun",intensity:300})};
 const next=planHarness({clips:[original]})(JSON.stringify([{match:{id:7},set:{light:{props:{bloomContribution:50}}}}])).plans[0][1];
 assert.equal(next.light.props.bloomContribution,50);
 assert.equal(next.light.props.intensity,300);
 assert.equal(original.light.props.bloomContribution,100);
 assert.throws(()=>planHarness({clips:[original]})('[{"match":{"id":7},"set":{"light":{"props":{"bloomContribution":201}}}}]'));
});

test("existing JSON material commands feed V6 camera bloom and validate emission",()=>{
 const R=require("../engine/tokie-light-render.js"),C=require("../engine/tokie-camera.js");
 const rig={...C.defaultItem(),bloomStrength:200,bloomThreshold:10};
 const result=planHarness()('[{"add":[{"text":"Bloom","start":0,"length":2,"layer":0,"material":{"text3D":true,"emission":80,"emissionColor":"#55aaff"}}]}]');
 const item=result.additions[0];assert.ok(R.captionBloomPlan(item.material,rig));
 const original={...item,id:8,kind:"text",workspaceAnimation:{},workspaceEffects:{}};
 const update=planHarness({clips:[original]})('[{"match":{"id":8},"set":{"material":{"text3D":true,"emission":0}}}]');
 assert.equal(R.captionBloomPlan(update.plans[0][1].material,rig),null);
 assert.throws(()=>planHarness({clips:[original]})('[{"match":{"id":8},"set":{"material":{"text3D":true,"emission":101}}}]'));
});

test("existing image material JSON edits feed camera bloom without new schema",()=>{
 const R=require("../engine/tokie-light-render.js"),C=require("../engine/tokie-camera.js");
 const rig={...C.defaultItem(),bloomStrength:200,bloomThreshold:10};
 const image={id:2,kind:"image",text:"",start:0,length:3,layer:1,props:{},workspaceAnimation:{},workspaceEffects:{}};
 const update=planHarness({clips:[image]})('[{"match":{"id":2},"set":{"material":{"emission":80,"emissionColor":"#55aaff"}}}]');
 const next=update.plans[0][1];
 assert.ok(R.imageBloomPlan(next.material,rig));assert.equal(image.material,undefined);
 assert.throws(()=>planHarness({clips:[image]})('[{"match":{"id":2},"set":{"material":{"emission":101}}}]'));
});

test("video and flat-caption material JSON edits reuse validated camera bloom settings",()=>{
 const R=require("../engine/tokie-light-render.js"),C=require("../engine/tokie-camera.js");
 const rig={...C.defaultItem(),bloomStrength:200,bloomThreshold:10};
 for(const [kind,plane] of [["video","video"],["text","caption"]]){
  const item={id:2,kind,text:"I",start:0,length:3,layer:1,props:{},workspaceAnimation:{},workspaceEffects:{}};
  const edit=planHarness({clips:[item]})('[{"match":{"id":2},"set":{"material":{"emission":80,"emissionColor":"#55aaff"}}}]');
  assert.ok(R.nativePlaneBloomPlan(plane,edit.plans[0][1].material,rig,[],{shadowScope:[]}));
  assert.equal(item.material,undefined);
  assert.throws(()=>planHarness({clips:[item]})('[{"match":{"id":2},"set":{"material":{"emission":101}}}]'));
 }
});

test("PSD and portrait material JSON edits feed composed-plane bloom without changing layers or pose",()=>{
 const R=require("../engine/tokie-light-render.js"),C=require("../engine/tokie-camera.js");
 const rig={...C.defaultItem(),bloomStrength:200,bloomThreshold:10};
 for(const [kind,extra] of [["psd",{psdLayers:{"0":{visible:"false"}}}],["image",{portrait:{mode:"atlas",width:20,height:30,expressions:["normal"],expression:0}}],["psd",{psdLayers:{},portrait:{mode:"psd"}}]]){
  const item={id:2,kind,text:"",start:0,length:3,layer:1,props:{},workspaceAnimation:{},workspaceEffects:{},...extra};
  const edit=planHarness({clips:[item]})('[{"match":{"id":2},"set":{"material":{"emission":80,"emissionColor":"#55aaff"}}}]');
  const next=edit.plans[0][1];
  assert.ok(R.nativePlaneBloomPlan("canvas",next.material,rig,[],{shadowScope:[]}));
  assert.equal(item.material,undefined);
  for(const key of Object.keys(extra))assert.deepEqual(next[key],item[key]);
  assert.throws(()=>planHarness({clips:[item]})('[{"match":{"id":2},"set":{"material":{"emission":101}}}]'));
 }
});

test("existing scoped camera JSON directly controls GLB emission bloom",()=>{
 const C=require("../engine/tokie-camera.js"),{glbBloomPlan}=require("../engine/tokie-model-preview.js");
 const item=planHarness()('[{"addCameras":[{"start":0,"length":3,"layer":2,"cameraItem":{"bloomStrength":300,"bloomRadius":40,"bloomThreshold":20}}]}]').additions[0];
 const T={NormalBlending:1,LessEqualDepth:3},m={isMeshStandardMaterial:true,emissive:{r:0,g:0,b:1},emissiveIntensity:1,opacity:1,depthWrite:true,depthTest:true,depthFunc:3,colorWrite:true,blending:1};
 const model={traverseVisible(fn){fn({isMesh:true,material:m});}};
 assert.deepEqual(glbBloomPlan(model,T,C.sampleItem(item.cameraItem,1),{opacity:1}),{radius:40,gain:3,threshold:.2});
 assert.throws(()=>planHarness()('[{"addCameras":[{"start":0,"length":3,"layer":2,"cameraItem":{"bloomStrength":401}}]}]'));
});

test("existing addParticles and camera JSON control particle bloom with validation",()=>{
 const C=require("../engine/tokie-camera.js"),R=require("../engine/tokie-light-render.js");
 const particleAPI=new Function(fs.readFileSync(path.join(__dirname,"../engine/environment-particles.js"),"utf8")+"\nreturn EnvironmentParticles;")();
 const plan=planHarness({particleAPI})(JSON.stringify([{addParticles:[{name:"Light",start:0,length:3,layer:0,particle:{type:"sparkle",color:"#55aaff",count:10}}]},{addCameras:[{start:0,length:3,layer:2,cameraItem:{bloomStrength:300,bloomRadius:40,bloomThreshold:10}}]}]));
 assert.equal(plan.additions.length,2);assert.equal(plan.additions[0].kind,"particle");
 assert.deepEqual(R.particleBloomPlan(plan.additions[0].particle,C.sampleItem(plan.additions[1].cameraItem,1)),{radius:40,gain:3,threshold:.1});
 assert.throws(()=>planHarness({particleAPI})('[{"addParticles":[{"name":"bad","start":0,"length":3,"layer":0,"particle":{"type":"sparkle","count":401}}]}]'));
 assert.throws(()=>planHarness({particleAPI})('[{"addCameras":[{"start":0,"length":3,"layer":2,"cameraItem":{"bloomStrength":401}}]}]'));
});

test("HDR exposure uses existing camera JSON add/edit/key validation",()=>{
 const C=require("../engine/tokie-camera.js"),base=C.defaultItem();
 const add=planHarness()('[{"addCameras":[{"start":0,"length":4,"layer":2,"cameraItem":{"bloomStrength":200,"bloomExposure":800}}]}]').additions[0];
 assert.equal(add.cameraItem.bloomExposure,800);
 const item={...add,id:7,workspaceAnimation:{},workspaceEffects:{}};
 const updated=planHarness({clips:[item]})('[{"match":{"id":7},"set":{"cameraItem":{"bloomExposure":1600}}}]').plans[0][1];
 assert.equal(updated.cameraItem.bloomExposure,1600);assert.equal(item.cameraItem.bloomExposure,800);
 for(const value of [99,1601,"800"]){
  assert.throws(()=>planHarness({clips:[item]})(JSON.stringify([{match:{id:7},set:{cameraItem:{bloomExposure:value}}}])));
  assert.throws(()=>planHarness()(JSON.stringify([{addCameras:[{start:0,length:4,layer:2,cameraItem:{bloomExposure:value}}]}])));
 }
 const {bloomExposure,...legacy}=base;
 const keys=[{time:0,frame:legacy,ease:"linear"},{time:2,frame:{...legacy,bloomExposure:900},ease:"linear"}];
 const keyed=planHarness({clips:[item]})(JSON.stringify([{match:{id:7},set:{cameraItem:{keys}}}])).plans[0][1];
 assert.equal(C.sampleItem(keyed.cameraItem,1).bloomExposure,500);
 assert.equal(item.cameraItem.keys,undefined);
});

test("match/set edits a beam, preserves direct light and rejects a partial bad edit",()=>{
 const original={id:7,kind:"light",text:"lamp",start:0,length:5,layer:2,props:{},
  workspaceAnimation:{},workspaceEffects:{},light:lights.create("spot",{intensity:245,angle:76})};
 const plan=planHarness({clips:[original]});
 const update={match:{id:7},set:{light:{props:{volumeMode:"air",volumeStrength:210,volumeSpread:20},
  keys:[{field:"volumeSpread",time:2,value:80,ease:"linear"}]}}};
 const next=plan(JSON.stringify([update])).plans[0][1];
 assert.equal(next.light.props.angle,76);
 assert.equal(next.light.props.intensity,245);
 assert.equal(lights.sample(next.light,1).props.volumeSpread,50);
 assert.throws(()=>plan(JSON.stringify([update,{match:{id:7},set:{light:{props:{volumeDensity:-1}}}}])));
 assert.equal(original.light.props.volumeMode,"legacy");
 assert.equal(original.light.keys,undefined);
});
