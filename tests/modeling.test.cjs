const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path");
const M=require("../engine/tokie-modeling.js");
test("all seven modeling primitives use fixed geometry and valid independent defaults",()=>{
 const names=["BoxGeometry","SphereGeometry","CylinderGeometry","ConeGeometry","PlaneGeometry","TorusGeometry","BoxGeometry"],T=Object.fromEntries(names.map(n=>[n,class{constructor(...args){this.kind=n;this.args=args;}}]));
 assert.equal(M.shapes.length,7);
 for(let i=0;i<M.shapes.length;i++){const row=M.fresh(M.shapes[i],i+1);assert.deepEqual(row.scale,[1,1,1]);assert.equal(M.geometry(T,row.shape).kind,names[i]);}
 const glass=M.fresh("glassBlock",8);assert.equal(glass.roughness,.04);assert.equal(glass.color,"#c8ecff");assert.match(glass.name,/ガラスブロック/);
 const material=M.glassMaterial({MeshPhysicalMaterial:class{constructor(settings){Object.assign(this,settings);}}},glass);assert.equal(material.transmission,1);assert.equal(material.ior,1.5);assert.equal(material.opacity,undefined);assert.equal(material.transparent,undefined);
 const a=M.fresh("cube",1),b=M.fresh("cube",2);a.position[0]=5;assert.equal(b.position[0],0);
});
test("editable source round trips and rejects invalid transforms, materials and duplicate IDs",()=>{
 const row=M.fresh("torus",1);row.rotation=[90,30,10];row.scale=[1,2,3];row.color="#AA55FF";
 const data={schema:"tokie-model/1",objects:[row]};const [out]=M.decode(JSON.parse(JSON.stringify(data)));
 assert.deepEqual(out.rotation,row.rotation);assert.equal(out.color,"#aa55ff");assert.notEqual(out.position,row.position);
 for(const patch of [{scale:[0,1,1]},{rotation:[NaN,0,0]},{position:[101,0,0]},{color:"red"},{roughness:2},{shape:"unknown"},{id:0}])assert.throws(()=>M.normalize({...row,...patch}));
 assert.throws(()=>M.decode({...data,objects:[row,row]}));assert.throws(()=>M.decode({...data,objects:Array.from({length:129},(_,i)=>M.fresh("cube",i+1))}));
});
test("modeling workspace is available on desktop and mobile and exports GLB or normal image asset",()=>{
 const html=fs.readFileSync(path.join(__dirname,"../index.html"),"utf8"),js=fs.readFileSync(path.join(__dirname,"../engine/tokie-modeling.js"),"utf8");
 for(const id of ["modelingOpen","modelingDialog","modelingObjects","modelingAdd","modelingApply","modelingGLB","modelingPNG","modelingSave","modelingLoad"])assert.equal([...html.matchAll(new RegExp('id="'+id+'"','g'))].length,1,id);
 assert.ok(html.includes('["modelingOpen","3Dモデリング"]'));assert.ok(html.includes("TokieModeling.setup("));assert.ok(html.includes('await addFiles([file],layer,position)'));
 assert.ok(js.includes("parseAsync(local.group,{binary:true,onlyVisible:true})"));assert.ok(js.includes("local.grid.visible=false;local.box.visible=false"));assert.ok(js.includes("onCapture(new File"));
});
