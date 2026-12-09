const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs");
const M=require("../engine/tokie-modeling.js");
const SW=require("../sw.js");

test("modeling primitives validate defaults, geometry and data round trips",()=>{
 const names=["BoxGeometry","SphereGeometry","CylinderGeometry","ConeGeometry","PlaneGeometry","TorusGeometry","BoxGeometry"];
 const T=Object.fromEntries(names.map(n=>[n,class{constructor(...args){this.kind=n;this.args=args;}}]));
 assert.equal(M.shapes.length,7);
 for(let i=0;i<M.shapes.length;i++){const row=M.fresh(M.shapes[i],i+1);assert.equal(M.geometry(T,row.shape).kind,names[i]);assert.deepEqual(M.normalize(row),row);}
 const glass=M.fresh("glassBlock",8);assert.equal(glass.color,"#c8ecff");assert.equal(glass.roughness,.04);assert.match(glass.name,/ガラスブロック/);
 const [restored]=M.decode({schema:"tokie-model/1",objects:[glass]});assert.deepEqual(restored,glass);
 assert.throws(()=>M.normalize({...glass,shape:"unknown"}));
});

test("modeling workspace mounts for desktop and mobile and uses local Three.js r170",()=>{
 const html=fs.readFileSync("index.html","utf8"),js=fs.readFileSync("engine/tokie-modeling.js","utf8");
 assert.ok(html.includes('"three":"./engine/vendor/three-r170/build/three.module.min.js?rev=0.34.8"'));
 assert.ok(js.includes('doc.querySelector(\'.wsMenu[data-access="t"] .wsMenuItems\')'));
 assert.ok(js.includes('doc.querySelector("#mobMoreDialog .mobMoreBody")'));
 assert.ok(js.includes('section.querySelector("h3")?.textContent==="追加・素材"'));
 for(const id of ["modelingDialog","modelingHost","modelingShape","modelingGLB","modelingPNG","modelingSave","modelingLoad"])assert.ok(js.includes(id));
 assert.ok(js.includes("transmission:.96,ior:1.5,thickness:.65,clearcoat:1"));
});

test("Three.js vendor modules refresh through the service worker",()=>{
 assert.equal(SW.shouldRefresh("/TokieEditor/engine/vendor/three-r170/build/three.module.min.js","/TokieEditor/","GET",true),true);
 assert.equal(SW.shouldRefresh("/TokieEditor/engine/vendor/three-r170/LICENSE","/TokieEditor/","GET",true),false);
});
