const test=require("node:test"),assert=require("node:assert/strict");
const H=require("../engine/tokie-height-fog.js"),L=require("../engine/tokie-lights.js");
const R=require("../engine/tokie-light-render.js"),P=require("../engine/tokie-portal.js"),G=require("../engine/tokie-portal-light.js");
const light=(type,props={},id=1)=>({id,layer:3,fogWorld:1,item:L.create(type,{volumeMode:"air",...props})});
const fog=(props={})=>({id:10,layer:0,fogWorld:1,item:L.create("fog",{fogMode:"volume",fogProfile:"height",
 fogSceneLights:true,fogVariation:0,fogDistance:500,intensity:450,fogAnisotropy:0,...props})});
const point=(props={})=>light("point",{z:0,range:240,...props});
function ray(config,x=0,y=0){
 const a=[0,0,0];
 for(const layer of config.layers)H.pointScatter({...layer,occluders:config.occluders},[x,y,300],[0,0,-1],600,config.points,a);
 return a;
}
test("all six source kinds use the same medium and select separate preview/fixed budgets",()=>{
 for(const [type,kind] of Object.entries({point:0,spot:1,directional:2,area:3,mirrorBall:5,fluorescent:6})){
  const r=light(type,{volumePreview:"draft",volumeExport:"fine"});
  const a=R.depthFog([], [r]),b=R.depthFog([], [r],[],true);
  assert.equal(a.points.length,1);assert.equal(a.points[0].kind,kind);
  assert.equal(a.points[0].beam.steps,8);assert.equal(b.points[0].beam.steps,32);
  assert.equal(a.resolution,96);assert.equal(b.resolution,256);
  assert.ok(ray(a).every(Number.isFinite));
 }
});
test("absent fields keep old lighting and explicit off suppresses scene scattering",()=>{
 const old={id:1,layer:1,item:L.create("point")};
 assert.equal(old.item.props.volumeMode,"legacy");assert.equal(old.item.props.volumeStrength,0);
 assert.equal(R.depthFog([],[old]),null);
 assert.equal(R.depthFog([],[point({volumeMode:"medium"})]),null);
 assert.equal(R.depthFog([],[point({volumeStrength:0})]),null);
 assert.equal(R.depthFog([fog()],[point({volumeMode:"off"})]).points,undefined);
 assert.equal(R.depthFog([fog()],[old]).points[0].beam,undefined);
 assert.equal(R.fluorescentVolume(light("fluorescent",{tubeGlobalFogStrength:50}),[fog()]),null);
});
test("spot gradient in world space softens at distance and fades towards cutoff",()=>{
 const spot=spread=>R.depthFog([],[light("spot",{range:300,angle:90,softness:0,volumeProfile:"native",volumeSpread:spread})]).points[0];
 const l=spot(100),hard=spot(0),profile=(a,d)=>H.distribution(a,d,.75)/H.distribution(a,d,1);
 assert.ok(profile(l,15)>profile(l,110)&&profile(l,110)>profile(l,230));
 assert.ok(profile(hard,230)>.999);
 assert.ok(H.distribution(l,20,1)>H.distribution(l,110,1));
 assert.equal(H.distribution(l,300,1),0);assert.equal(H.distribution(l,20,.6),0);
 assert.ok(H.distribution(l,50,.96)>H.distribution(l,50,.72));
});
test("the point distribution is radial, colored and deterministic; absorption can extinguish it",()=>{
 const config=R.depthFog([],[point({volumeTint:"#ff8000",volumeDensity:300})]);
 const a=ray(config,0,36);assert.deepEqual(a,ray(config,36,0));assert.deepEqual(a,ray(config,0,36));
 assert.ok(a[0]>a[1]&&a[1]>0&&a[2]===0);
 assert.ok(ray(config,0,95)[0]<a[0]);assert.equal(ray(config,250,0)[0],0);
 assert.deepEqual(ray(R.depthFog([],[point({volumeAbsorption:100})])),[0,0,0]);
});
test("one combined path uses sum of extinction, dedicated haze is not added per lamp",()=>{
 const a=point({volumeMode:"both",volumeHaze:20});
 const b=R.depthFog([fog()],[a]),twice=R.depthFog([fog()],[a,{...a,id:2}]);
 assert.equal(b.layers.length,1);assert.equal(b.points.length,1);
 assert.equal(b.haze,.0002);assert.equal(twice.haze,b.haze);
 assert.ok(Math.abs(ray(twice)[0]-2*ray(b)[0])<1e-9);
 const air=R.depthFog([],[point({volumeDensity:300})]);
 // Same source and optical thickness in the active interval. Scene fog also
 // attenuates the first 60 units between the camera and the sphere.
 assert.ok(Math.abs(ray(b)[0]/ray(air)[0]-Math.exp(-.002*60))<1e-7);
});
test("triangle wall and light size affect visibility independently from artistic falloff",()=>{
 const wall=[[20,-600,-600,20,600,-600,20,600,600],[20,-600,-600,20,600,600,20,-600,600]];
 const c=R.depthFog([],[point()],wall);
 assert.equal(ray(c,54)[0],0);assert.ok(ray(c,-54)[0]>0);
 assert.ok(ray(R.depthFog([],[point({volumeShadows:false})],wall),54)[0]>0);
 assert.ok(ray(R.depthFog([],[point()],wall.map(vertices=>({world:2,vertices}))),54)[0]>0);
});
test("W separation, GLB scene source and upper budget are preserved",()=>{
 const other={...point({volumeMode:"medium"}),fogWorld:2};
 assert.equal(R.depthFog([fog()],[other]).points,undefined);
 const row={...fog(),fogExternal:[{type:"point",position:[5,-8,4],range:100,color:[1,.2,.1],sourceGain:.1}]};
 const c=R.depthFog([row],[point({y:8})]);assert.equal(c.points[0].pos[1],-8);
 assert.deepEqual(c.points[1].pos,[5,-8,4]);
 assert.equal(R.depthFog([],Array.from({length:14},(_,i)=>({...point(),id:i}))).points.length,8);
});
test("only portal-admitted segments contribute and multiple routes do not double count",()=>{
 const gate={id:4,from:2,to:1,entry:P.frame([0,0,0],[0,0,0],20,40),exit:P.frame([0,0,0],[0,180,0],20,40)};
 const p=point({z:50}),[route]=G.routes([gate],[{id:1,world:2,type:"point",props:p.item.props,range:240}],new Map()).get(1);
 const row={...p,mask:route.mask,item:{...p.item,props:route.props}};
 const cfg=R.depthFog([],[row]);
 assert.ok(ray(cfg)[0]>0);assert.equal(ray(cfg,90,0)[0],0);
 assert.deepEqual(ray(cfg),ray(R.depthFog([],[row,row])));
});

test("bounded shadow acceleration preserves hard intersections on both sides of a wall",()=>{
 const faces=Array.from({length:32},(_,i)=>{
  const x=i*10-150;
  return {world:1,vertices:[x,-10,-5,x+9,-10,-5,x,10,-5]};
 });
 const tree=H.shadowTree(faces);
 for(let x=-175;x<=185;x+=3)for(const w of [1,2]){
  const a=[x,0,10],b=[x,0,-25];
  assert.equal(H.visible(null,a,b,tree,w),H.visible(null,a,b,faces,w));
 }
});
test("a dedicated medium has a forward lobe even without a sky item",()=>{
 const evalAt=g=>ray(R.depthFog([],[light("directional",{rotationX:90,volumeAnisotropy:g})]))[0];
 assert.ok(evalAt(.4)>evalAt(0)&&evalAt(0)>evalAt(-.4));
});
test("physical emitter size creates partial shadow without changing beam spread",()=>{
 const blade=[[20,0,-600,20,600,-600,20,600,600],[20,0,-600,20,600,600,20,0,600]];
 const p=point({emitterSize:24,volumeSpread:0});
 const open=ray(R.depthFog([],[p]),50)[0],half=ray(R.depthFog([],[p],blade),50)[0];
 assert.ok(half>0&&half<open);
});
