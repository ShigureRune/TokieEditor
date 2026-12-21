const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs");
const L=require("../engine/tokie-lights.js"),M=require("../engine/tokie-modeling.js"),C=require("../engine/tokie-commands.js");
const html=fs.readFileSync("index.html","utf8");
const part=html.slice(html.indexOf("function planCodeEdits("),html.indexOf("  if(cmd.addParticles!==undefined){",html.indexOf("function planCodeEdits(")));
const plan=(commands,options={})=>{
 const env={ymDocument:null,presetEdit:false,initialOrthographic:true,layerCount:12,fps:60,maxTime:14400,TokieLights:L,TokieModeling:M,clips:[],
 nativeObject:(v,keys)=>{if(!v||typeof v!=="object"||Array.isArray(v)||Object.keys(v).some(k=>!keys.includes(k)))throw Error("invalid");},
 nativeString:(v,n)=>{if(typeof v!=="string"||v.length>n)throw Error("name");return v;},
 validateCodeNumber:(v,k,a,b,i)=>{if(!Number.isFinite(v)||v<a||v>b||i&&!Number.isInteger(v))throw Error(k);},
 validateCodeProps:p=>{if(!p||typeof p!=="object"||Array.isArray(p))throw Error("props");},
 defaults:()=>({scale:100}),frame:n=>Math.round(n*60)/60,...options};
 return new Function(...Object.keys(env),part+'throw Error("unexpected command");}return {additions,touched,maxLayer};}return planCodeEdits;')(...Object.values(env))(JSON.stringify(commands));
};
const light={start:0,length:10,layer:3,light:{lightType:"spot",props:{intensity:220,giStrength:70}}};
const fog={start:0,length:10,layer:4,light:{lightType:"fog",props:{fogMode:"volume",intensity:180}}};
const model={start:0,length:10,layer:0,model:{schema:"tokie-model/1",objects:[M.fresh("cube",1)]}};
test("JSON adds spot, fog and primitive models without mutating the timeline",()=>{
 const p=plan([{addLights:[light,fog]},{addModels:[model]}]);assert.equal(p.touched,3);assert.equal(p.additions[0].light.props.giStrength,70);assert.equal(p.additions[1].light.props.fogMode,"volume");assert.equal(p.additions[2].model.objects[0].shape,"cube");assert.equal(p.additions[2].kind,"model");
 const preview=C.previewPlan({...p,plans:[],overlaps:0},x=>x);assert.equal(preview.additions[1].light.lightType,"fog");assert.equal(preview.additions[2].model.objects.length,1);
});
test("JSON validates mode, transforms, light props, item count and time",()=>{
 for(const [cmd,opts] of [[{addLights:[light]},{ymDocument:{}}],[{addModels:[model]},{initialOrthographic:false}],[{addModels:[model]},{presetEdit:true}],[{addLights:[{...light,layer:512}]},{}],[{addLights:[{...light,length:0}]},{}],[{addLights:[{...light,light:{lightType:"spot",props:{bad:1}}}]},{}],[{addModels:[{...model,model:{schema:"tokie-model/1",objects:[]}}]},{}],[{addModels:Array(17).fill(model)},{}]])assert.throws(()=>plan([cmd],opts));
});

test("JSON creates and validates height fog controls",()=>{
 const props={fogMode:"volume",fogProfile:"height",fogBaseHeight:25,fogHeightScale:650,
  fogVariation:60,fogVariationScale:550,fogDriftX:12,fogDriftZ:-3};
 const command=p=>[{addLights:[{...fog,light:{lightType:"fog",props:p}}]}];
 assert.equal(plan(command(props)).additions[0].light.props.fogDriftX,12);
 for(const bad of [{fogProfile:"unknown"},{fogHeightScale:0},{fogVariation:101},{fogDriftZ:10001}])
  assert.throws(()=>plan(command({...props,...bad})));
});

test("JSON validates point-light fog scattering strength",()=>{
 const command=value=>[{addLights:[{...light,light:{lightType:"point",props:{volumeStrength:value}}}]}];
 assert.equal(plan(command(200)).additions[0].light.props.volumeStrength,200);
 for(const value of [-1,801,"200"])assert.throws(()=>plan(command(value)));
});
test("model generation reuses shared geometry; existing synchronous undo stores generated asset IDs",()=>{
 for(const token of ["exportModelFile","inspectAsset(file)","applyCodeText(source,false,prepared)","assets.set(asset","assetId=asset","snapshotCodeClip(clip)","signature!==JSON.stringify","URL.revokeObjectURL(a.url)"])assert.ok(html.includes(token),token);
 assert.ok(typeof M.exportModelFile==="function");
});

test("JSON creates fluorescent tubes with validated dimensions and light keyframes",()=>{
 const tube={name:"蛍光灯",start:0,length:5,layer:3,light:{lightType:"fluorescent",props:{tubeLength:320,emitterSize:12},keys:[{field:"tubeLength",time:2,value:480,ease:"linear"}]}};
 const p=plan([{addLights:[tube]}]),item=p.additions[0].light;
 assert.equal(p.touched,1);
 assert.equal(item.lightType,"fluorescent");
 assert.equal(item.props.tubeLength,320);
 assert.equal(item.props.emitterSize,12);
 assert.equal(L.sample(item,1).props.tubeLength,400);
 assert.equal(C.previewPlan({...p,plans:[],overlaps:0},x=>x).additions[0].light.lightType,"fluorescent");
 for(const props of [{tubeLength:0},{emitterSize:0},{unknown:1}])assert.throws(()=>plan([{addLights:[{...tube,light:{...tube.light,props}}]}]));
});

test("JSON glass tube supports switched-off appearance and validated cap settings",()=>{
 const tube={start:0,length:5,layer:3,light:{lightType:"fluorescent",props:{glassMaterial:true,intensity:0,glassRoughness:15,capLengthRatio:34,pinVisible:false}}};
 const item=plan([{addLights:[tube]}]).additions[0].light;
 assert.equal(item.props.intensity,0);assert.equal(item.props.glassMaterial,true);assert.equal(item.props.glassRoughness,15);assert.equal(item.props.pinVisible,false);
 assert.throws(()=>plan([{addLights:[{...tube,light:{...tube.light,props:{glassRoughness:101}}}]}]));
});

test("JSON fixture generation uses the actual addLights schema and evaluated settings",()=>{
 const tube={start:0,length:5,layer:3,light:{lightType:"fluorescent",props:{fixtureType:"waterproofTunnel",fixtureGuard:true,fixtureMount:"wall"},keys:[{field:"fixtureWidth",time:2,value:200,ease:"linear"}]}};
 const item=plan([{addLights:[tube]}]).additions[0].light;
 assert.equal(item.props.fixtureType,"waterproofTunnel");assert.equal(L.sample(item,1).props.fixtureWidth,150);
 assert.ok(L.fixtureParts(item.props).some(p=>p.shape==="cover"));
 assert.throws(()=>plan([{addLights:[{...tube,light:{...tube.light,props:{fixtureMount:"invalid"}}}]}]));
});

test("JSON adds fluorescent startup and flicker settings with validated keys",()=>{
 const light={lightType:"fluorescent",props:{startupDuration:1.5,flickerAmount:20,flickerRate:1},keys:[{field:"flickerAmount",time:2,value:0,ease:"linear"}]};
 const tube={start:0,length:5,layer:3,light};
 const item=plan([{addLights:[tube]}]).additions[0].light;
 assert.equal(item.props.startupDuration,1.5);
 assert.equal(L.sample(item,1).props.flickerAmount,10);
 assert.throws(()=>plan([{addLights:[{...tube,light:{...light,props:{flickerAmount:31}}}]}]));
});

test("JSON adds tube bloom with validated keyframes",()=>{
 const tube={start:0,length:5,layer:3,light:{lightType:"fluorescent",props:{tubeBloomStrength:20,tubeBloomRadius:300},keys:[{field:"tubeBloomStrength",time:2,value:100,ease:"linear"}]}};
 const item=plan([{addLights:[tube]}]).additions[0].light;
 assert.equal(item.props.tubeBloomRadius,300);
 assert.equal(L.sample(item,1).props.tubeBloomStrength,60);
 assert.throws(()=>plan([{addLights:[{...tube,light:{...tube.light,props:{tubeBloomRadius:601}}}]}]));
});

test("JSON adds fluorescent local fog scattering with validated keys",()=>{
 const tube={start:0,length:5,layer:3,light:{lightType:"fluorescent",props:{tubeFogStrength:20},keys:[{field:"tubeFogStrength",time:2,value:100,ease:"linear"}]}};
 const item=plan([{addLights:[tube]}]).additions[0].light;
 assert.equal(L.sample(item,1).props.tubeFogStrength,60);
 assert.throws(()=>plan([{addLights:[{...tube,light:{...tube.light,props:{tubeFogStrength:201}}}]}]));
});

test("JSON creates global fluorescent scattering and evaluates its key",()=>{
 const tube={start:0,length:5,layer:3,light:{lightType:"fluorescent",props:{tubeGlobalFogStrength:20},keys:[{field:"tubeGlobalFogStrength",time:2,value:100,ease:"linear"}]}};
 const item=plan([{addLights:[tube]}]).additions[0].light;
 assert.equal(L.sample(item,1).props.tubeGlobalFogStrength,60);
 assert.throws(()=>plan([{addLights:[{...tube,light:{...tube.light,props:{tubeGlobalFogStrength:201}}}]}]));
});

test("JSON creates fluorescent shadow and GI settings",()=>{
 const tube={start:0,length:5,layer:3,light:{lightType:"fluorescent",props:{shadows:true,shadowSoftness:40,giStrength:20},keys:[{field:"giStrength",time:2,value:100,ease:"linear"}]}};
 const item=plan([{addLights:[tube]}]).additions[0].light;
 assert.equal(item.props.shadows,true);assert.equal(L.sample(item,1).props.giStrength,60);
 assert.throws(()=>plan([{addLights:[{...tube,light:{...tube.light,props:{giStrength:101}}}]}]));
});

test("fluorescent placement presets pass actual atomic addLights planner",()=>{
 for(const [key,preset] of Object.entries(L.fluorescentPresets)){
  const command=L.fluorescentPresetCommand(key,{start:1,length:5,layer:3});
  const result=plan(command);
  assert.equal(result.touched,preset.count);
  assert.equal(result.additions.length,preset.count);
  assert.ok(result.additions.every(v=>v.light.lightType==="fluorescent"&&v.start===1&&v.length===5));
  assert.ok(result.additions.every(v=>v.light.props.emitterStrength===45));
 }
});

test("JSON creates sun bloom and evaluates its key",()=>{
 const sun={start:0,length:5,layer:1,light:{lightType:"directional",props:{directionalMode:"sun",bloomContribution:0},keys:[{time:2,field:"bloomContribution",value:200,ease:"linear"}]}};
 const item=plan([{addLights:[sun]}]).additions[0].light;
 assert.equal(item.props.bloomContribution,0);
 assert.equal(item.keys[0].value,200);
 assert.throws(()=>plan([{addLights:[{...sun,light:{...sun.light,props:{directionalMode:"sun",bloomContribution:201}}}]}]));
});

test("JSON round-trips dedicated scattering settings and interpolates the original light keys",()=>{
 const props={volumeMode:"both",volumeDecay:1.2,volumeStrength:120,volumeEdge:5,volumeSpread:10,
  volumeDensity:160,volumeAbsorption:30,volumeTint:"#ffeedd",volumeShadows:true,
  volumePreview:"draft",volumeExport:"fine",volumeProfile:"focus"};
 const keys=[{time:2,field:"volumeSpread",value:90,ease:"linear"}];
 const command={addLights:[{...light,light:{lightType:"spot",props,keys}}]};
 const item=plan([command]).additions[0].light;
 const saved=JSON.parse(JSON.stringify(item));
 assert.equal(L.sample(saved,1).props.volumeSpread,50);
 for(const [k,v] of Object.entries(props))assert.equal(saved.props[k],v);
 for(const [key,value] of [["volumeMode","unknown"],["volumeDensity",-1],["volumeTint","red"],
     ["volumeAbsorption",110],["volumeProfile","bad"],["volumeShadows",1]]){
  assert.throws(()=>plan([{addLights:[{...light,light:{lightType:"spot",props:{...props,[key]:value}}}]}]));
 }
});

test("documented streetlight JSON works in Y-up and keys only its volume spread",()=>{
 const commands=JSON.parse(fs.readFileSync("experiments/volume-lights/spot.json","utf8"));
 const item=plan(commands,{TokieCamera:require("../engine/tokie-camera.js")}).additions[0].light;
 const sample=t=>require("../engine/tokie-light-render.js").depthFog([],[{id:1,layer:2,item:L.sample(item,t)}]).points[0];
 assert.equal(sample(0).pos[1],300);
 assert.equal(sample(0).beam.spread,0);
 assert.equal(sample(3).beam.spread,1);
 assert.equal(sample(0).gain,sample(3).gain);
});
