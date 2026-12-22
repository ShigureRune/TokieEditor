const test=require("node:test"),assert=require("node:assert/strict"),l=require("../engine/tokie-lights.js");
test("all eight types expose valid common properties",()=>{
 assert.equal(Object.keys(l.types).length,8);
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
 assert.equal(l.create("spot").props.z,0);
 assert.equal(l.create("point").props.z,500);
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
 for(const marker of ['engine/tokie-lights.js','id="tlLight"','add("light",TokieLights.types.point,null','lightDraft(by("lightType").value)','state.light=lightSettings(c)','c.light=lightSettings(state)','d.light=lightSettings(c)','nativeObject(c.light,["lightType","props","keys"],"light")','{light:lightSettings(c)}','["tlLight","光源アイテム"]','["light",[lightGroup]]'])assert.ok(h.includes(marker),marker);
 for(const m of h.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi))if(!/\bsrc\s*=/.test(m[1])&&!/\btype\s*=\s*["'](?:application\/json|module|importmap)/i.test(m[1]))assert.doesNotThrow(()=>new Function(m[2]));
});

const render=require("../engine/tokie-light-render.js");
function fakeCanvas(){
 const calls=[],ctx={calls,save(){calls.push("save");},restore(){calls.push("restore");}};
 for(const k of ["clearRect","fillRect","beginPath","moveTo","arc","closePath","clip","translate","rotate","scale"])ctx[k]=(...v)=>calls.push([k,...v]);
 for(const k of ["createRadialGradient","createLinearGradient"])ctx[k]=(...v)=>{calls.push([k,...v]);return {addColorStop:(...a)=>calls.push(["stop",...a])};};
 return ctx;
}
test("all illuminating types produce bounded drawing commands",()=>{
 for(const type of Object.keys(l.types)){
  const ctx=fakeCanvas();render.draw(ctx,[{item:l.create(type),time:1}],960,540,1920);
  assert.equal(ctx.calls.some(x=>Array.isArray(x)&&x[0]==="fillRect"),type!=="fog",type);
  assert.equal(ctx.calls.filter(x=>x==="save").length,ctx.calls.filter(x=>x==="restore").length);
  assert.equal(ctx.calls.some(x=>Array.isArray(x)&&x.some(v=>typeof v==="number"&&!Number.isFinite(v))),false);
 }
});
test("disabled and zero-strength lights do not draw; brightness is monotonic",()=>{
 const ctx=fakeCanvas();render.draw(ctx,[{item:l.create("point",{enabled:false}),time:0},{item:l.create("ambient",{intensity:0}),time:0}],960,540,1920);
 assert.equal(ctx.calls.some(x=>Array.isArray(x)&&x[0]==="fillRect"),false);
 assert.equal(render.strength(0),0);assert.ok(render.strength(100)>render.strength(50));
});
test("mirror ball is deterministic, changes with time, and honors the dot budget",()=>{
 const item=l.create("mirrorBall",{dotCount:512,spinSpeed:30,colorMode:"rainbow"});
 const a=fakeCanvas(),b=fakeCanvas(),c=fakeCanvas();
 assert.equal(render.drawOne(a,item,1,960,540,.5,8),8);
 render.drawOne(b,item,1,960,540,.5,8);render.drawOne(c,item,2,960,540,.5,8);
 assert.deepEqual(a.calls,b.calls);assert.notDeepEqual(a.calls,c.calls);
 const many=fakeCanvas();render.draw(many,Array.from({length:20},()=>({item,time:0})),960,540,1920);
 assert.equal(many.calls.filter(x=>Array.isArray(x)&&x[0]==="createRadialGradient").length,1024);
});
test("spotlight 2D coverage stays per-pixel and honors XYZ range",()=>{
 const spot=l.create("spot",{x:0,y:-40,z:0,range:140,angle:30,softness:0,intensity:800,targetMode:"scene"});
 const row={item:spot,layer:1,time:0},plane={width:160,height:90,x:0,y:0,z:0,scale:1,rx:0,ry:0,rz:0,ax:.5,ay:.5};
 const inside=render.spatialExposure([row],2,render.surfacePoint(plane,.515625,.515625),0);
 const outside=render.spatialExposure([row],2,render.surfacePoint(plane,.765625,.515625),0);
 assert.ok(inside[0]>.8,inside);assert.deepEqual(outside,[0,0,0]);
 const outOfRange=l.create("spot",{x:0,y:-40,z:500,range:140,angle:30,softness:0,intensity:800,targetMode:"scene"});
 const point=render.surfacePoint(plane,.515625,.515625);
 assert.deepEqual(render.spatialExposure([{item:outOfRange,layer:1,time:0}],2,point,0),[0,0,0]);
 const sceneRow={item:outOfRange,layer:1,time:0},planePoint={x:0,y:-40,z:0};
 assert.deepEqual(render.objectLight([sceneRow],2,planePoint,0),[0,0,0]);
 assert.deepEqual(render.modelLights([sceneRow],2,planePoint,0),[]);
 const selected=l.create("spot",{x:0,y:-40,z:500,range:140,angle:30,softness:0,intensity:800,targetMode:"selected",targetIds:"2"});
 assert.deepEqual(render.spatialExposure([{item:selected,layer:1,time:0}],2,point,0),[0,0,0]);
 assert.deepEqual(render.spatialExposure([{item:selected,layer:1,time:0}],3,point,0),[1,1,1]);
 assert.deepEqual(render.spatialExposure([row],2,point,1),[1,1,1]);
 for(const extra of [{enabled:false},{intensity:0}]){
  const item=l.create("spot",extra);
  assert.deepEqual(render.spatialExposure([{item,layer:1,time:0}],2,point,0),[1,1,1]);
 }
 const ambient={item:l.create("ambient",{intensity:100}),layer:1,time:0};
 const mixed=render.spatialExposure([row,ambient],2,render.surfacePoint(plane,.765625,.515625),0);
 assert.ok(mixed.every(v=>v>1&&v<1.3),mixed);
 const map=render.exposureMap([row],2,plane,0,32,32),off=(16*32+24)*4;
 assert.deepEqual([...map.slice(off,off+4)],[0,0,0,255]);
});
test("spotlight starburst appears only inside its camera-facing cone",()=>{
 const origin={x:0,y:0,distance:100};
 assert.equal(render.facesCamera(origin,{x:0,y:0,distance:99},30),true);
 assert.equal(render.facesCamera(origin,{x:0,y:0,distance:101},30),false);
 assert.equal(render.facesCamera(origin,{x:Math.sin(Math.PI/6),y:0,distance:100-Math.cos(Math.PI/6)},30),false);
 assert.equal(render.facesCamera({x:40,y:0,distance:100},{x:39,y:0,distance:99},90,true),true);
 assert.equal(render.facesCamera(origin,origin,30),false);
});
test("renderer connected to preview and browser export",()=>{
 const fs=require("node:fs"),path=require("node:path"),h=fs.readFileSync(path.join(__dirname,"../index.html"),"utf8");
 const lighting=fs.readFileSync(path.join(__dirname,"../engine/renderer/lighting.js"),"utf8");
 assert.ok(h.includes("TokieLightRender.affectsRow(v,c.id,c.layer)"));
 assert.ok(h.includes("const spatial=initialOrthographic&&!ymDocument,disableStudio=suppressNeutralLight(c),material=materialRenderSettings(c);"));
 assert.ok(h.includes("c.material?.receiveLight===false?[]:objectLightRows.filter"));
 assert.ok(h.includes("if(p.emitterVisible&&p.emitterStrength>0){"));
 assert.ok(h.includes('if(row.item.lightType!=="spot"||spotFacingCamera)drawEmitterStarburst'));
 assert.ok(h.includes('if(row.item.lightType==="spot"&&range>0&&density>0)'));
 assert.ok(h.includes("density=TokieLightRender.fogDensity(fog)"));
 assert.ok(lighting.includes('geometry.setAttribute("beamDensity"'));
 assert.ok(lighting.includes("float shafts="));assert.ok(lighting.includes("smoothstep(0.76,1.0,radial)"));
 assert.ok(h.includes("drawLights(active);"));assert.ok(!h.includes("lightPreviewPlane"));
 assert.ok(fs.readFileSync(path.join(__dirname,"../scripts/render_browser.py"),"utf8").includes('c.pop("light",None)'));
});

test("light keys interpolate independently with color and hold",()=>{
 let item=l.create("spot",{intensity:0,color:"#000000"});
 item=l.putKey(item,{field:"intensity",time:2,value:200,ease:"smooth"});
 item=l.putKey(item,{field:"intensity",time:4,value:0,ease:"linear"});
 item=l.putKey(item,{field:"color",time:2,value:"#ffffff",ease:"linear"});
 item=l.putKey(item,{field:"enabled",time:1,value:false,ease:"hold"});
 assert.equal(l.sample(item,1).props.intensity,100);
 assert.equal(l.sample(item,1).props.color,"#808080");
 assert.equal(l.sample(item,.5).props.enabled,true);
 assert.equal(l.sample(item,1).props.enabled,false);
 assert.equal(l.sample(item,3).props.intensity,100);
 assert.equal(l.sample(item,4).props.intensity,0);
 assert.equal(l.sample(item,5).props.color,"#ffffff");
 const next=l.removeKey(item,"color",2);assert.equal(l.sample(next,3).props.color,"#000000");
 assert.equal(l.switchType(item,"ambient").keys.length,4);
 assert.throws(()=>l.putKey(item,{field:"angle",time:2,value:180,ease:"linear"}));
 assert.throws(()=>l.putKey(item,{field:"angle",time:-1,value:30,ease:"linear"}));
 assert.throws(()=>l.keys("spot",[item.keys[0],item.keys[0]]));
 assert.equal(l.commandValue("spot","intensity","200"),200);
 assert.equal(l.commandValue("spot","color","#ABCDEF"),"#abcdef");
 assert.equal(l.commandValue("spot","enabled","false"),false);
 assert.throws(()=>l.commandValue("spot","intensity","Infinity"));
});
test("light key CLI syntax",()=>{
 const cli=require("../engine/tokie-commands.js");
 assert.equal(cli.parse("/light @s intensity 150").name,"light");
 assert.equal(cli.parse("/lightkey #3 color 2 #ff0088 smooth").args[3],"#ff0088");
 assert.equal(cli.parse("/lightclear #3 color 2").name,"lightclear");
 assert.equal(cli.findItems([{id:3,kind:"light"}],"light").length,1);
 assert.throws(()=>cli.parse("/lightkey #3 color"));
});

test("object lighting supports explicit IDs, depth falloff, cone and RGB accumulation",()=>{
 const point=l.create("point",{targetMode:"selected",targetIds:"3, 7,3",x:0,y:0,z:0,range:100,intensity:100,color:"#ff0000"});
 assert.equal(point.props.targetIds,"3,7");
 assert.equal(render.affects(point,3),true);assert.equal(render.affects(point,1),false);
 assert.throws(()=>l.create("point",{targetIds:"1,abc"}));
 const rows=[{item:point,time:0}],center={x:0,y:0,z:0};
 const near=render.objectLight(rows,3,center),far=render.objectLight(rows,3,{...center,z:50});
 assert.ok(near[0]>far[0]&&far[0]>0);assert.deepEqual(near.slice(1),[0,0]);
 assert.deepEqual(render.objectLight(rows,3,{...center,z:101}),[0,0,0]);
 assert.deepEqual(render.objectLight(rows,1,center),[0,0,0]);
 const spot=l.create("spot",{targetMode:"items",z:0,rotationX:90,range:100,angle:45});
 assert.ok(render.atPoint({item:spot,time:0},{x:0,y:0,z:30})[0]>0);
 assert.deepEqual(render.atPoint({item:spot,time:0},{x:0,y:30,z:0}),[0,0,0]);
 assert.ok(render.objectLight([...rows,...rows],3,center)[0]>near[0]);
 assert.equal(l.switchType(point,"ambient").props.targetIds,"3,7");
 assert.equal(l.keyFields("point").includes("targetIds"),false);
});
test("individual filters are applied before existing scope composition and reset on project switch",()=>{
 const h=require("node:fs").readFileSync(require("node:path").join(__dirname,"../index.html"),"utf8");
 for(const marker of ['drawLights(active);drawAudio(active);','applyObjectLight(el,c,groupLook)','feComponentTransfer','prepareObjectLights(lights.filter(v=>v.item.lightType!=="fog"),active)','resetObjectLights();','timelineMarkers.length=0;layerSettings.clear();'])assert.ok(h.includes(marker),marker);
});

test("copy and preset light targets follow new item IDs without accidental external binding",()=>{
 const item=l.create("point",{targetMode:"selected",targetIds:"3,7,12"},[{field:"intensity",time:1,value:150,ease:"linear"}]);
 const map=new Map([[3,101],[7,102]]);
 assert.equal(l.remapTargets(item,map,true).props.targetIds,"101,102,12");
 const preset=l.remapTargets(item,map,false);
 assert.equal(preset.props.targetIds,"101,102");
 assert.equal(item.props.targetIds,"3,7,12");assert.deepEqual(preset.keys,item.keys);
 assert.equal(l.remapTargets(item,new Map(),false).props.targetIds,"");
 const h=require("node:fs").readFileSync(require("node:path").join(__dirname,"../index.html"),"utf8");
 assert.equal(h.split("const {media,limit}=clipTrimMedia(c);").length,3);
 const trim=new Function(h.slice(h.indexOf("function clipTrimMedia("),h.indexOf("function add(kind"))+"return clipTrimMedia;")();
 assert.deepEqual(trim({kind:"light"}),{media:true,limit:1e7});
 assert.ok(h.includes("TokieLights.remapTargets(lightSettings(c),itemIds,true)"));
 assert.ok(h.includes("TokieLights.remapTargets(lightSettings(c),itemIds,false)"));
});

test("light layer scope matches effects, including scene and selected modes",()=>{
 const pt={x:0,y:0,z:0};
 for(const targetMode of ["scene","items","selected"]){
  const row={item:l.create("ambient",{targetMode,targetIds:"3",intensity:100}),time:0,layer:2};
  assert.ok(render.objectLight([row],3,pt,1)[0]>0);
  for(const layer of [2,3])assert.deepEqual(render.objectLight([row],3,pt,layer),[0,0,0]);
  if(targetMode==="selected")assert.deepEqual(render.objectLight([row],4,pt,1),[0,0,0]);
 }
 const row={item:l.create("point",{targetMode:"items",shadows:true,range:100,x:30,y:0,z:0}),time:0,layer:2};
 assert.ok(render.shadowFor([row],3,pt,1));assert.equal(render.shadowFor([row],3,pt,2),null);assert.equal(render.shadowFor([row],3,pt,3),null);
 assert.deepEqual(render.scopedRows([{layer:1},{layer:2},{layer:3}],2),[{layer:3}]);
});

test("unlit and out-of-scope materials retain the same baseline appearance",()=>{
 const materials=require("../engine/tokie-materials.js"),pt={x:0,y:0,z:0};
 const row=(props,layer=2)=>({item:l.create("ambient",{targetMode:"items",intensity:100,...props}),time:0,layer});
 const cases=[[],[row({},1)],[row({},0)],[row({targetMode:"selected",targetIds:"7"})],[row({enabled:false})],[row({intensity:0})],
  [{item:l.create("point",{targetMode:"items",x:500,y:0,z:0,range:100}),time:0,layer:2}]];
 for(const material of [null,materials.preset("matte"),materials.preset("emissive"),materials.preset("glass")]){
  const baseline=materials.appearance(material,[0,0,0]);
  for(const rows of cases){
   const light=render.objectLight(rows,3,pt,1);
   assert.deepEqual(light,[0,0,0]);assert.deepEqual(materials.appearance(material,light),baseline);
   assert.equal(render.shadowFor(rows,3,pt,1),null);
  }
 }
 assert.deepEqual(materials.appearance(null,[0,0,0]),{slope:[1,1,1],intercept:[0,0,0],opacity:1});
});

test("spatial exposure varies across a plane and respects lower layers",()=>{
 const rows=[{item:l.create("point",{x:-50,y:0,z:0,range:70,intensity:100}),layer:2,time:0}];
 const pose={x:0,y:0,z:0,width:200,height:100,scale:1};
 assert.ok(render.spatialExposure(rows,1,render.surfacePoint(pose,.25,.5),0)[0]>1.5);
 assert.deepEqual(render.spatialExposure(rows,1,render.surfacePoint(pose,.9,.5),0),[1,1,1]);
 assert.deepEqual(render.spatialExposure(rows,1,{x:-50,y:0,z:0},2),[1,1,1]);
 const data=render.exposureMap(rows,1,pose,0,32,32);assert.equal(data.length,4096);assert.equal(data[3],255);
 assert.equal(render.emitterProjection({x:0,y:0,distance:1500},{zoom:100,projection:"orthographic",fov:45},1920,1080).x,960);
 assert.equal(render.emitterProjection({x:0,y:0,distance:-1},{zoom:100,projection:"orthographic",fov:45},1920,1080),null);
});

test("mirror-ball projection follows rotation, depth, range and color mode",()=>{
 const item=l.create("mirrorBall",{x:0,y:0,z:500,range:600,autoRange:false,dotCount:1,dotSize:12,falloff:2,spinSpeed:90,intensity:1000});
 const p=item.props,depth=-500,rad=Math.sqrt(p.range*p.range-depth*depth)*Math.sqrt(.5);
 const phase=render.mirrorPhase(p,0),point={x:Math.cos(phase)*rad,y:Math.sin(phase)*rad,z:0};
 const row={item,time:0,layer:1};
 const hit=render.atPoint(row,point);
 assert.ok(hit.every(v=>v>.1),hit);
 assert.deepEqual(render.atPoint({...row,time:1},point),[0,0,0]);
 assert.deepEqual(render.atPoint(row,{...point,z:-101}),[0,0,0]);
 assert.ok(render.mirrorDepthGain(500,600,2)>.3);
 const rainbow={...row,item:l.create("mirrorBall",{...p,spinSpeed:0,colorMode:"rainbow",colorSpeed:1})};
 assert.notDeepEqual(render.atPoint(rainbow,point),render.atPoint({...rainbow,time:1},point));
 assert.deepEqual(render.objectLight([row],5,point,1),[0,0,0]);
});
test("mirror-ball mosaic has grout, multiple silver facets and a readable default",()=>{
 const grout=render.mirrorTileColor(0,0);
 const a=render.mirrorTileColor(.5/32,.5/16),b=render.mirrorTileColor(1.5/32,.5/16);
 assert.notDeepEqual(a,b);assert.notDeepEqual(a,grout);
 assert.deepEqual(render.mirrorTileColor(1+.5/32,.5/16),a);
 assert.equal(l.create("mirrorBall").props.emitterSize,96);
 assert.equal(l.create("mirrorBall",{emitterSize:24}).props.emitterSize,24);
});

test("lens flare controls are independent, bounded, and animatable",()=>{
 for(const type of ["point","spot","area"]){
  const p=l.create(type).props;
  assert.equal(p.flareStrength,35);assert.equal(p.flareLength,75);
  assert.equal(p.haloSize,65);assert.equal(p.haloStrength,70);
  const off=l.create(type,{flareStrength:0,haloSize:0,intensity:500});
  assert.equal(off.props.intensity,500);assert.equal(off.props.emitterStrength,100);
  assert.throws(()=>l.create(type,{flareStrength:101}));
  assert.throws(()=>l.create(type,{flareLength:301}));
  const keyed=l.create(type,{flareStrength:0},[{time:2,field:"flareStrength",value:100,ease:"linear"}]);
  assert.equal(l.sample(keyed,1).props.flareStrength,50);
 }
 for(const type of ["mirrorBall","ambient","directional"])assert.equal(l.schema(type).flareStrength,undefined);
});

test("scoped mirror ball replaces the neutral planar base only on its target",()=>{
 const row={item:l.create("mirrorBall",{x:0,y:0,z:0,range:100,autoRange:false,dotCount:1,dotSize:5,spinSpeed:0,intensity:1000,color:"#ff0000"}),time:0,layer:2};
 const off={x:0,y:0,z:0},phase=render.mirrorPhase(row.item.props,0),r=100*Math.sqrt(.5),on={x:r*Math.cos(phase),y:r*Math.sin(phase),z:0};
 assert.deepEqual(render.spatialExposure([row],1,off,0),[0,0,0]);
 assert.ok(render.spatialExposure([row],1,on,0)[0]>.5);
 assert.deepEqual(render.spatialExposure([row],1,off,2),[1,1,1]);
});

test("editor timeline scopes neutral illumination for 3D and planar rows",()=>{
 const fs=require("node:fs"),path=require("node:path"),h=fs.readFileSync(path.join(__dirname,"../index.html"),"utf8");
 assert.ok(h.includes("...modelSceneLighting(c,{lights,hasTimelineLights}),exposure,disableStudio:suppressNeutralLight(c)"));
 assert.ok(h.includes("lights:[...(lighting.lights||[]),...external]"));
 assert.ok(h.includes("hasTimelineLights:exposure.length>0,disableStudio:suppressNeutralLight(c)"));
 assert.equal((h.match(/disableStudio:suppressNeutralLight\(c\)/g)||[]).length,7);
 const procedural=h.slice(h.indexOf("function proceduralFlatCaptionRow("),h.indexOf("function deviceDescriptor("));
 assert.ok(procedural.includes("disableStudio:suppressNeutralLight(c)"));
 const screenLighting=h.slice(h.indexOf("function screenSolidLighting("),h.indexOf("function screenCaptionDescriptor("));
 const screenMedia=h.slice(h.indexOf("function screenMediaSolidRow("),h.indexOf("function screenModelRow("));
 assert.ok(screenLighting.includes("disableStudio:TokieLightRender.suppressesNeutralLight(lights,c.layer)"));
 assert.ok(screenMedia.includes("...screenSolidLighting(c,pose,lights,true)"));
 const scene=fs.readFileSync(path.join(__dirname,"../engine/renderer/scene.js"),"utf8");
 assert.ok(scene.includes("row.hasTimelineLights||row.disableStudio"));
});

test("all active lower-layer lights disable neutral base, not same or upper layers",()=>{
 const point={x:1000,y:1000,z:0},row={item:l.create("point",{range:100,intensity:100}),layer:2,time:0};
 for(const layer of [0,1,2,3]){const off=render.suppressesNeutralLight([row],layer);assert.equal(off,layer<2);assert.deepEqual(render.spatialExposure([row],1,point,layer,off),layer<2?[0,0,0]:[1,1,1]);}
 assert.equal(render.suppressesNeutralLight([],0),false);
 for(const props of [{enabled:false},{intensity:0}])assert.equal(render.suppressesNeutralLight([{...row,item:l.create("point",props)}],0),false);
 const selected={...row,item:l.create("point",{targetMode:"selected",targetIds:"9"})};assert.equal(render.suppressesNeutralLight([selected],0),true);assert.deepEqual(render.spatialExposure([selected],1,point,0,true),[0,0,0]);
});

test("effective light reach follows sampled brightness without changing stored base range",()=>{for(const type of ["point","spot","area","mirrorBall"]){const low=l.create(type,{intensity:25,range:100}),high=l.create(type,{intensity:400,range:100});assert.equal(render.effectiveRange(low.props),50);assert.equal(render.effectiveRange(high.props),200);assert.equal(high.props.range,100);assert.equal(render.effectiveRange({...high.props,autoRange:false}),100);}const row={item:l.create("point",{x:0,y:0,z:0,range:100,intensity:400}),layer:2,time:0};assert.ok(render.atPoint(row,{x:150,y:0,z:0})[0]>0);assert.equal(render.modelLights([row],1,{x:150,y:0,z:0},0)[0].range,200);assert.deepEqual(render.atPoint({...row,item:l.create("point",{x:0,y:0,z:0,range:100,intensity:100})},{x:150,y:0,z:0}),[0,0,0]);});
test("fog is not a light and does not suppress neutral illumination",()=>{const row={item:l.create("fog",{color:"#aabbcc",intensity:250}),layer:2,time:0};assert.equal(render.fogDensity([]),0);assert.ok(render.fogDensity([row])>0);assert.deepEqual(render.fogAppearance([row]).color,[170,187,204]);assert.equal(render.suppressesNeutralLight([row],0),false);assert.deepEqual(render.atPoint(row,{x:0,y:0,z:0}),[0,0,0]);assert.deepEqual(render.modelLights([row],1,{x:0,y:0,z:0},0),[]);});

test("fluorescent tube shares bounded sampled illumination and keyframes",()=>{
 const item=l.create("fluorescent",{x:0,y:0,z:0,tubeLength:200,range:80,autoRange:false,rotationZ:90,emitterSize:12});
 assert.equal(l.editorTypes(item).fluorescent,"線光源");
 assert.throws(()=>l.create("fluorescent",{tubeLength:0}));
 assert.equal(l.switchType(l.create("point"),"fluorescent").props.tubeLength,240);
 const row={id:1,layer:1,time:0,item},points=render.fluorescentSamples(row);
 assert.equal(points.length,5);
 assert.ok(Math.abs(points[0].item.props.x-100)<1e-8);
 assert.ok(Math.abs(points[4].item.props.x+100)<1e-8);
 assert.equal(points[0].item.props.range,80);
 assert.ok(render.atPoint(row,{x:90,y:5,z:0})[0]>.05);
 assert.equal(render.atPoint(row,{x:0,y:100,z:0})[0],0);
 assert.equal(render.planeExposure([row],2,0).length,5);
 assert.equal(render.planeExposure([row],2,1).length,0);
 const native=render.modelLights([row],2,{x:0,y:0,z:0},0);
 assert.ok(native.length>0&&native.every(e=>e.type==="point"));
 const off={...row,item:l.create("fluorescent",{enabled:false})};
 assert.deepEqual(render.fluorescentSamples(off),[]);
 const keyed=l.putKey(item,{field:"tubeLength",time:2,value:400,ease:"linear"});
 assert.equal(l.sample(keyed,1).props.tubeLength,300);
 const compress=require("../engine/tokie-compression.js");
 assert.equal(compress.light(item.props,2).tubeLength,100);
});

test("new fluorescent glass defaults and old saved project compatibility",()=>{
 const old=l.create("fluorescent");assert.equal(old.props.glassMaterial,false);
 const fresh=l.createNew("fluorescent",{intensity:0});assert.equal(fresh.props.glassMaterial,true);
 assert.equal(fresh.props.capVisible,true);assert.equal(fresh.props.capLengthRatio,34);
 assert.equal(l.sample(l.putKey(fresh,{field:"glassReflection",time:2,value:80,ease:"linear"}),1).props.glassReflection,60);
 for(const bad of [{glassReflection:101},{glassColor:"white"},{pinVisible:1},{capLengthRatio:0}])assert.throws(()=>l.create("fluorescent",bad));
});
test("new line lights illuminate without a visible fixture; existing visibility is preserved",()=>{
 const fresh=l.createNew("fluorescent");
 assert.equal(fresh.props.emitterVisible,false);
 assert.ok(fresh.props.intensity>0);
 assert.equal(l.switchType(l.create("point"),"fluorescent").props.emitterVisible,false);
 assert.equal(l.create("fluorescent",{emitterVisible:true}).props.emitterVisible,true);
 assert.equal(l.createNew("fluorescent",{emitterVisible:true}).props.emitterVisible,true);
});

test("fixture types are bounded local geometry and preserve bare legacy tubes",()=>{
 const names=["socket","trough","invertedV","reflector","waterproof","waterproofTunnel"];
 assert.deepEqual(l.fixtureParts(l.create("fluorescent").props),[]);
 assert.deepEqual(l.fixtureParts(l.createNew("fluorescent").props),[]);
 for(const fixtureType of names){
  const item=l.createNew("fluorescent",{fixtureType,fixtureMount:"chain",fixtureGuard:true,fixtureJunction:true});
  const parts=l.fixtureParts(item.props);assert.ok(parts.length>2&&parts.length<50,fixtureType);
  assert.ok(parts.every(p=>p.size.every(n=>Number.isFinite(n)&&n>0)&&p.position.every(Number.isFinite)));
  assert.ok(parts.some(p=>p.shape==="link"));assert.ok(parts.some(p=>p.shape==="ring"));
  assert.equal(parts.some(p=>p.shape==="cover"),fixtureType.startsWith("waterproof"));
  assert.deepEqual(parts,l.fixtureParts(item.props));
 }
 const wall=l.fixtureParts(l.createNew("fluorescent",{fixtureType:"trough",fixtureMount:"wall"}).props);
 const ceiling=l.fixtureParts(l.createNew("fluorescent",{fixtureType:"trough",fixtureMount:"ceiling"}).props);
 assert.notDeepEqual(wall,ceiling);
 assert.throws(()=>l.createNew("fluorescent",{fixtureType:"bogus"}));
 assert.throws(()=>l.createNew("fluorescent",{fixtureCoverOpacity:100}));
});

test("fluorescent startup and gentle flicker are deterministic render-only gain",()=>{
 const old=l.create("fluorescent");
 assert.equal(l.fluorescentOutput(old.props,0),1);
 const item=l.createNew("fluorescent",{intensity:400,startupDuration:2,flickerAmount:20,flickerRate:1});
 assert.equal(l.fluorescentOutput(item.props,0),0);
 assert.ok(Math.abs(l.fluorescentOutput(item.props,1)-.5)<1e-10);
 assert.ok(Math.abs(l.fluorescentOutput(item.props,2.5)-.8)<1e-10);
 assert.equal(l.fluorescentOutput(item.props,3),1);
 const a=l.fluorescentOutput(item.props,2.375);
 l.fluorescentOutput(item.props,12);
 assert.equal(l.fluorescentOutput(item.props,2.375),a);
 assert.equal(l.sample(item,1).props.intensity,400);
 const keyed=l.putKey(item,{field:"flickerAmount",time:2,value:0,ease:"linear"});
 assert.equal(l.sample(keyed,1).props.flickerAmount,10);
 for(const bad of [{startupDuration:-1},{flickerAmount:31},{flickerRate:0},{flickerRate:3}])assert.throws(()=>l.create("fluorescent",bad));
 const html=require("node:fs").readFileSync("index.html","utf8");
 const from=html.indexOf("function sampleLightRows(active)");
 const to=html.indexOf("function ",from+10);
 assert.ok(html.slice(from,to).includes("TokieLights.fluorescentOutput(item.props,time)"));
});

test("fluorescent bloom is bounded visual-only and off by default",()=>{
 const p=l.createNew("fluorescent",{emitterVisible:true,tubeLength:100,emitterSize:10,tubeBloomStrength:100,tubeBloomRadius:300}).props;
 assert.deepEqual(render.fluorescentBloom(l.create("fluorescent").props,1),[]);
 const rows=render.fluorescentBloom(p,1);
 assert.ok(rows.length>=2&&rows.length<=24);
 assert.equal(rows[0].offset,-50);assert.equal(rows.at(-1).offset,50);
 assert.ok(rows.every(v=>v.radius===30&&v.opacity>0&&v.opacity<=1));
 assert.deepEqual(render.fluorescentBloom(p,0),[]);
 assert.deepEqual(render.fluorescentBloom({...p,enabled:false},1),[]);
 assert.deepEqual(render.fluorescentBloom({...p,emitterVisible:false},1),[]);
 assert.equal(render.fluorescentBloom({...p,tubeLength:10000},1).length,24);
 assert.ok(render.fluorescentBloomAlpha(0)>render.fluorescentBloomAlpha(.5));
 assert.equal(render.fluorescentBloomAlpha(1),0);
 const row={item:l.createNew("fluorescent",p),time:0};
 assert.deepEqual(render.fluorescentSamples(row).map(v=>v.item.props.intensity),render.fluorescentSamples({...row,item:l.createNew("fluorescent",{...p,tubeBloomStrength:0})}).map(v=>v.item.props.intensity));
 for(const props of [{tubeBloomStrength:101},{tubeBloomRadius:74},{tubeBloomRadius:601}])assert.throws(()=>l.create("fluorescent",props));
});

test("fluorescent shadows use only the center sample and preserve direct light",()=>{
 const props={x:0,y:0,z:40,tubeLength:100,range:200,autoRange:false,intensity:100,color:"#ffffff"};
 const row={id:7,layer:2,time:0,item:l.create("fluorescent",{...props,shadows:true,shadowStrength:80,shadowSoftness:40,giStrength:50})};
 const off={...row,item:l.create("fluorescent",props)},point={x:0,y:0,z:0};
 const samples=render.fluorescentSamples(row);
 assert.equal(samples.length,5);assert.equal(samples.filter(v=>v.item.props.shadows).length,1);
 assert.equal(samples[2].item.props.x,0);assert.equal(samples[2].item.props.z,40);
 assert.equal(render.shadowSpec(row).type,"point");
 const planes=render.planeExposure([row],1,0),native=render.modelLights([row],1,point,0);
 assert.equal(planes.filter(v=>v.shadow).length,1);assert.equal(native.filter(v=>v.shadow).length,1);
 assert.equal(native.find(v=>v.shadow).shadow.id,7);assert.equal(native.find(v=>v.shadow).shadow.softness,40);
 assert.ok(native.every(v=>v.giId===7&&v.giStrength===.5));
 assert.deepEqual(render.atPoint(row,point),render.atPoint(off,point));
 assert.equal(render.shadowSpec(off),null);assert.equal(render.shadowFor([off],1,point,0),null);
 assert.ok(render.shadowFor([row],1,point,0));assert.equal(render.shadowFor([row],1,point,2),null);
 assert.equal(render.modelLights([row],1,point,2).length,0);
 assert.equal(render.fluorescentSamples({...row,item:l.create("fluorescent",{...props,enabled:false})}).length,0);
 assert.equal(l.defaults("fluorescent").giStrength,0);assert.equal(l.defaults("fluorescent").shadows,false);
 assert.throws(()=>l.create("fluorescent",{giStrength:101}));assert.throws(()=>l.create("fluorescent",{shadowSoftness:101}));
});

test("fluorescent placement presets are ordinary validated independent tubes",()=>{
 for(const [key,p] of Object.entries(l.fluorescentPresets)){
  const cmd=l.fluorescentPresetCommand(key,{start:0,length:5,layer:3,x:10,y:20,z:30});
  const rows=cmd[0].addLights;
  assert.equal(rows.length,p.count);
  assert.deepEqual(rows.map(v=>v.layer),Array.from({length:p.count},(_,i)=>i+3));
  assert.ok(rows.every(v=>v.light.props.glassMaterial&&v.light.props.fixtureType===p.fixtureType));
  assert.ok(Math.abs(rows.reduce((sum,v)=>sum+v.light.props.intensity,0)-100)<1e-9);
  assert.ok(Math.abs(rows.reduce((sum,v)=>sum+v.light.props.y,0)/p.count-20)<1e-9);
  assert.deepEqual(l.fluorescentPresetCommand(key,{start:0,length:5,layer:3,x:10,y:20,z:30}),cmd);
 }
 assert.throws(()=>l.fluorescentPresetCommand("unknown",{start:0,length:5,layer:1}));
 assert.throws(()=>l.fluorescentPresetCommand("corridor",{start:0,length:5,layer:510}));
 assert.throws(()=>l.fluorescentPresetCommand("classroom",{start:0,length:5,layer:1,spacing:0}));
});
