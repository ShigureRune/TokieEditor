const test=require("node:test"),assert=require("node:assert/strict"),g=require("../engine/group-core.js");
test("nested paths retain parent consistency and reject partial mismatch",()=>{const a=[{id:1,start:2,length:3,layer:1},{id:2,start:4,length:1,layer:3}];const b=g.wrap(a,{id:"g_outer"}),c=g.wrap(b,{id:"g_inner"},1);assert.equal(c[0].groupPath.length,2);assert.ok(g.validate(c));assert.throws(()=>g.validate([c[0],{...c[1],groupPath:[{...c[1].groupPath[0],name:"mismatch"}]}]));assert.equal(a[0].groupPath,undefined);});
test("move preserves spacing and clamps as a unit",()=>{const a=[{id:1,start:2,length:3,layer:1},{id:2,start:4,length:1,layer:3}];const b=g.move(a,-100,100,10,5);assert.equal(b[0].start,0);assert.equal(b[1].start,2);assert.equal(b[0].layer,2);assert.equal(b[1].layer,4);});
test("nested transform, volume, and id remapping",()=>{const c={groupPath:[g.normalize({id:"g_a",x:10,scale:200,volume:50}),g.normalize({id:"g_b",rotation:90,opacity:50,volume:50})]};const v=g.transform(c,{x:10,y:0,scale:100,rotation:0,opacity:100});assert.ok(Math.abs(v.x-10)<1e-8);assert.ok(Math.abs(v.y-20)<1e-8);assert.equal(v.scale,200);assert.equal(v.opacity,50);assert.equal(g.volume(c),.25);let n=0;const a=g.remap([c,c],()=>"g_new"+(++n));assert.equal(a[0].groupPath[0].id,a[1].groupPath[0].id);assert.ok(g.validate(a));});

test("Y-up group edits preserve nested geometry and reject invalid numbers",()=>{
 const camera=require("../engine/tokie-camera.js");
 const convert=(settings,world)=>Object.fromEntries(Object.entries(settings).map(([key,value])=>[key,camera.inspectorValue(key,value,world)]));
 const outer=g.normalize({id:"g_outer",x:25,y:-80,rotation:-30,scale:150});
 const inner=g.normalize({id:"g_inner",x:-15,y:40,rotation:45,scale:80,opacity:70});
 const shown=[outer,inner].map(row=>convert(row,true));
 assert.equal(shown[0].y,80);assert.equal(shown[0].rotation,30);
 assert.equal(shown[1].y,-40);assert.equal(shown[1].rotation,-45);
 assert.deepEqual(shown.map(row=>convert(row,true)),[outer,inner]);
 const base={x:12,y:23,scale:100,rotation:10,opacity:100};
 const old=g.transform({groupPath:[outer,inner]},base);
 const world=g.transform({groupPath:shown},convert(base,true));
 for(const key of ["x","y","rotation","scale","opacity"])assert.ok(Math.abs(world[key]-camera.inspectorValue(key,old[key],true))<1e-8);
 assert.throws(()=>g.normalize(convert({...outer,y:NaN},true)));
 assert.throws(()=>g.normalize(convert({...outer,rotation:Infinity},true)));
 assert.deepEqual(convert(outer,false),outer);
 const html=require("node:fs").readFileSync(require("node:path").join(__dirname,"../index.html"),"utf8");
 assert.ok(html.includes("TokieCamera.inspectorValue(k,g[k],world)"));
 assert.ok(html.includes("TokieCamera.inspectorValue(k,el.value.trim()?Number(el.value):NaN,groupWorldCoordinates())"));
});
