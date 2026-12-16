const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs");
const P=require("node:vm").runInNewContext(fs.readFileSync(require("node:path").join(__dirname,"../engine/environment-particles.js"),"utf8")+"\nEnvironmentParticles"),L=require("../engine/tokie-light-render.js"),M=require("../engine/tokie-mobile-export.js"),Lights=require("../engine/tokie-lights.js");
test("independent fog preserves the legacy fog math, without direct illumination",()=>{
 const p=P.normalize({type:"fog",fogVolume:0});assert.equal(p.fogDensity,100);assert.equal(p.color,"#aab5c5");assert.equal(p.fogVolume,0);
 assert.throws(()=>P.normalize({type:"fog",fogDensity:-1}));assert.throws(()=>P.normalize({type:"fog",count:2}));
 const c={kind:"particle",id:2,layer:3,start:0,length:5,props:{visible:true}},r=L.fogEffectRow(c,p,2);
 const old={item:Lights.create("fog"),id:2,layer:3,time:0};
 assert.equal(L.fogDensity([r]),L.fogDensity([old]));assert.deepEqual(L.fogAppearance([r]),L.fogAppearance([old]));
 assert.equal(L.suppressesNeutralLight([r],0),false);assert.deepEqual(L.atPoint(r,{x:0,y:0,z:0}),[0,0,0]);
 assert.equal(L.fogEffectRow(c,p,5),null);assert.equal(L.fogEffectRow({...c,props:{visible:false}},p,2),null);
 assert.equal(L.fogEffectRow({...c,fadeIn:2},p,1).item.props.intensity,50);
 assert.equal(L.fogEffectRow({...c,fadeOut:2},p,4).item.props.intensity,50);
 assert.equal(L.fogEffectRow(c,{...p,fogDensity:0},2),null);
 let clears=0;P.draw({clearRect(){clears++;}},p,0,100,100);assert.equal(clears,1);
});
test("mobile canvas admits both independent fog and ordinary particles, with separate draw routes",()=>{
 assert.equal(M.unsupportedReason({kind:"particle",particle:{type:"fog"}},{},false,true,false),null);
 assert.equal(M.unsupportedReason({kind:"particle",particle:{type:"mist"}},{},false,true,false),null);
 const E=require("../engine/renderer/effects.js"),clips=[{id:1,kind:"particle",particle:{type:"fog"}},{id:2,kind:"particle",particle:{type:"mist"}}];
 assert.deepEqual(E.particlePlan(clips,c=>P.normalize(c.particle),()=>true,P).map(r=>r.c.id),[2]);
});
test("editor collects independent fog for preview and export, excluding normal particle passes",()=>{
 const h=fs.readFileSync("index.html","utf8");
 assert.ok(h.includes('Object.entries(TokieLights.types)'));
 assert.ok(h.includes("fogRows=sampleFogRows(active,lights)"));
 assert.ok(h.includes("fog=sampleFogRows(active,lights)"));
 assert.ok(h.includes("TokieLightRender.legacyFogAppearance(fogRows)"));
 assert.ok(h.includes('TokieRenderEffects.particlePlan(active,'));
 assert.ok(h.includes('c.particle?.type==="fog"'));
 assert.ok(h.includes('TokieLightRender.fogEffectRow(c,particleRenderSettings(c),position)'));
});

test("new light fog uses volume but legacy project decoding remains unchanged",()=>{const newFog={item:Lights.createNew("fog")},old={item:Lights.create("fog")},explicit={item:Lights.createNew("fog",{fogMode:"legacy"})};assert.equal(newFog.item.props.fogMode,"volume");assert.equal(old.item.props.fogMode,"legacy");assert.equal(explicit.item.props.fogMode,"legacy");assert.equal(Lights.switchType(Lights.create("point"),"fog").props.fogMode,"volume");assert.equal(Lights.switchType(old.item,"fog").props.fogMode,"legacy");assert.equal(L.legacyFogAppearance([newFog]).alpha,0);assert.equal(L.legacyFogAppearance([rowForTest()]).alpha,0);assert.equal(L.legacyFogAppearance([old,newFog]).alpha,L.fogAppearance([old]).alpha);assert.ok(L.volumetricFog([newFog]));assert.ok(L.depthFog([newFog]));});
function rowForTest(){return L.fogEffectRow({kind:"particle",id:1,layer:1,start:0,length:5},P.normalize({type:"fog"}),1);}
