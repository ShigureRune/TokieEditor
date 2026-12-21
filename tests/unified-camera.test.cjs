const test=require("node:test"),assert=require("node:assert/strict"),c=require("../engine/tokie-camera.js");
test("fixed orthographic camera matches project dimensions and agreed coordinates",()=>{
 assert.deepEqual(c.fixedCamera(1920,1080),{projection:"orthographic",x:0,y:0,z:2000,rotationX:0,rotationY:0,rotationZ:0,left:-960,right:960,top:540,bottom:-540,near:1,far:10000});
 for(const z of [-4000,0,1000]){
  const p=c.fixedProjectPoint({x:150,y:200,z},1920,1080);
  assert.deepEqual(p,{x:1110,y:340,distance:2000-z,visible:true});
 }
 assert.equal(c.fixedProjectPoint({x:0,y:0,z:2000},1920,1080).visible,false);
 assert.equal(c.fixedProjectPoint({x:0,y:0,z:-8001},1920,1080).visible,false);
 assert.equal(c.fixedProjectPoint({x:961,y:0,z:0},1920,1080).visible,false);
 assert.equal(c.fixedProjectPoint({x:0,y:100,z:0},1920,1080).y,440);
 assert.equal(c.fixedProjectPoint({x:0,y:-100,z:0},1920,1080).y,640);
 assert.throws(()=>c.fixedCamera(0,1080));assert.throws(()=>c.fixedProjectPoint({x:NaN,y:0,z:0},1920,1080));
});
test("legacy Y-down boundary preserves X/Z; axial rotations reflect X/Z",()=>{
 assert.deepEqual(c.legacyToWorld({x:10,y:20,z:30}),{x:10,y:-20,z:30});
 assert.deepEqual(c.legacyRotationToWorld({x:10,y:20,z:30}),{x:-10,y:20,z:-30});
 assert.deepEqual(c.worldToLegacy(c.legacyToWorld({x:10,y:20,z:30})),{x:10,y:20,z:30});
});
test("camera candidates use existing effect layer order and half-open time intervals",()=>{
 const item=(id,layer,extra={})=>({id,kind:"camera",layer,start:2,length:3,...extra});
 const items=[item(1,0),item(2,1),item(3,2),item(4,3),item(5,4,{props:{visible:false}}),item(6,5,{kind:"light"})];
 assert.deepEqual(c.scopedCameraCandidates(items,1,2).map(x=>x.id),[3,4]);
 assert.deepEqual(c.scopedCameraCandidates(items,1,4.99,l=>l===3).map(x=>x.id),[3]);
 assert.deepEqual(c.scopedCameraCandidates(items,1,5),[]);
 assert.deepEqual(c.scopedCameraCandidates(items,1,1.99),[]);
 assert.deepEqual(c.scopedCameraCandidates(items,5,3),[]);
});

test("ordinary camera pose, Y-up motion and independent projections",()=>{
 const rig=c.defaultItem();
 assert.deepEqual(c.itemViewPoint({x:40,y:20,z:0},rig),{x:40,y:20,distance:2000});
 const moved=c.itemViewPoint({x:40,y:20,z:0},{...rig,x:10,y:15});
 assert.deepEqual(moved,{x:30,y:35,distance:2000});
 const v={x:40,y:20,z:0,rx:0,ry:0,rz:0,scale:1};
 assert.ok(!c.itemTransform(v,rig,50,50,1920,1080).includes("perspective("));
 assert.ok(c.itemTransform(v,{...rig,projection:"perspective"},50,50,1920,1080).includes("perspective("));
 assert.throws(()=>c.cameraItem({...rig,fov:0}));assert.throws(()=>c.cameraItem({...rig,projection:"invalid"}));
 const {near,far,...legacy}=rig;
 assert.deepEqual(c.cameraItem(legacy),rig);
 assert.equal(c.cameraItem({...rig,near:250}).near,250);
 assert.throws(()=>c.cameraItem({...rig,near:far}));
 assert.throws(()=>c.cameraItem({...rig,far:null}));
 assert.throws(()=>c.cameraItem({...rig,unknown:1}));
});
test("temporary overlap rule chooses nearest eligible layer, then newest ID",()=>{
 const row=(id,layer)=>({id,layer,kind:"camera",start:2,length:3});
 const rows=[row(3,3),row(4,2),row(5,2),row(6,1)];
 assert.equal(c.itemFor(rows,1,2).id,5);
 assert.equal(c.itemFor(rows,2,2).id,3);
 assert.equal(c.itemFor(rows,1,5),null);
 assert.equal(c.itemFor(rows,1,2,l=>l===2).id,3);
});
test("camera item keys evaluate clip time with stepped projection and ordered clipping",()=>{
 const start=c.defaultItem(),end={...start,projection:"perspective",x:100,near:5,far:20};
 const keys=[{time:1,frame:start,ease:"smooth"},{time:5,frame:end,ease:"linear"}];
 const settings=c.cameraItem({...start,keys});
 assert.deepEqual(c.sampleItem(settings,0),start);
 assert.equal(c.sampleItem(settings,2).x,15.625);
 assert.equal(c.sampleItem(settings,3).projection,"orthographic");
 assert.equal(c.sampleItem(settings,3).near,3);
 assert.equal(c.sampleItem(settings,3).far,5010);
 assert.deepEqual(c.sampleItem(settings,5),end);
 assert.throws(()=>c.cameraItem({...start,keys:[keys[1],keys[0]]}));
 assert.throws(()=>c.cameraItem({...start,keys:[{...keys[0],frame:{...start,keys}}]}));
});

test("unified world pose adapter preserves legacy rendering and reflects Y, X/Z rotation",()=>{
 const legacy={x:40,y:20,z:100,rx:15,ry:25,rz:-30,scale:1.25};
 const world=c.legacyPoseToWorld(legacy);
 assert.deepEqual(world,{x:40,y:-20,z:100,rx:-15,ry:25,rz:30,scale:1.25});
 assert.deepEqual(c.worldPoseToLegacy(world),legacy);
 for(const projection of ["orthographic","perspective"]){
  const rig={...c.defaultItem(),projection,x:10,y:30,rotationX:12,rotationY:24,rotationZ:36};
  const old=c.itemViewPoint(legacy,rig),now=c.worldItemViewPoint(world,rig);
  assert.deepEqual(now,{x:old.x,y:-old.y,distance:old.distance});
  assert.equal(c.worldItemTransform(world,rig,25,75,1920,1080),c.itemTransform(legacy,rig,25,75,1920,1080));
 }
 assert.deepEqual(c.worldItemViewPoint({x:0,y:100,z:0},c.defaultItem()),{x:0,y:100,distance:2000});
 assert.throws(()=>c.legacyPoseToWorld({...legacy,scale:NaN}));
});

test("inspector coordinate adapter is reversible and leaves legacy projects unchanged",()=>{
 for(const key of ["x","y","z","rotationX","rotationY","rotation","scale","opacity"]){
  for(const value of [-100,0,100]){
   const expected=["y","rotationX","rotation"].includes(key)?-value||0:value;
   assert.equal(c.inspectorValue(key,value,true),expected);
   assert.equal(c.inspectorValue(key,expected,true),value);
   assert.equal(c.inspectorValue(key,value,false),value);
  }
 }
 assert.equal(c.inspectorValue("name","素材",true),"素材");
 const html=require("node:fs").readFileSync(require("node:path").join(__dirname,"../index.html"),"utf8");
 assert.match(html,/function worldInspector\(c\)\{return initialOrthographic&&!ymDocument&&supportedSpatial\(c\)/);
 assert.ok(html.includes("TokieCamera.inspectorValue(k,raw,world)"));
 assert.ok(html.includes("TokieCamera.inspectorValue(k,bounded(n,Number(el.min),Number(el.max)),worldInspector(c))"));
});

test("Y-up keyframe edits preserve stored legacy values, timing and interpolation",()=>{
 const k=require("../engine/timeline-keyframes.js");
 const track={easing:"segments",start:50,segments:[{end:.5,value:-100,control:[.42,0,.58,1]},{end:1,value:200}]};
 const points=k.points(track,0);
 assert.deepEqual(points.map(p=>c.inspectorValue("y",p.value,true)),[-50,100,-200]);
 const changed=k.upsert(points,.5,c.inspectorValue("y",150,true),.5);
 assert.deepEqual(changed,{easing:"segments",start:50,segments:[{end:.5,value:-150,control:[.42,0,.58,1]},{end:1,value:200}]});
 assert.equal(track.segments[0].value,-100);
 assert.equal(c.inspectorValue("y",150,false),150);
 const html=require("node:fs").readFileSync(require("node:path").join(__dirname,"../index.html"),"utf8");
 assert.ok(html.includes("keyframeValue(c,key,input)"));
 assert.ok(html.includes("keyframeValue(c,field.value,evaluated(c,field.value,c.start+local))"));
 assert.ok(html.includes("TokieKeyframes.upsert(points,t,p.value,d.t)"));
});

test("motion editor reflects value and velocity samples without changing stored easing or time",()=>{
 const key="y",display=n=>c.inspectorValue(key,n,true);
 const values=[-50,150],control=[.42,0,.58,1];
 const shown=values.map(display);
 assert.deepEqual(shown,[50,-150]);
 assert.deepEqual(shown.map(display),values);
 for(const t of [0,.25,.5,.75,1]){
  const v=values[0]+(values[1]-values[0])*t;
  assert.equal(display(v),shown[0]+(shown[1]-shown[0])*t);
 }
 assert.equal(display(200),-200);
 assert.deepEqual(control,[.42,0,.58,1]);
 const html=require("node:fs").readFileSync(require("node:path").join(__dirname,"../index.html"),"utf8");
 assert.ok(html.includes("values:values.map(v=>motionDisplayValue(key,v))"));
 assert.ok(html.includes("display(formula?formulaAt(track,t):advancedVelocity(track,t))"));
 assert.ok(html.includes("v:display(seg.speed[j])"));
 assert.ok(html.includes("value=motionDisplayValue(by(\"motionField\").value,g.max-"));
 assert.ok(html.includes("詳細JSON・数式入力・生成する編集コードは従来座標"));
});

test("explicit world edit commands reflect only coordinate fields and preserve old commands",()=>{
 const old={match:{id:1},set:{props:{y:100,rotation:30,x:20}}};
 assert.equal(c.worldEditCommand(old),old);
 assert.deepEqual(c.worldEditCommand({...old,coordinateSystem:"legacy"}),old);
 assert.deepEqual(c.worldEditCommand({...old,coordinateSystem:"y-up"}),{match:{id:1},set:{props:{y:-100,rotation:-30,x:20}}});
 assert.equal(old.set.props.y,100);
 const input={coordinateSystem:"y-up",match:{id:1},set:{animation:{
  y:{easing:"segments",start:10,segments:[{end:1,value:50,control:[.2,.3,.8,.9]}]},
  rotationX:{easing:"velocityBezier",start:0,segments:[{end:1,x:[.2,.8],speed:[0,1,-2,3]}]},
  rotation:{easing:"repeat",values:[10,-20],cycles:3,direction:"pingpong"},
  x:{easing:"linear",values:[1,2]}}}};
 const original=JSON.stringify(input),out=c.worldEditCommand(input).set.animation;
 assert.deepEqual(out.y,{easing:"segments",start:-10,segments:[{end:1,value:-50,control:[.2,.3,.8,.9]}]});
 assert.deepEqual(out.rotationX.segments[0].speed,[0,-1,2,-3]);
 assert.deepEqual(out.rotation.values,[-10,20]);assert.deepEqual(out.x.values,[1,2]);
 assert.equal(JSON.stringify(input),original);
 assert.throws(()=>c.worldEditCommand({...old,coordinateSystem:"unknown"}));
 assert.throws(()=>c.worldEditCommand({coordinateSystem:"y-up",set:{props:{y:"100"}}}));
 assert.throws(()=>c.worldEditCommand({coordinateSystem:"y-up",set:{animation:{y:{easing:"formula"}}}}));
 assert.throws(()=>c.worldEditCommand({coordinateSystem:"y-up",set:{animation:{y:{easing:"wave",base:0,polarity:0}}}}));
 assert.throws(()=>c.worldEditCommand({coordinateSystem:"y-up",add:[]}));
 const html=require("node:fs").readFileSync(require("node:path").join(__dirname,"../index.html"),"utf8");
 assert.ok(html.includes("cmd=TokieCamera.worldEditCommand(cmd)"));
});

test("reflected wave, seeded random and formula preserve exact motion across time",()=>{
 const html=require("node:fs").readFileSync(require("node:path").join(__dirname,"../index.html"),"utf8");
 const a=html.indexOf("const effectCopy="),b=html.indexOf("function motionChoice()",a);
 assert.ok(a>=0&&b>a);
 const fs=require("node:fs"),path=require("node:path"),Particles=new Function(fs.readFileSync(path.join(__dirname,"../engine/environment-particles.js"),"utf8")+"\nreturn EnvironmentParticles;")();
 const engine=new Function("TokieCamera","TokieLights","TokieMaterials","EnvironmentParticles","const motionField={add(){}},Option=function(){};const bounded=(v,a,b)=>Math.max(a,Math.min(b,v));function validateCodeNumber(v,k,a,b,i=false){if(typeof v!=='number'||!Number.isFinite(v)||v<a||v>b||(i&&!Number.isInteger(v)))throw Error(k);}"+html.slice(a,b)+"return {workspaceValue,validateAdvanced,formulaAt};")(c,require("../engine/tokie-lights.js"),require("../engine/tokie-materials.js"),Particles);
 const tracks=[
  ...["sin","triangle","square","saw"].map(waveform=>({easing:"wave",base:25,amplitude:40,cycles:3,phase:.2,waveform})),
  ...["hold","linear","smooth"].map(interpolation=>({easing:"random",base:20,amplitude:45,steps:8,seed:12345,interpolation})),
  ...["value","velocity"].map(space=>({easing:"formula",space,expression:"a+b*sin(2*pi*c*t)",parameters:{a:20,b:30,c:2},start:50}))
 ];
 for(const track of tracks){
  const input={coordinateSystem:"y-up",set:{animation:{y:track}}};
  const flipped=c.worldEditCommand(input).set.animation.y;
  assert.equal(flipped.polarity,-1);
  engine.validateAdvanced(flipped,"y");
  for(let i=0;i<=100;i++){
   const t=i/100;
   assert.ok(Math.abs(engine.workspaceValue(flipped,t,2.5)+engine.workspaceValue(track,t,2.5))<1e-8,track.easing+" "+t);
   if(track.easing==="formula")assert.ok(Math.abs(engine.formulaAt(flipped,t)+engine.formulaAt(track,t))<1e-8);
  }
  assert.equal(track.polarity,undefined);
  assert.equal(c.worldEditCommand({coordinateSystem:"y-up",set:{animation:{y:flipped}}}).set.animation.y.polarity,1);
  assert.throws(()=>engine.validateAdvanced({...flipped,polarity:0},"y"));
 }
});

test("Y-up project file boundary preserves legacy data and independent camera fields",()=>{
 const source={schema:"tokie-project/1",initialProjection:"orthographic",items:[{
  kind:"image",props:{x:10,y:20,rotation:30,z:40,visible:true},animation:{y:{easing:"linear",values:[10,30]},rotation:{easing:"segments",start:5,segments:[{end:1,value:10}]},rotationX:{easing:"formula",space:"velocity",expression:"a*t",parameters:{a:20,b:0,c:0},start:10}},
  groupPath:[{id:"g_a",y:50,rotation:20}],effects:{shake:{amplitude:10}}
 },{kind:"camera",props:{visible:true},animation:{},cameraItem:{...c.defaultItem(),y:100}}]};
 const before=JSON.stringify(source),encoded=c.encodePlanarProject(source);
 assert.equal(encoded.planarCoordinates,"y-up");assert.equal(encoded.items[0].props.y,-20);
 assert.equal(encoded.items[0].groupPath[0].y,-50);
 assert.equal(encoded.items[0].animation.rotationX.polarity,-1);
 assert.deepEqual(encoded.items[1],source.items[1]);
 const decoded=c.decodePlanarProject(encoded);
 assert.equal(decoded.items[0].animation.rotationX.polarity,1);
 delete decoded.items[0].animation.rotationX.polarity;
 assert.deepEqual(decoded,source);
 assert.equal(JSON.stringify(source),before);
 assert.equal(c.decodePlanarProject(source),source);
 assert.throws(()=>c.decodePlanarProject({...encoded,planarCoordinates:"unknown"}));
 assert.throws(()=>c.encodePlanarProject(encoded));
 assert.throws(()=>c.decodePlanarProject({...encoded,initialProjection:undefined}));
});

test("camera inspector auto-applies without storing draft values in snapshots",()=>{
 const html=require("node:fs").readFileSync(require("node:path").join(__dirname,"../index.html"),"utf8");
 assert.ok(!html.includes('id="cameraItemApply"'));
 assert.ok(html.includes('cameraItemProjection").onchange=()=>cameraItemAutoChange(true)'));
 assert.ok(html.includes('input.addEventListener("input",()=>cameraItemAutoChange(false))'));
 assert.ok(html.includes('input.addEventListener("change",()=>cameraItemAutoChange(true))'));
 assert.ok(html.includes('cameraItemPreview={clip:c,value:next}'));
 assert.match(html,/cameraItemPreview=null;\s*const edit=portalCameraEdit\(c,next,at,ease,addKey\),value=edit\.value;\s*const before=beginNormalHistory\(\);c\.cameraItem=value/);
 assert.ok(html.includes('scoped?cameraRenderSettings(scoped):projectDefaultCamera()'));
 assert.ok(html.includes('const scoped=screenScopedCamera(row.layer,position'));
 const start=html.indexOf("  const t=visualSourceTime(c,position),billboard=",html.indexOf("function drawParticles("));
 const end=html.indexOf("  const sharedScope=",start);
 assert.ok(start>=0&&end>start);
 const C=require("../engine/tokie-camera.js"),R=require("../engine/tokie-light-render.js"),defaults=C.defaultItem();
 const run=new Function("c","p","n","position","clips","EnvironmentParticles","TokieCamera","TokieLightRender","readLayerSettings","cameraRenderSettings","projectDefaultCamera","spatialGroupLook","renderSpatialZ","cameraView","screenScopedCamera","visualSourceTime",html.slice(start,end)+"return {rig,bloom,key,origin};");
 function sample(p,selected=null){
  const item={id:8,start:0,layer:3},look={x:2,y:4,scale:100},view={enabled:false};
  return run(item,p,10,1,[],{billboardType:"minecraftBillboard"},C,R,()=>({hidden:false}),c=>c,()=>defaults,()=>look,()=>6,view,(layer,at,hidden)=>{assert.equal(layer,3);assert.equal(at,1);assert.equal(hidden(3),false);return selected;},()=>0);
 }
 const bright={type:"sparkle",opacity:100},rig={...defaults,bloomStrength:200,bloomRadius:40,bloomThreshold:20};
 const off=sample(bright),on=sample(bright,rig);
 assert.equal(off.rig,null);assert.equal(off.bloom,null);assert.equal(on.rig,rig);
 assert.deepEqual(on.bloom,{radius:40,gain:2,threshold:.2});assert.notEqual(off.key,on.key);
 assert.notEqual(on.key,sample(bright,{...rig,bloomStrength:300}).key);
 assert.equal(sample({type:"snow",opacity:100},rig).bloom,null);
 const billboard={type:"minecraftBillboard",motion:"spark",opacity:100};
 const legacy=sample(billboard),scoped=sample(billboard,rig);
 assert.equal(legacy.rig,defaults);assert.equal(legacy.bloom,null);assert.equal(scoped.rig,rig);
 assert.deepEqual(scoped.origin,{x:2,y:4,z:6,scale:1});assert.ok(scoped.bloom);
 assert.ok(html.includes('function cameraItemSettings(c){return TokieCamera.cameraItem(c.cameraItem);}'));
});

test("screen camera selection isolates worlds and preserves legacy camera selection",()=>{
 const html=require("node:fs").readFileSync(require("node:path").join(__dirname,"../index.html"),"utf8");
 const C=require("../engine/tokie-camera.js"),W=require("../engine/tokie-timeline-worlds.js");
 const start=html.indexOf("function screenScopedCamera("),end=html.indexOf("function clearScreenPreview(",start);
 assert.ok(start>=0&&end>start);
 const {starts,layerCount}=W.defaultLayout(),clips=[{id:1,kind:"camera",layer:7,start:0,length:3},{id:2,kind:"camera",layer:6,start:0,length:1},{id:3,kind:"camera",layer:8,start:0,length:3}];
 const get=new Function("clips","timelineWorldStarts","layerCount","TokieTimelineWorlds","TokieCamera","screenProject","screenWorldAt","portalView",html.slice(start,end)+"return screenScopedCamera;");
 const worldAt=(c,at)=>W.itemWorldId(starts,layerCount,W.layerAt(c,at));
 const scoped=get(clips,starts,layerCount,W,C,()=>true,worldAt),legacy=get(clips,starts,layerCount,W,C,()=>false,worldAt);
 assert.equal(scoped(0,.5,()=>false)?.id,2);
 assert.equal(scoped(0,1,()=>false),null);
 assert.equal(legacy(0,1,()=>false)?.id,1);
 assert.equal(scoped(7,1,()=>false)?.id,3);
 assert.equal(scoped(7,1,l=>l===8),null);
});
