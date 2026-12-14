const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path");
const L=require("../engine/tokie-lights.js"),R=require("../engine/tokie-light-render.js"),C=require("../engine/tokie-camera.js");
const p=props=>L.create("directional",props).props;
test("celestial mode is opt-in and uses existing light rotation and keyframes",()=>{
 assert.equal(p({}).directionalMode,"normal");
 assert.throws(()=>p({directionalMode:"star"}));assert.throws(()=>p({celestialSize:0}));assert.throws(()=>p({moonPhase:101}));
 const light=L.create("directional",{directionalMode:"moon",moonPhase:0},[{time:2,field:"moonPhase",value:100,ease:"linear"}]);
 assert.equal(L.sample(light,1).props.moonPhase,50);
 assert.deepEqual(R.directionalVolume(p({directionalMode:"sun"}),1920,1080),R.directionalVolume(p({}),1920,1080));
});
test("infinite sky projection uses opposite incoming direction and ignores translation",()=>{
 const rig=C.defaultItem(),sun=p({directionalMode:"sun",rotationX:90});
 const project=(props,camera=rig)=>R.celestialProjection(props,camera,1920,1080,C.itemViewPoint);
 const a=project(sun);assert.ok(a);assert.ok(Math.abs(a.x-960)<1e-8);assert.ok(Math.abs(a.y-540)<1e-8);
 const b=project(sun,{...rig,x:200,y:-100,z:4000});assert.ok(Math.abs(a.x-b.x)<1e-8&&Math.abs(a.y-b.y)<1e-8);
 assert.equal(project(p({directionalMode:"sun",rotationX:-90})),null);
 assert.equal(project(p({rotationX:90})),null);
 assert.equal(project({...sun,celestialVisible:false}),null);
 assert.ok(project({...sun,celestialSize:6}).r>a.r*1.9);
 assert.ok(project({...sun,rotationX:80}).y<540);
});
test("phase evolves from new to crescent to full and back",()=>{
 assert.equal(R.moonLight(0,0,0),0);assert.equal(R.moonLight(0,0,50),1);assert.equal(R.moonLight(0,0,100),0);
 assert.ok(R.moonLight(.8,0,25)>R.moonLight(-.8,0,25));
 assert.ok(R.moonLight(.8,0,75)<R.moonLight(-.8,0,75));
 const h=fs.readFileSync(path.join(__dirname,"../index.html"),"utf8");
 assert.ok(h.includes("drawCelestials(objectLightRows)"));assert.ok(h.includes("rows.unshift({surface:celestialExportCanvas"));
});
