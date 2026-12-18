const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path");
const S=require("../engine/tokie-spatial.js"),P=require("../engine/tokie-model-preview.js");

test("render-order modes preserve legacy projects and resolve auto from camera presence",()=>{
 assert.equal(S.renderOrderMode(),"legacy");
 assert.equal(S.resolveRenderOrder("auto",false),"layer");
 assert.equal(S.resolveRenderOrder("auto",true),"depth");
 assert.equal(S.resolveRenderOrder("depth",false),"depth");
 assert.throws(()=>S.renderOrderMode("unknown"));
});

test("layer order paints upper tracks last and depth ties prefer the upper track",()=>{
 const items=[{id:1,layer:0,z:8},{id:2,layer:1,z:-3},{id:3,layer:2,z:-3}];
 const rows=(mode)=>S.policyRows(items,mode,c=>c.z).map(x=>x.id);
 assert.deepEqual(rows("layer"),[3,2,1]);
 assert.deepEqual(rows("depth"),[3,2,1]);
 assert.deepEqual(S.depthRows(items,false,()=>NaN).map(x=>x.id),[1,2,3]);
 assert.throws(()=>S.policyRows(items,"depth",()=>NaN));
});

test("layer depth scopes stop cross-track depth and bloom sharing only",()=>{
 assert.equal(P.sameDepthScope({},{ }),true);
 assert.equal(P.sameDepthScope({depthScope:"1:0"},{depthScope:"1:0"}),true);
 assert.equal(P.sameDepthScope({depthScope:"1:0"},{depthScope:"1:1"}),false);
});

test("native state, preview and fixed browser export use the same policy",()=>{
 const html=fs.readFileSync(path.join(__dirname,"../index.html"),"utf8");
 assert.ok(html.includes('id="renderOrderModeSelect"'));
 assert.ok(html.includes('nativeObject(doc,["schema","name","fps","width","height","layerCount","position","assets","items","camera","cameraKeys","cameraView","cameraEffects","renderOrderMode"'));
 assert.ok(html.includes("sceneOrder(visible,"));
 assert.ok(html.includes("sceneOrder(visuals,"));
 assert.ok(html.includes("screenFeedItems(plan.items,resolvedRenderOrder(true),rig)"));
 assert.ok(html.includes("assignDepthScopes(rows,active)"));
 assert.ok(html.includes("if(!ymDocument&&renderOrderMode!==\"legacy\")doc.renderOrderMode"));
 const project=fs.readFileSync(path.join(__dirname,"../scripts/render_project.py"),"utf8");
 assert.ok(project.includes('doc.get("renderOrderMode","legacy") != "legacy"'));
});
