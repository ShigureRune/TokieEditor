const test=require("node:test"),assert=require("node:assert/strict"),l=require("../engine/tokie-lights.js");
test("all six types expose valid common properties",()=>{
 assert.equal(Object.keys(l.types).length,6);
 for(const type of Object.keys(l.types)){
  const item=l.create(type,{color:"#FF0088",intensity:250,enabled:false});
  assert.equal(item.props.color,"#ff0088");
  assert.equal(item.props.intensity,250);
  assert.equal(item.props.enabled,false);
  assert.deepEqual(l.normalize(type,item.props),item.props);
 }
});
test("type-specific settings and bounded values",()=>{
 assert.equal(l.create("spot",{range:800,angle:60}).props.angle,60);
 assert.equal(l.create("mirrorBall",{dotCount:128,spinSpeed:-45,colorMode:"rainbow"}).props.dotCount,128);
 assert.equal(l.create("area",{width:400,height:100}).props.width,400);
 assert.throws(()=>l.create("ambient",{range:50}));
 assert.throws(()=>l.create("spot",{angle:180}));
 assert.throws(()=>l.create("mirrorBall",{dotCount:1.5}));
 assert.throws(()=>l.create("point",{color:"red"}));
 assert.throws(()=>l.create("point",{intensity:NaN}));
 assert.throws(()=>l.create("constructor"));
});
test("switch type preserves shared settings but not incompatible properties",()=>{
 const old=l.create("spot",{color:"#ff0000",intensity:50,range:100,angle:30});
 const next=l.switchType(old,"mirrorBall");
 assert.equal(next.props.color,"#ff0000");
 assert.equal(next.props.intensity,50);
 assert.equal(next.props.range,100);
 assert.equal(next.props.angle,undefined);
 assert.equal(next.props.dotCount,64);
 assert.equal(old.props.angle,30);
});

test("timeline and project hooks connect independent light items",()=>{
 const h=require("node:fs").readFileSync(require("node:path").join(__dirname,"../index.html"),"utf8");
 for(const marker of ['engine/tokie-lights.js','id="tlLight"','add("light",TokieLights.types.point,null','lightDraft(by("lightType").value)','state.light=lightSettings(c)','c.light=lightSettings(state)','d.light=lightSettings(c)','nativeObject(c.light,["lightType","props"],"light")','{light:lightSettings(c)}','["tlLight","光源アイテム"]','["light",[lightGroup]]'])assert.ok(h.includes(marker),marker);
 for(const m of h.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi))if(!/\bsrc\s*=/.test(m[1])&&!/\btype\s*=\s*["'](?:application\/json|module)/i.test(m[1]))assert.doesNotThrow(()=>new Function(m[2]));
});
