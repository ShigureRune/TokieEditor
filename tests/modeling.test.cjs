const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs");
const M=require("../engine/tokie-modeling.js");
const SW=require("../sw.js");

test("model room saves imported sources and validates punctual lights",()=>{
 const base=M.fresh("cube",1);
 const imported={...base,shape:"glb",source:"AAAA"};
 const light={...base,id:2,shape:"light",lightType:"spot",intensity:25,range:100,angle:45};
 assert.deepEqual(M.decode({schema:"tokie-model/1",objects:[imported,light]}),[imported,light]);
 for(const bad of [{...light,angle:0},{...light,lightType:"unknown"},{...imported,source:"!"}]){
  assert.throws(()=>M.decode({schema:"tokie-model/1",objects:[bad]}));
 }
});

test("all modeling primitives use fixed geometry and valid independent defaults",()=>{
 const names=["BoxGeometry","SphereGeometry","CylinderGeometry","ConeGeometry","PlaneGeometry","TorusGeometry","BoxGeometry"];
 const T=Object.fromEntries(names.map(n=>[n,class{constructor(...args){this.kind=n;this.args=args;}}]));
 assert.equal(M.shapes.length,7);
 for(let i=0;i<M.shapes.length;i++){const row=M.fresh(M.shapes[i],i+1);assert.deepEqual(row.scale,[1,1,1]);assert.equal(M.geometry(T,row.shape).kind,names[i]);}
 const glass=M.fresh("glassBlock",8);assert.equal(glass.roughness,.04);assert.equal(glass.color,"#c8ecff");assert.match(glass.name,/ガラスブロック/);
 const material=M.glassMaterial({MeshPhysicalMaterial:class{constructor(settings){Object.assign(this,settings);}}},glass);
 assert.equal(material.transmission,1);assert.equal(material.ior,1.5);assert.equal(material.thickness,.65);assert.equal(material.clearcoat,1);
 assert.equal(material.opacity,undefined);assert.equal(material.transparent,undefined);
 const a=M.fresh("cube",1),b=M.fresh("cube",2);a.position[0]=5;assert.equal(b.position[0],0);
});

test("editable source round trips and rejects invalid transforms, materials and duplicate IDs",()=>{
 const row=M.fresh("torus",1);row.rotation=[90,30,10];row.scale=[1,2,3];row.color="#AA55FF";
 const data={schema:"tokie-model/1",objects:[row]},[out]=M.decode(JSON.parse(JSON.stringify(data)));
 assert.deepEqual(out.rotation,row.rotation);assert.equal(out.color,"#aa55ff");assert.notEqual(out.position,row.position);
 for(const patch of [{scale:[0,1,1]},{rotation:[NaN,0,0]},{position:[101,0,0]},{color:"red"},{roughness:2},{shape:"unknown"},{id:0}])assert.throws(()=>M.normalize({...row,...patch}));
 assert.throws(()=>M.decode({...data,objects:[row,row]}));assert.throws(()=>M.decode({...data,objects:Array.from({length:129},(_,i)=>M.fresh("cube",i+1))}));
});

test("modeling workspace mounts on desktop and mobile and adds GLB models to timeline",()=>{
 const html=fs.readFileSync("index.html","utf8"),js=fs.readFileSync("engine/tokie-modeling.js","utf8");
 assert.ok(html.includes('"three":"./engine/vendor/three-r170/build/three.module.min.js?rev=0.34.8"'));
 assert.ok(html.includes("const modelingUi=TokieModeling.mount()"));assert.ok(html.includes("TokieModeling.setup({...modelingUi,"));
 assert.ok(html.includes("onAddModel:async file=>"));assert.ok(html.includes("await addFiles([file],layer,position)"));
 assert.ok(js.includes("doc.querySelector('.wsMenu[data-access=\"t\"] .wsMenuItems')"));
 assert.ok(js.includes('doc.querySelector("#mobMoreDialog .mobMoreBody")'));
 assert.ok(js.includes('section.querySelector("h3")?.textContent==="追加・素材"'));
 assert.ok(js.includes('"modelingOpenMobile"'));
 for(const id of ["modelingDialog","modelingHost","modelingShape","modelingTimeline","modelingGLB","modelingPNG","modelingSave","modelingLoad"])assert.ok(js.includes(id));
 assert.ok(js.includes("parseAsync(local.group,{binary:true,onlyVisible:true})"));assert.ok(js.includes("onAddModel(new File([bytes]"));
});

test("Three.js vendor modules refresh through the service worker",()=>{
 assert.equal(SW.shouldRefresh("/TokieEditor/engine/vendor/three-r170/build/three.module.min.js","/TokieEditor/","GET",true),true);
 assert.equal(SW.shouldRefresh("/TokieEditor/engine/vendor/three-r170/LICENSE","/TokieEditor/","GET",true),false);
});
