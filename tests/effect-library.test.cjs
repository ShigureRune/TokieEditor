const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path"),vm=require("node:vm");
const root=path.join(__dirname,".."),html=fs.readFileSync(path.join(root,"index.html"),"utf8");
const ep=vm.runInNewContext(fs.readFileSync(path.join(root,"engine/environment-particles.js"),"utf8")+"\nEnvironmentParticles");
const sub=require("../engine/subtitle-effects.js");
const code=html.slice(html.indexOf("const sourceEffectCatalog="),html.indexOf("let effectsPreferredMode="));
const api=new Function("EnvironmentParticles","SubtitleEffects","effectPresetCommand",code+"\nreturn {effectCatalog,libraryModes,libraryCommand,emptyEffectCommand,meshShatterSettings};")(ep,sub,(c,id)=>[{match:{id:c.id},set:{preset:id}}]);
test("catalog contains all presets and the ordered particle chain with unique IDs",()=>{assert.equal(api.effectCatalog.length,113);assert.equal(new Set(api.effectCatalog.map(e=>e.key)).size,113);assert.equal(api.effectCatalog.filter(e=>e.kind==="particle").length,52);const chain=api.effectCatalog.find(e=>e.id==="particleChain");assert.equal(chain.name,"連鎖エフェクト（破砕→炎→灰化→消滅）");assert.equal(ep.normalize(api.libraryCommand(chain,"new",null,0,0,10,60,false)[0].addParticles[0].particle).type,"particleChain");});
test("library commands, selection and YMMP restrictions",()=>{
 const particle=api.effectCatalog.find(e=>e.id==="dissolveBurn"),source=api.effectCatalog.find(e=>e.id==="burn"&&e.kind==="source"),clip={id:5,kind:"image"},p={id:8,kind:"particle"};
 assert.deepEqual(api.libraryModes(source,null,false),[]);
 assert.deepEqual(api.libraryModes(source,clip,true),["source"]);
 assert.deepEqual(api.libraryModes(particle,p,false),["new","replace"]);
 assert.deepEqual(api.libraryModes(particle,p,true),[]);
 assert.throws(()=>api.libraryCommand(particle,"new",null,0,0,14400,60,true));
 const cmd=api.libraryCommand(particle,"new",clip,14399.99,3,14400,60,false)[0].addParticles[0];
 assert.ok(cmd.start+cmd.length<=14400+1e-9);assert.equal(ep.normalize(cmd.particle).type,"dissolveBurn");
 assert.equal(api.libraryCommand(particle,"replace",p,0,0,14400,60,false)[0].set.particle.type,"dissolveBurn");
 assert.equal(api.libraryCommand(source,"source",clip,0,0,14400,60,false)[0].match.id,5);
});
 test("empty effect item is inert and can be configured in place",()=>{
 const cmd=api.emptyEffectCommand(2,3,14400,60)[0].addParticles[0];
 assert.equal(cmd.name,"エフェクトアイテム");assert.equal(cmd.start,2);assert.equal(cmd.layer,3);assert.equal(cmd.particle.type,"none");
 const empty=ep.normalize(cmd.particle);assert.equal(empty.type,"none");assert.throws(()=>ep.normalize({type:"none",count:2}));
 let clears=0;ep.draw({clearRect(){clears++;}},empty,0,100,100);assert.equal(clears,1);
 const entry=api.effectCatalog.find(e=>e.id==="snow"&&e.kind==="particle");
 const change=api.libraryCommand(entry,"replace",{id:9,kind:"particle"},2,3,14400,60,false)[0];assert.equal(change.match.id,9);assert.equal(ep.normalize(change.set.particle,empty).type,"snow");assert.equal(ep.normalize({type:"none"},ep.normalize({type:"snow"})).type,"none");
 assert.ok(html.includes('by("tlEffects").onclick=()=>addEmptyEffectItem();'));const effects=fs.readFileSync(path.join(root,"engine/renderer/effects.js"),"utf8");assert.ok(effects.includes('p.type!=="none"'));assert.ok(html.includes("TokieRenderEffects.particlePlan"));
 });

test("3D shatter dispatch and dimension metadata",()=>{const shatter=api.effectCatalog.find(e=>e.id==="shatter3d"),model={id:1,kind:"model"},text={id:2,kind:"text",material:{text3D:true}},flat={id:3,kind:"text"};assert.equal(shatter.dimension,"both");for(const c of [model,text]){assert.ok(api.libraryModes(shatter,c,false).includes("source"));assert.ok(!api.libraryModes(shatter,c,true).includes("source"));assert.equal(api.libraryCommand(shatter,"source",c,0,0,10,60,false)[0].set.effects.meshShatter.count,64);}assert.ok(api.libraryCommand(shatter,"source",flat,0,0,10,60,false)[0].set.effects.attached.shatter3d);const blur=api.effectCatalog.find(e=>e.id==="blur");assert.deepEqual(api.libraryModes(blur,model,false),[]);assert.throws(()=>api.meshShatterSettings({count:126}));assert.throws(()=>api.meshShatterSettings({duration:NaN}));});

test("bounded fog is an independent 2D/3D effect, never attached",()=>{const fog=api.effectCatalog.find(e=>e.id==="fog"&&e.kind==="particle");assert.equal(fog.dimension,"both");assert.deepEqual(api.libraryModes(fog,{kind:"image"},false),["new"]);assert.deepEqual(api.libraryModes(fog,{kind:"particle"},false),["new","replace"]);assert.deepEqual(api.libraryModes(fog,null,true),[]);assert.equal(ep.normalize(api.libraryCommand(fog,"new",null,0,0,10,60,false)[0].addParticles[0].particle).fogVolume,1);});

test("V6 can attach particles and burn without changing mesh shatter dispatch",()=>{
 const c={id:2,kind:"text",material:{text3D:true}},snow=api.effectCatalog.find(e=>e.id==="snow"),burn=api.effectCatalog.find(e=>e.id==="burn"&&e.kind==="source");
 assert.deepEqual(api.libraryModes(snow,c,false),["new","source"]);
 assert.ok(api.libraryCommand(snow,"source",c,0,0,10,60,false)[0].set.effects.attached.snow);
 assert.deepEqual(api.libraryModes(burn,c,false),["source"]);
});
