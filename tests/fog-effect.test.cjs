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
test("mobile canvas admits only the independent fog particle kind",()=>{
 assert.equal(M.unsupportedReason({kind:"particle",particle:{type:"fog"}},{},false,true,false),null);
 assert.equal(M.unsupportedReason({kind:"particle",particle:{type:"mist"}},{},false,true,false),"素材種別 particle");
});
test("editor collects independent fog for preview and export, excluding normal particle passes",()=>{
 const h=fs.readFileSync("index.html","utf8");
 assert.ok(h.includes('if(type!=="fog")by("lightType").append'));
 assert.ok(h.includes("fogRows=sampleFogRows(active,lights)"));
 assert.ok(h.includes("fog=sampleFogRows(active,lights)"));
 assert.ok(h.includes('particleSettings(c).type!=="fog"'));
});
