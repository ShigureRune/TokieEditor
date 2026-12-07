const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path"),vm=require("node:vm");
const root=path.join(__dirname,".."),html=fs.readFileSync(path.join(root,"index.html"),"utf8");
const ep=vm.runInNewContext(fs.readFileSync(path.join(root,"engine/environment-particles.js"),"utf8")+"\nEnvironmentParticles");
const sub=require("../engine/subtitle-effects.js");
const code=html.slice(html.indexOf("const sourceEffectCatalog="),html.indexOf("let effectsPreferredMode="));
const api=new Function("EnvironmentParticles","SubtitleEffects","effectPresetCommand",code+"\nreturn {effectCatalog,libraryModes,libraryCommand};")(ep,sub,(c,id)=>[{match:{id:c.id},set:{preset:id}}]);
test("catalog contains all presets with unique IDs",()=>{assert.equal(api.effectCatalog.length,105);assert.equal(new Set(api.effectCatalog.map(e=>e.key)).size,105);assert.equal(api.effectCatalog.filter(e=>e.kind==="particle").length,49);});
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