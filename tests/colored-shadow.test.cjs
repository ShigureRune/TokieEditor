const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path"),vm=require("node:vm");
const read=p=>fs.readFileSync(path.join(__dirname,"..",p),"utf8");
const ctx={};vm.runInNewContext(read("engine/renderer/lighting.js"),ctx);
const L=ctx.TokieRendererLighting;
const glass=(p={})=>({color:{r:1,g:0,b:.5},transmission:1,opacity:1,...p});
test("linear RGB transmission respects material opacity and metallic fraction",()=>{
 assert.deepEqual(Array.from(L.transmissionTint(glass())),[1,0,.5]);
 assert.deepEqual(Array.from(L.transmissionTint(glass({opacity:.5}))),[1,.5,.75]);
 assert.deepEqual(Array.from(L.transmissionTint(glass({transmission:.5,metalness:.5}))),[.25,0,.125]);
});
test("opaque, textured and cutout materials stay on normal shadow path",()=>{
 for(const material of [null,glass({transmission:0}),glass({map:{}}),glass({alphaMap:{}}),glass({alphaTest:.1}),glass({visible:false})])assert.equal(L.transmissionTint(material),null);
});
test("shader patch targets only the first scoped spot or directional shadow",()=>{
 const v=read("engine/vendor/three-r170/build/three.module.min.js"),key="lights_fragment_begin:",a=v.indexOf(key)+key.length,b=v.indexOf('",lights_fragment_maps:',a);
 const chunk=JSON.parse(v.slice(a,b+1)),fragment="#include <shadowmap_pars_fragment>\nvoid main(){\n#include <lights_fragment_begin>\n}";
 const p=L.transmissionShader(fragment,chunk);
 assert.ok(p.includes("tokieTransmissionAt(vSpotLightCoord[ i ])"));
 assert.ok(p.includes("tokieTransmissionAt(vDirectionalShadowCoord[ i ])"));
 assert.ok(!p.includes("tokieTransmissionAt(vPointShadowCoord"));
 assert.ok(p.includes("d+0.00002>=p.z"));
 assert.equal(L.transmissionShader(fragment,"unsupported"),null);
});
test("receiver hook preserves prior compilation and clears uniforms after the pass",()=>{
 const chunk="directLight.color *= getShadow( spotShadowMap[ i ] );\ndirectLight.color *= getShadow( directionalShadowMap[ i ] );";
 let calls=0;const material={isMeshStandardMaterial:true,onBeforeCompile(){calls++},customProgramCacheKey(){return "old"}};
 const T={ShaderChunk:{lights_fragment_begin:chunk}},data={type:1,color:{},depth:{},strength:.5};
 L.setTransmission(T,material,data);
 const shader={fragmentShader:"#include <shadowmap_pars_fragment>\n#include <lights_fragment_begin>",uniforms:{}};
 material.onBeforeCompile(shader);
 assert.equal(calls,1);assert.equal(shader.uniforms.tokieTransmissionType.value,1);
 assert.equal(shader.uniforms.tokieTransmissionStrength.value,.5);
 assert.ok(material.customProgramCacheKey().startsWith("old|"));
 L.setTransmission(T,material,null);assert.equal(shader.uniforms.tokieTransmissionType.value,0);
});
test("unsupported receiver or shader keeps the ordinary opaque-shadow path",()=>{
 const chunk="directLight.color *= getShadow( spotShadowMap[ i ] );\ndirectLight.color *= getShadow( directionalShadowMap[ i ] );";
 const T={ShaderChunk:{lights_fragment_begin:chunk}},standard={isMeshStandardMaterial:true};
 assert.equal(L.transmissionAvailable(T,[standard,{isMeshBasicMaterial:true}]),true);
 assert.equal(L.transmissionAvailable(T,[standard,{isShaderMaterial:true}]),false);
 assert.equal(L.transmissionAvailable(T,[{isMeshBasicMaterial:true}]),false);
 assert.equal(L.transmissionAvailable({},[standard]),false);
});
