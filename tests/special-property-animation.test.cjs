const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path");
const read=p=>fs.readFileSync(path.join(__dirname,"..",p),"utf8");
const html=read("index.html"),Camera=require("../engine/tokie-camera.js"),Lights=require("../engine/tokie-lights.js"),Materials=require("../engine/tokie-materials.js");
const Particles=new Function(read("engine/environment-particles.js")+"\nreturn EnvironmentParticles;")();
function section(a,b){const i=html.indexOf(a),j=html.indexOf(b,i);assert.ok(i>=0&&j>i,a);return html.slice(i,j);}
function core(){
 return new Function("TokieCamera","TokieLights","TokieMaterials","EnvironmentParticles",
 'const motionField={add(){}},Option=function(){},fps=2,position=0,ymDocument=false;'+
 'const bounded=(v,a,b)=>Math.max(a,Math.min(b,v)),props=c=>c.props||{},effectCopy=x=>JSON.parse(JSON.stringify(x));'+
 'const particleSettings=c=>EnvironmentParticles.normalize(c.particle),cameraItemSettings=c=>TokieCamera.cameraItem(c.cameraItem),lightSettings=c=>TokieLights.create(c.light.lightType,c.light.props,c.light.keys||[]);'+
 'const validateCodeNumber=(v,k,a,b,int=false)=>{if(!Number.isFinite(v)||v<a||v>b||int&&!Number.isInteger(v))throw Error(k);};const audioItem=c=>["audio","video"].includes(c.kind);'+
 section("const workspaceLimits=","function motionChoice()")+section("function validateWorkspaceAnimation(value)","function validateWorkspaceEffects")+section("function mergeWorkspaceSettings(c,set)","function writeWorkspaceAnimation")+
 'return {specialAnimationFields,validateWorkspaceAnimation,validateSpecialAnimationOwner,mergeWorkspaceSettings,sampleSpecialAnimation,pruneSpecialAnimation,sampleColorTrack};')(Camera,Lights,Materials,Particles);
}
const linear=(a,b)=>({easing:"linear",values:[a,b]}),color=(a,b,mode="linear")=>({easing:"color",values:[a,b],mode});
const base=(kind,extra)=>({kind,start:0,length:1.5,workspaceAnimation:{},workspaceEffects:{},...extra});
test("camera, light, material and particle tracks sample independently without mutating base settings",()=>{
 const api=core(),c=base("camera",{cameraItem:Camera.defaultItem()}),l=base("light",{light:Lights.create("spot")}),m=base("image",{material:Materials.preset("matte")}),p=base("particle",{particle:Particles.normalize({type:"snow"})});
 for(const [clip,domain,key,track,settings,want] of [[c,"camera","x",linear(0,100),c.cameraItem,50],[l,"light","intensity",linear(0,800),l.light.props,400],[m,"material","roughness",linear(0,100),m.material,50],[p,"particle","count",linear(1,200),p.particle,101]]){
  const name=domain+"."+key,animation={[name]:track};api.validateWorkspaceAnimation(animation);api.validateSpecialAnimationOwner(clip,animation);api.mergeWorkspaceSettings(clip,{animation});
  assert.equal(api.sampleSpecialAnimation(clip,domain,settings,.5)[key],want);
  assert.equal(clip.workspaceAnimation[name].easing,"linear");assert.deepEqual(clip.workspaceAnimation[name].values,track.values);
  assert.deepEqual(JSON.parse(JSON.stringify(clip.workspaceAnimation)),clip.workspaceAnimation);
 }
 assert.equal(c.cameraItem.x,0);assert.equal(l.light.props.intensity,100);assert.equal(m.material.roughness,85);assert.equal(p.particle.count,180);assert.ok(api.specialAnimationFields.size>50);
});
test("RGB interpolation, hold, validation and targeted removal",()=>{
 const api=core(),c=base("light",{light:Lights.create("point")}),animation={"light.color":color("#ff0000","#0000ff"),"light.intensity":linear(100,500)};
 api.validateWorkspaceAnimation(animation);api.mergeWorkspaceSettings(c,{animation});
 const half=api.sampleSpecialAnimation(c,"light",c.light.props,.5);assert.equal(half.color,"#800080");assert.equal(half.intensity,300);
 assert.equal(api.sampleColorTrack(color("#000000","#ffffff","hold"),.9),"#000000");assert.equal(api.sampleColorTrack(color("#000000","#ffffff","hold"),1),"#ffffff");
 assert.throws(()=>api.validateWorkspaceAnimation({"light.color":color("red","#ffffff")}));
 api.mergeWorkspaceSettings(c,{animation:{"light.color":null}});assert.deepEqual(Object.keys(c.workspaceAnimation),["light.intensity"]);
});
test("owner checks, particle limits and camera clipping",()=>{
 const api=core(),p=base("particle",{particle:Particles.normalize({type:"snow"})}),c=base("camera",{cameraItem:Camera.defaultItem()});
 assert.throws(()=>api.validateSpecialAnimationOwner(p,{"camera.x":linear(0,10)}));assert.throws(()=>api.validateSpecialAnimationOwner(p,{"particle.flameColor":color("#000000","#ffffff")}));
 api.mergeWorkspaceSettings(p,{animation:{"particle.count":linear(1,400),"particle.size":linear(5,600),"particle.speed":linear(0,100)}});
 assert.equal(api.sampleSpecialAnimation(p,"particle",p.particle,1).size,80);
 p.particle=Particles.normalize({type:"vignette"});api.pruneSpecialAnimation(p,"particle");assert.equal(api.sampleSpecialAnimation(p,"particle",p.particle,1).count,1);assert.ok(!p.workspaceAnimation["particle.speed"]);
 api.mergeWorkspaceSettings(c,{animation:{"camera.near":linear(1,20000),"camera.far":linear(10000,1)}});
 const rig=api.sampleSpecialAnimation(c,"camera",c.cameraItem,1);assert.ok(rig.near<rig.far);Camera.cameraItem(rig);
});
test("UI, serialization and renderer connect all four domains",()=>{
 for(const marker of ['input[data-camera-item-field]','input[data-light-prop]','input[data-material-prop]','input[data-particle-prop]','sampleSpecialAnimation(c,"camera",TokieCamera.sampleItem','sampleSpecialAnimation(c,"light",sampled.props)','TokieLightRender.materialResponse(material,rgb,disableStudio,spatial,TokieMaterials.appearance)','scopedBurnSettings(particleRenderSettings(c)','lowerBurnScopes(active,position,particleRenderSettings)','validateSpecialAnimationOwner(c,c.animation)','id="colorMotionStart"','id="colorMotionEnd"'])assert.ok(html.includes(marker),marker);
 for(const m of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi))if(!/\bsrc=|type="importmap"|type="module"/.test(m[1])&&m[2].trim())assert.doesNotThrow(()=>new Function(m[2]));
});
