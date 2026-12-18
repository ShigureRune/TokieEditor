const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path");
const C=require("../engine/characters.js"),P=require("../engine/portraits.js"),T=require("../engine/templates.js"),S=require("../engine/speech-engine.js"),W=require("../engine/workflow.js"),D=require("../engine/commentary.js"),G=require("../engine/group-core.js"),A=require("../engine/audio-engine.js"),E=require("../engine/subtitle-effects.js"),V=require("../engine/visual-filters.js");
const html=fs.readFileSync(path.join(__dirname,"../index.html"),"utf8");
function between(a,b){const i=html.indexOf(a),j=html.indexOf(b,i+a.length);if(i<0||j<0)throw Error("source boundary missing: "+a);return html.slice(i,j);}
function line(s){const i=html.indexOf(s);if(i<0)throw Error("source boundary missing: "+s);return html.slice(i,html.indexOf("\n",i));}
function block(s){const i=html.indexOf(s);if(i<0)throw Error("source boundary missing: "+s);return html.slice(i,html.indexOf("\n}",i)+2);}
const declarations=["const defaults=","const effectCopy=","const codePropKeys=","const workspaceLimits=","const advancedNames=","const motionNames=","const motionModes=","const motionFamilies="].map(line).sort((a,b)=>html.indexOf(a)-html.indexOf(b)).join("\n");
const Camera=require("../engine/tokie-camera.js"),Lights=require("../engine/tokie-lights.js"),Materials=require("../engine/tokie-materials.js"),Spatial=require("../engine/tokie-spatial.js");
const TimelineWorlds=require("../engine/tokie-timeline-worlds.js");
const Particles=new Function(fs.readFileSync(path.join(__dirname,"../engine/environment-particles.js"),"utf8")+"\nreturn EnvironmentParticles;")();
const validate=new Function("TokieCamera","TokieCharacters","TokiePortrait","GroupCore","TokieAudio","SubtitleEffects","TokieVisualFilters","TokieLights","TokieMaterials","EnvironmentParticles","TokieTimelineWorlds","TokieSpatial",
 declarations+"\nconst maxTime=14400,nativeSchema='tokie-project/1',motionField={add(){}},Option=function(){};\n"+
 between("const specialAnimationFields=","const motionFamilies=")+
 between("function validateCodeNumber(","function hasCodeTextAnimation(")+
 block("function validateAdvanced(")+"\n"+block("function validateBezier(")+"\n"+
 block("function validateWorkspaceAnimation(")+"\n"+block("function validateWorkspaceEffects(")+"\n"+
 line("function audioItem(")+"\n"+line("function attachedTarget(")+"\n"+
 between("function nativeObject(","function nativeSnapshot(")+"\nreturn nativeValidate;")(Camera,C,P,G,A,E,V,Lights,Materials,Particles,TimelineWorlds,Spatial);
const id="char-"+"a".repeat(32),profile=C.normalize({id,name:"A",provider:"voicevox",voiceId:"1",pitchPercent:105,outerWidth:3,gradient:true});
function document(){const voice={id:3,kind:"audio",characterId:id,text:"hello",name:"voice",asset:1,start:1,length:2,offset:0,fadeIn:0,fadeOut:0,layer:1,props:{volume:100},animation:{},effects:{}},subtitle={...voice,id:4,kind:"text",asset:null,layer:2,props:C.subtitle(profile),animation:{},effects:{captionStyle:C.decoration(profile)}},portrait={...voice,id:5,kind:"image",asset:2,start:0,length:5,layer:3,props:{},animation:{},effects:{},portrait:{mode:"atlas",width:40,height:40,expressions:["normal"],expression:0}};
 return {schema:"tokie-project/1",name:"test",width:1920,height:1080,fps:60,layerCount:12,position:0,assets:[{id:1,kind:"audio",name:"a.wav",duration:2,mouthEnvelope:[0,80,80,0]},{id:2,kind:"image",name:"portrait.png",duration:5}],items:[voice,subtitle,portrait]};}
function media(){return [{id:1,size:20,type:"audio/wav"},{id:2,size:40,type:"image/png"}];}
test("native validator preserves dialogue, styled caption, portrait and wave through template",()=>{const doc=document(),state=validate(doc),m=T.manifest("template_test","test",doc,C.encode([profile]),media()),out=T.validate(m,validate,C.decode);assert.equal(out.characters[0].pitchPercent,105);assert.equal(out.state.items[1].workspaceEffects.captionStyle.gradient,true);assert.deepEqual(out.state.items[2].portrait,doc.items[2].portrait);assert.deepEqual(out.state.assets[0].mouthEnvelope,[0,80,80,0]);assert.equal(state.items[0].characterId,id);assert.equal(P.pose(1.6,5,[{...state.items[0],volume:100,duration:2,envelope:state.assets[0].mouthEnvelope}]).mouth,2);assert.ok(S.queryOptions({pitchPercent:105}).pitchScale>0);});
test("native validator rejects invalid decoration and portrait; accepts generated ducking",()=>{let doc=document();doc.items[1].effects.captionStyle.outerWidth=101;assert.throws(()=>validate(doc));doc=document();doc.items[2].portrait.expression=2;assert.throws(()=>validate(doc));doc=document();doc.items[0].animation.volume=D.duck(1,2,100,[{start:1.5,end:2}],{});assert.equal(validate(doc).items[0].workspaceAnimation.volume.easing,"segments");doc.items[0].animation.volume.segments.at(-1).end=.9;assert.throws(()=>validate(doc));});
test("selected preset capture and whole template; replacement caption match",()=>{const doc=document(),part=W.capture(doc,[3,4],"part");assert.equal(part.assets.length,1);assert.equal(part.items[0].start,0);assert.equal(W.captions(doc.items[0],doc.items).length,1);assert.equal(T.validate(T.manifest("template_test","test",doc,C.encode([profile]),media()),validate,C.decode).state.layerCount,12);});
test("atlas exact dimensions and simple images",()=>{const p=document().items[2].portrait;assert.equal(P.validateDimensions(p,240,40),true);assert.throws(()=>P.validateDimensions(p,239,40));assert.throws(()=>P.validateDimensions(p,240,80));assert.equal(P.validateDimensions({mode:"simple"},10,10),true);});
test("history checks restored asset id rather than mutable live clip",()=>{const live={asset:20},entry={after:{items:[{clip:live,state:{asset:20}}],layerCount:12},before:{items:[{clip:live,state:{asset:10}}],layerCount:12}};const assets=new Map([[20,{}]]),result=[];const run=new Function("assets","entry","result","let layerCount=12,codeHistory={};const pauseMatches=()=>true,installGroupState=s=>result.push(s),refreshCodeHistoryButtons=()=>{},advanceCodeHistory=()=>{},note=s=>result.push(s);\n"+block("function applyGroupHistory(")+"\napplyGroupHistory('undo',entry);");run(assets,entry,result);assert.equal(typeof result[0],"string");assets.set(10,{});result.length=0;run(assets,entry,result);assert.equal(result[0],entry.before);});

test("native validator preserves camera and keys in templates",()=>{const doc=document();doc.camera={x:1,y:0,zoom:100,roll:0};doc.cameraKeys=[{time:0,frame:Camera.defaultFrame(),ease:"smooth"},{time:2,frame:{x:5,y:0,zoom:120,roll:0},ease:"linear"}];const out=T.validate(T.manifest("template_test","test",doc,C.encode([profile]),media()),validate,C.decode);assert.deepEqual(out.state.camera,doc.camera);assert.deepEqual(out.state.cameraKeys,doc.cameraKeys);doc.cameraKeys.push(doc.cameraKeys[0]);assert.throws(()=>validate(doc));});

test("3D view is validated and restored with native project",()=>{const doc=document();doc.cameraView={enabled:true,yaw:15,pitch:-10,fov:45};assert.deepEqual(validate(doc).cameraView,doc.cameraView);doc.cameraView.fov=180;assert.throws(()=>validate(doc));});

test("camera effects survive native validation and whole template",()=>{const doc=document();doc.cameraEffects=[Camera.effectPreset("shake",0)];assert.deepEqual(validate(doc).cameraEffects,doc.cameraEffects);assert.deepEqual(T.validate(T.manifest("template_test","test",doc,C.encode([profile]),media()),validate,C.decode).state.cameraEffects,doc.cameraEffects);doc.cameraEffects[0].seed=-1;assert.throws(()=>validate(doc));});

test("native world boundaries are validated without changing item placement",()=>{const doc=document(),old=validate(doc);doc.timelineWorldStarts=[0,3];const next=validate(doc);assert.deepEqual(old.timelineWorldStarts,[0]);assert.deepEqual(next.timelineWorldStarts,[0,3]);assert.deepEqual(next.items,old.items);doc.timelineWorldStarts=[0,12];assert.throws(()=>validate(doc));});

test("native project rejects a fifth timeline world",()=>{const doc=document();doc.timelineWorldStarts=[0,3,6,9];assert.deepEqual(validate(doc).timelineWorldStarts,[0,3,6,9]);doc.timelineWorldStarts=[0,2,4,6,8];assert.throws(()=>validate(doc),/最大4/);});

test("explicit item world IDs validate and inconsistent data is rejected",()=>{
 const doc=document();doc.timelineWorldStarts=[0,3];doc.items.forEach(c=>c.worldId=c.layer<3?1:2);
 const state=validate(doc);assert.deepEqual(state.items.map(c=>c.layer),[1,2,3]);
 const legacy=JSON.parse(JSON.stringify(doc));legacy.items.forEach(c=>delete c.worldId);
 assert.deepEqual(validate(legacy),state);
 for(const invalid of [0,3,5,1.5,"2",null,1]){doc.items[2].worldId=invalid;assert.throws(()=>validate(doc),/worldId/);}
 doc.items[2].worldId=2;delete doc.timelineWorldStarts;assert.throws(()=>validate(doc),/worldId/);
});

test("solid-media material survives native project and template validation",()=>{
 const doc=document(),image=doc.items.find(c=>c.kind==="image");image.material=Materials.commandMaterial({media3D:true,mediaDepth:72,mediaSideColor:"#123456"},"image");
 const value=validate(doc).items.find(c=>c.id===image.id).material;assert.equal(value.media3D,true);assert.equal(value.mediaDepth,72);assert.equal(value.mediaSideColor,"#123456");
 const selected=W.capture(doc,[image.id],"selected");assert.deepEqual(selected.items[0].material,image.material);
 const whole=T.validate(T.manifest("template_test","test",doc,C.encode([profile]),media()),validate,C.decode).state;assert.deepEqual(whole.items.find(c=>c.id===image.id).material,image.material);
 const subtitle=doc.items.find(c=>c.kind==="text");subtitle.material=Materials.normalize({media3D:true});assert.throws(()=>validate(doc),/画像・動画・PSD専用/);
});
