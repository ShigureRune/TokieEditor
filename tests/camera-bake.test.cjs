const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path");
const camera=require("../engine/tokie-camera.js"),cmd=require("../engine/tokie-commands.js");
const item=(id=1)=>({id,kind:"text",props:{x:100,y:0,z:-100,rotation:30,basePoint:"CenterCenter"}});
test("inverse translation and roll preserve existing rotation convention",()=>{
 assert.deepEqual(camera.transform(item().props,{x:20,y:10,z:200,roll:0}),{x:80,y:-10,z:-300,rotation:30});
 assert.deepEqual(camera.transform(item().props,{x:0,y:0,z:0,roll:90}),{x:0,y:-100,z:-100,rotation:-60});
 assert.throws(()=>camera.transform(item().props,{x:0,y:0,z:NaN,roll:0}));
});
test("static bake is atomic, nonmutating and skips audio",()=>{
 const a=item(),before=JSON.stringify(a),rig={x:20,y:0,z:0,roll:0};
 assert.deepEqual(camera.plan([a,{id:2,kind:"audio"}],rig),[{match:{id:1},set:{props:{x:80,y:0,z:-100,rotation:30}}}]);
 assert.equal(JSON.stringify(a),before);
 for(const flags of [{locked:true},{grouped:true},{animated:true},{effects:true},{portrait:true},{voice:true},{kind:"particle"},{kind:"psd"},{props:{...a.props,basePoint:"TopLeft"}}])assert.throws(()=>camera.plan([a,{...item(3),...flags}],rig));
 assert.equal(camera.plan([a],{x:-3840,y:0,z:0,roll:0})[0].set.props.x,3940);
 assert.throws(()=>camera.plan([a],{x:0,y:0,z:0,roll:0}));
 assert.throws(()=>camera.plan([a,a],rig));
});
test("camera CLI and GUI use the shared preview and validated editing path",()=>{
 assert.deepEqual(cmd.parse("/camera preview 100 0 200 15"),{name:"camera",args:["preview","100","0","200","15"]});
 const html=fs.readFileSync(path.join(__dirname,"../index.html"),"utf8");
 assert.ok(html.includes('id="cameraBakeOpen"'));assert.ok(html.includes("setupCameraBake();"));
 assert.ok(html.includes("TokieCamera.plan(items,camera)"));assert.ok(html.includes("preview=tokiePreviewEdit(json)"));assert.ok(html.includes("applyCodeText(json,true)"));
});
