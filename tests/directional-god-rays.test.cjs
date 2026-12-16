const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path");
const render=require("../engine/tokie-light-render.js"),lights=require("../engine/tokie-lights.js");
const read=p=>fs.readFileSync(path.join(__dirname,"..",p),"utf8");
test("directional volume matches existing world light direction",()=>{
 const p=lights.create("directional",{rotationX:42,rotationY:15,rotationZ:22}).props;
 const v=render.directionalVolume(p,1920,1080),d=render.direction3(p);
 assert.deepEqual(v.direction,[d[0],-d[1],d[2]]);
 assert.ok(Math.abs(Math.hypot(...v.direction)-1)<1e-12);
 assert.equal(v.range,2*Math.hypot(1920,1080));
 assert.equal(render.directionalVolume({...p,enabled:false},1920,1080),null);
 assert.equal(render.directionalVolume({...p,intensity:0},1920,1080),null);
 assert.equal(render.directionalVolume(p,1,1).range,1000);
 assert.equal(render.directionalVolume(p,1e9,1e9).range,20000);
});
test("orthographic light depth maps are linear and distinct from spot maps",()=>{
 const n=.001,decode=d=>n+(1-n)*d;
 for(const z of [n,.1,.5,1])assert.ok(Math.abs(decode((z-n)/(1-n))-z)<1e-12);
 assert.ok(decode(.2)<.5);
 const s=read("engine/renderer/lighting.js");
 for(const m of ["parallelBeam?mix(beamShadowNear,1.0,d)","new THREE.OrthographicCamera()","left:-radius,right:radius","setFromUnitVectors(down,parallelDirection)","parallelBeam?1.0:","mesh.quaternion.identity()"])assert.ok(s.includes(m),m);
});
test("directional volume shares spotlight budget and existing scope",()=>{
 const h=read("index.html"),s=read("engine/renderer/scene.js");
 for(const m of ["let volumeBudget=2","if(volumeBudget<=0)break","row.item.lightType!==\"directional\"","volumeBudget--;rows.push","visible:false,color:p.color,size:1","TokieLightRender.directionalVolume(p,projectWidth,projectHeight)"])assert.ok(h.includes(m),m);
 assert.ok(s.includes("r.shadowCaster&&r.shadowScope?.includes(row.lightId??row.id)"));
});
