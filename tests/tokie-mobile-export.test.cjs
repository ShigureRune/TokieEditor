const test=require("node:test"),assert=require("node:assert/strict"),m=require("../engine/tokie-mobile-export.js");
test("mobile export capability does not require screen capture",()=>{assert.equal(m.supported({HTMLCanvasElement:{prototype:{captureStream(){}}},MediaRecorder:{isTypeSupported(){}}}),true);assert.equal(m.supported({}),false);});
test("mobile output keeps aspect and bounded even resolution",()=>{assert.deepEqual(m.size(1920,1080),[1280,720]);assert.deepEqual(m.size(1080,1920),[720,1280]);assert.deepEqual(m.size(640,360),[640,360]);assert.throws(()=>m.size(0,100));});

test("V6 surfaces retain pass order and opacity and exclude hidden buffers",()=>{
 const canvas=(z,opacity,hidden=false)=>({tagName:"CANVAS",width:640,height:360,hidden,style:{zIndex:String(z),opacity:String(opacity)}});
 const a=canvas(3,.5),b=canvas(1,1),hidden=canvas(2,1,true);
 assert.deepEqual(m.solidRows({children:[a,hidden,b]}),[{surface:a,order:3,opacity:50,scale:100},{surface:b,order:1,opacity:100,scale:100}]);
 const events=[],ctx={canvas:{width:320,height:180},setTransform(){},fillRect(){},save(){},restore(){},drawImage(...args){events.push([this.globalAlpha,...args]);}};
 m.paint(ctx,640,360,m.solidRows({children:[a]}));
 assert.deepEqual(events,[[.5,a,0,0,320,180]]);
});
test("mobile editor uses a dedicated V6 timeline and rejects failed meshes",()=>{
 const html=require("node:fs").readFileSync(require("node:path").join(__dirname,"../index.html"),"utf8");
 // Execute the actual fixed draw branch: ordinary PBR/GLB/V6 stay required.
 const branch=html.match(/if\(exportTimeline\)\{for\(const row of rows\)[^\n]*return exportTimeline\.draw\(rows[^\n]*\}/)?.[0];
 assert.ok(branch);
 const rows=[{id:1,kind:"model"},{id:2,kind:"caption3d"},{id:3,kind:"image",pbr:{}},{id:4,kind:"image",nativePlaneRefraction:true}];
 const required=new Set(),calls=[],timeline={draw(...args){calls.push(args);return new Set([1,2,3]);}};
 const pending=[{id:5,order:4,scope:7}],mixed=new Set();
 const api={paintSolidEffects(){},paintSharedUniformBloom(){}};
 const draw=new Function("exportTimeline","rows","exportRequired","projectWidth","projectHeight","TokieMobileExport","particleBloomEntries","mixedParticleIds",branch);
 const result=draw(timeline,rows,required,1920,1080,api,pending,mixed);
 assert.deepEqual([...required],[1,2,3]);
 assert.deepEqual([...result],[1,2,3]);
 assert.equal(calls.length,1);assert.equal(calls[0][0],rows);
 assert.equal(calls[0][3].motion,false);assert.equal(calls[0][3].temporal,"fixed");
 assert.equal(calls[0][3].postprocess,api.paintSolidEffects);assert.equal(calls[0][3].sharedBloom,api.paintSharedUniformBloom);
 assert.equal(calls[0][3].particleBloomEntries,pending);assert.equal(calls[0][3].mixedParticleIds,mixed);
 calls[0][3].mixedParticleIds.add(5);assert.deepEqual([...mixed],[5]);
 assert.match(html,/for\(let attempt=0;\(missing\(\)\.length\|\|solidTimeline\?\.hasPending\(\)\)&&attempt<=expected\.size\+64;attempt\+\+\)/);
 assert.match(html,/if\(solidTimeline\?\.hasPending\(\)\)throw Error\("WebGL描画面の準備が完了しませんでした。"\)/);
 assert.match(html,/if\(missing\(\)\.length\)throw Error\("GLB・V6・PBR・光源/);
 assert.match(html,/await solidTimeline\.settle\(\)/);
 assert.match(html,/TokieMobileExport\.solidRows\(solidHost\)/);
 assert.match(html,/solidTimeline\?\.clear\(\)/);
});

test("lighting multiplies source RGB without changing alpha",()=>{
 const source=new Uint8ClampedArray([100,80,60,128,20,30,40,0]);
 m.modulatePixels(source,new Uint8ClampedArray([255,0,128,255,255,255,255,255]));
 assert.deepEqual([...source],[200,0,60,128,20,30,40,0]);
 assert.deepEqual([...m.modulatePixels(new Uint8ClampedArray([100,100,100,255]),null,[.5,1,2])],[50,100,200,255]);
});
test("mobile light sampling is shared with preview and feeds the V6 renderer",()=>{
 const html=require("node:fs").readFileSync(require("node:path").join(__dirname,"../index.html"),"utf8");
 assert.match(html,/TokieMobileExport\.unsupportedReason\(c,p,solid,supportedSpatial\(c\),workspace3D\(c\)\)/);
 assert.match(html,/const lights=sampleLightRows\(active\),fog=/);
 assert.match(html,/objectLightRows=lights\.filter/);
 assert.match(html,/paintLightEmitters\(lightCanvas,sources,fog\)/);
 assert.match(html,/row\.light=\{local:\{pose,size,sample:/);
});

test("camera projection preserves orthographic position and perspective depth",()=>{
 const rig={zoom:100,projection:"orthographic",fov:90};
 assert.deepEqual(m.projectCameraPoint({x:20,y:-10,distance:50},rig,200,100),{x:120,y:40});
 const q=m.projectCameraPoint({x:20,y:10,distance:100},{...rig,projection:"perspective"},200,100);
 assert.ok(Math.abs(q.x-110)<1e-8&&Math.abs(q.y-55)<1e-8);
 const v=[{x:0,y:0,distance:0,u:0,v:0},{x:2,y:0,distance:2,u:1,v:0},{x:2,y:2,distance:2,u:1,v:1}];
 const clipped=m.clipDepth(v,1,true);assert.equal(clipped.length,4);assert.ok(clipped.every(p=>p.distance>=1));assert.ok(clipped.some(p=>p.u===.5));
 assert.deepEqual(m.triangleTransform({u:0,v:0},{u:2,v:0},{u:0,v:2},{x:1,y:2},{x:5,y:2},{x:1,y:8}),[2,0,0,3,1,2]);
});
test("mobile camera items share scoped sampling and keep non-V6 plane composition",()=>{
 const html=require("node:fs").readFileSync(require("node:path").join(__dirname,"../index.html"),"utf8");
 assert.match(html,/const camera=screenScopedCamera\(c\.layer,position/);
 assert.match(html,/rig=camera\?cameraRenderSettings\(camera\):projectDefaultCamera\(\),g=spatialGroupLook/);
 assert.match(html,/if\(view\)\{row\.camera=/);
 assert.match(html,/if\(order\)rows\.sort/);
});

test("flat caption options are accepted and remaining effects are named",()=>{
 const p={wrap:true,underline:true,strike:true,letterSpacing:4};
 assert.equal(m.unsupportedReason({kind:"text",material:{text3D:false},workspaceEffects:{captionStyle:{},subtitle:{}}},p,false,true,false),null);
 assert.equal(m.unsupportedReason({kind:"text",workspaceEffects:{burn:{}}},p,false,true,false),null);
});
test("caption layout wraps, preserves explicit newlines and applies spacing",()=>{
 const result=m.captionLayout("ABC\nD",{fontSize:20,lineHeight:100,letterSpacing:2,wrap:true,maxWidth:22},s=>s.length*10);
 assert.deepEqual(result.lines,[["A","B"],["C"],["D"]]);assert.deepEqual(result.widths,[22,10,10]);assert.equal(result.height,60);
 assert.deepEqual([...m.modulatePixels(new Uint8ClampedArray([100,50,0,128]),null,null,{slope:[.5,1,1],intercept:[0,0,.2]})],[50,50,51,128]);
});

test("V6 mesh shatter works through both direct effects and a shatter-only chain",()=>{
 const p={},clip=workspaceEffects=>({kind:"text",material:{text3D:true},workspaceEffects});
 assert.equal(m.unsupportedReason(clip({meshShatter:{count:64},blink:{}}),p,true,true,false),null);
 assert.equal(m.unsupportedReason(clip({visualChain:[{type:"meshShatter",value:{count:125}}]}),p,true,true,false),null);
 assert.equal(m.unsupportedReason(clip({visualChain:[{type:"meshShatter",value:{}},{type:"glow",value:{}}]}),p,true,true,false),null);
 assert.equal(m.unsupportedReason(clip({attached:{}}),p,true,true,false),null);
 assert.equal(m.unsupportedReason({kind:"text",workspaceEffects:{meshShatter:{}}},p,false,true,false),"エフェクト: meshShatter");
});
test("mobile export checks renderer errors rather than silently exporting intact shatter meshes",()=>{
 const html=require("node:fs").readFileSync(require("node:path").join(__dirname,"../index.html"),"utf8");
 assert.match(html,/onError:\(id,e\)=>\{solidErrors\.set\(id,e\)/);
 assert.match(html,/shatter:chainShatter\?meshShatterSettings\(chainShatter\.value\):c\.workspaceEffects\?\.meshShatter/);
 assert.equal((html.match(/assertSolidShatter\(solids\);/g)||[]).length,2);
});

test("Phase 4A: fixed WebGL PBR planes use the preview builder and required IDs",()=>{
 const html=require("node:fs").readFileSync(require("node:path").join(__dirname,"../index.html"),"utf8");
 assert.match(html,/drawModels\(active,order,solidTimeline,entries,required,assetPlanes,particleBloomEntries,mixedParticleIds\)/);
 assert.ok(html.includes("exportRequired?.add(row.id)"));
 assert.ok(html.includes("const missing=()=>[...expected].filter(id=>!result.rendered.has(id))"));
 assert.ok(html.includes("mobileSolid(c)||result?.rendered.has(c.id)"));
 assert.ok(html.includes('c.light?.lightType==="fog"||c.kind==="particle"'));
 assert.ok(html.includes("volumeExportCanvas.width=volumeExportCanvas.height=1"));
});
test("Phase 4A: fallback material response preserves preview gain and emission",()=>{
 const l=require("../engine/tokie-light-render.js"),rgb=[.1,.3,.5],appearance=(material,light)=>({slope:light.map(v=>1+v),intercept:[.2,0,0],opacity:.5});
 assert.deepEqual(l.materialResponse(null,rgb,false,false,appearance),{slope:[1.1,1.3,1.5],intercept:[.2,0,0],opacity:.5});
 assert.deepEqual(l.materialResponse(null,rgb,true,false,appearance),{slope:[.2,.6,1],intercept:[.2,0,0],opacity:.5});
 assert.deepEqual(l.materialResponse(null,rgb,true,true,appearance).slope,[1,1,1]);
});
test("Phase 4A: plain GLB passes may share depth; effect-bearing rows remain isolated",()=>{
 const html=require("node:fs").readFileSync(require("node:path").join(__dirname,"../index.html"),"utf8");
 assert.ok(html.includes("isolate:!!exportTimeline&&(!useThreePlanes(active)||Object.keys(c.workspaceEffects||{}).some(k=>![\"minecraftEntityPose\",\"minecraftEntityMotion\"].includes(k)))"));
 assert.ok(html.includes("postEffects,isolate:!!exportTimeline&&(!useThreePlanes(active)||Object.keys(c.workspaceEffects||{}).some(k=>![\"minecraftEntityPose\",\"minecraftEntityMotion\"].includes(k))),caption:spec"));
});

test("Phase 4B: fixed portraits share the same PBR builder and one prepared surface per frame",()=>{
 const html=require("node:fs").readFileSync(require("node:path").join(__dirname,"../index.html"),"utf8");
 assert.ok(html.includes("exportTimeline?exportAssetPlanes?.get(c.id)"));
 assert.ok(html.includes("planeRevision:++assetPlaneRevision"));
 assert.ok(html.includes("Object.assign(row,assetPlanes.get(c.id))"));
 assert.equal((html.match(/sampleAssetPlane\(c,active,at,comp\)/g)||[]).length,2);
});
test("Phase 4B: emitter WebGL pass excludes duplicate Canvas glow and keeps fixed quality",()=>{
 const html=require("node:fs").readFileSync(require("node:path").join(__dirname,"../index.html"),"utf8");
 assert.ok(html.includes('String(id).startsWith("emitter:"+row.id+":source:")'));
 assert.ok(html.includes("if(surface.order===1000){emitterSurfaces.push(surface);continue;}"));
 assert.ok(html.includes("rows.push(...emitterSurfaces)"));
 assert.ok(html.includes('motion:false,temporal:"fixed"'));
 assert.ok(html.includes("for(const id of expected)result.required.add(id)"));
});

test("Phase 4C: spatial light map follows source dimensions and anchor",()=>{
 const pose={x:12,y:24,z:30,scale:.5,rx:10,ry:20,rz:30};
 assert.deepEqual(m.localExposurePose({width:320,height:180,ax:0,ay:1},pose),{...pose,width:320,height:180,ax:0,ay:1});
});
test("Phase 4C: fixed frame retains required IDs and drains bounded loading queue",()=>{
 const html=require("node:fs").readFileSync(require("node:path").join(__dirname,"../index.html"),"utf8");
 assert.ok(html.includes("attempt<=expected.size"));
 assert.ok(html.includes("if(missing().length>=before&&!solidTimeline.hasPending())break"));
 assert.ok(html.includes("emitterKey(row,\"source\")"));
 assert.ok(html.includes("emitterKey(row,\"volume\")"));
 assert.ok(html.includes('motion:false,temporal:"fixed"'));
});


test("Fixed frame export accepts existing V6 transmission materials but retains geometry and asset guards",()=>{
 const html=require("node:fs").readFileSync(require("node:path").join(__dirname,"../index.html"),"utf8");
 const source=html.slice(html.indexOf("function mobileClips(start,end)"),html.indexOf("function requirePlanetTextures("));
 const c={id:1,kind:"text",text:"Glass",start:0,length:1,layer:0,props:{visible:true,letterSpacing:0},material:{text3D:true,transmission:94},workspaceEffects:{}};
 const preflight=(clips,version="v6")=>new Function("clips","props","readLayerSettings","hasProjectCamera","mobileSolid","mobileCaption3D","minecraftParticleAllowed","minecraftGlintAllowed","TokieMobileExport","supportedSpatial","workspace3D","TokieModelPreview","assets","solidMediaEnabled",source+"\nreturn mobileClips(0,1);")(clips,c=>c.props,()=>({hidden:false}),()=>false,c=>c.kind==="model"||c.material?.text3D===true,c=>c.kind==="text"&&c.material?.text3D===true,()=>true,()=>true,m,()=>true,()=>false,{caption3DVersion:()=>version},new Map(),()=>false);
 for(const transmission of [0,35,94,100])assert.deepEqual(preflight([{...c,material:{...c.material,transmission}}]).map(x=>x.id),[1]);
 assert.throws(()=>preflight([{...c,text:"A\nB"}]),/V6立体字幕未対応/);
 assert.throws(()=>preflight([{...c,props:{...c.props,wrap:true}}]),/V6立体字幕未対応/);
 assert.throws(()=>preflight([c],"v5"),/V6立体字幕未対応/);
 assert.throws(()=>preflight([{...c,kind:"model",asset:99}]),/再リンク/);
});


test("Fixed frame export permits preview-equivalent PSD approximation only after consent, never missing layers",()=>{
 const html=require("node:fs").readFileSync(require("node:path").join(__dirname,"../index.html"),"utf8");
 const source=html.slice(html.indexOf("function mobileClips(start,end)"),html.indexOf("function requirePlanetTextures("));
 const clip={id:1,kind:"psd",name:"portrait",asset:2,start:0,length:1,layer:0,props:{visible:true},portrait:{mode:"psd"}};
 const notices=[];
 const preflight=(warnings,accept=true,layers=[{}],items=[clip])=>new Function("clips","props","readLayerSettings","hasProjectCamera","mobileSolid","mobileCaption3D","minecraftParticleAllowed","minecraftGlintAllowed","TokieMobileExport","supportedSpatial","workspace3D","TokieModelPreview","assets","confirm","solidMediaEnabled",source+"\nreturn mobileClips(0,1);")(items,c=>c.props,()=>({hidden:false}),()=>false,()=>false,()=>false,()=>true,()=>true,m,()=>true,()=>false,{},new Map([[2,{url:"blob:psd",psd:{warnings,layers}}]]),message=>{notices.push(message);return accept;},()=>false);
 assert.deepEqual(preflight([]),[clip]);assert.equal(notices.length,0);
 const simplified=["マスク・効果・特殊合成等は簡易表示"];
 assert.deepEqual(preflight(simplified,true,[{}],[clip,{...clip,id:3}]).map(c=>c.id),[1,3]);
 assert.equal(notices.length,1);assert.match(notices[0],/既存プレビューと同じ簡易表示/);
 assert.equal(preflight(simplified,false),null);
 assert.throws(()=>preflight([...simplified,"画像データのないレイヤーは省略"]),/画像データ/);
 assert.throws(()=>preflight(["unknown"]),/未対応設定/);
 assert.throws(()=>preflight([],true,[]),/再リンク/);
 assert.equal(notices.length,2);
 assert.ok(html.includes("const list=mobileClips(start,end);if(!list)return;"));
});


test("Fixed GLB export bakes glint once before visual filters without touching preview SVG",()=>{
 const html=require("node:fs").readFileSync(require("node:path").join(__dirname,"../index.html"),"utf8");
 const source=html.slice(html.indexOf("function modelFrameEffects("),html.indexOf("function drawModels("));
 let cssCalls=0,frameCalls=0;
 const c={kind:"model",workspaceEffects:{minecraftGlint:{strength:100},color:{brightness:0}}};
 const glint={value:c.workspaceEffects.minecraftGlint,time:1.25};
 const build=new Function("TokieVisualFilters","projectWidth","position","frameGlint","minecraftGlintCSS",source+"\nreturn modelFrameEffects;")({css:effects=>effects.color?"brightness(0)":"none"},1920,1.25,(clip,time)=>{frameCalls++;assert.equal(time,1.25);return clip.workspaceEffects.minecraftGlint?glint:null;},()=>{cssCalls++;return "url(#glint)";});
 assert.deepEqual(build(c,false),{glint:"url(#glint) brightness(0)",postEffects:null});
 assert.deepEqual(build(c,true),{glint:"brightness(0)",postEffects:{glint}});
 assert.deepEqual(build({...c,workspaceEffects:{}},true),{glint:"",postEffects:null});
 assert.equal(cssCalls,1);assert.equal(frameCalls,2);
 assert.ok(html.includes("pose,rig,...effects,entityPose:minecraftFeatureEnabled(\"entityPose\")?c.workspaceEffects?.minecraftEntityPose:undefined,entityMotion:minecraftFeatureEnabled(\"entityMotion\")?c.workspaceEffects?.minecraftEntityMotion:undefined,start:c.start,isolate:"));
 assert.ok(!html.includes('if(c.kind==="model")surface.glintEffect=frameGlint'));
 for(const workspaceEffects of [{minecraftGlint:{}},{shake:{},blink:{}},{meshShatter:{},visualChain:[{type:"blur",value:2},{type:"meshShatter",value:{}}]}])assert.equal(m.unsupportedReason({kind:"model",workspaceEffects},{},true,true,true),null);
 assert.equal(m.unsupportedReason({kind:"model",workspaceEffects:{attached:{}}},{},true,true,true),"エフェクト: attached");
});


test("Fixed Sky export checks evaluated visible rows instead of rejecting unrelated clip settings",()=>{
 const html=require("node:fs").readFileSync(require("node:path").join(__dirname,"../index.html"),"utf8");
 const light=require("../engine/tokie-light-render.js"),L=require("../engine/tokie-lights.js");
 const source=html.slice(html.indexOf("function requirePlanetTextures("),html.indexOf("thumbnailCaptureFrame=at=>startFrameExport(at)"));
 let catalog=false,textures=false;
 const api=new Function("TokieLightRender","TokieStarMap","TokieCelestial3D",source+"\nreturn {requireStarCatalog,requirePlanetTextures};")(light,{status:()=>({ready:catalog})},{planetTextureStatus:()=>({ready:textures})});
 const stars=(mode="catalog",props={})=>({id:1,layer:1,item:L.createSky("stars",{intensity:100,starVisible:true,starOpacity:80,starMapMode:mode,...props})});
 const system=(id,layer,props={})=>({id,layer,item:L.createSky("system",{systemOpacity:100,skyPlanetTextures:true,...props})});
 for(const row of [stars("procedural"),stars("catalog",{enabled:false}),stars("catalog",{starVisible:false}),stars("catalog",{starOpacity:0})])api.requireStarCatalog([row]);
 api.requireStarCatalog([stars("procedural"),stars("procedural"),stars()]);
 assert.throws(()=>api.requireStarCatalog([stars()]),/恒星カタログ/);
 const keyed=L.createSky("stars",{intensity:100,starVisible:false,starOpacity:80,starMapMode:"catalog"});
 const switched=L.create(keyed.lightType,keyed.props,[{field:"starVisible",time:1,value:true,ease:"hold"}]);
 api.requireStarCatalog([{id:1,layer:1,item:L.sample(switched,.5)}]);
 assert.throws(()=>api.requireStarCatalog([{id:1,layer:1,item:L.sample(switched,1)}]),/恒星カタログ/);
 catalog=true;api.requireStarCatalog([stars()]);
 api.requirePlanetTextures([system(1,1,{enabled:false})]);
 api.requirePlanetTextures([system(1,1,{systemOpacity:0})]);
 api.requirePlanetTextures([system(1,1),system(2,2,{skyPlanetTextures:false})]);
 assert.throws(()=>api.requirePlanetTextures([system(1,1)]),/惑星観測画像/);
 const globe=system(1,1,{skyPlanetTextures:false});
 const animated=L.create(globe.item.lightType,globe.item.props,[{field:"skyPlanetTextures",time:1,value:true,ease:"hold"}]);
 api.requirePlanetTextures([{...globe,item:L.sample(animated,.5)}]);
 assert.throws(()=>api.requirePlanetTextures([{...globe,item:L.sample(animated,1)}]),/惑星観測画像/);
 textures=true;api.requirePlanetTextures([system(1,1)]);
 assert.ok(html.includes("requireStarCatalog(objectLightRows);requirePlanetTextures(objectLightRows);"));
 assert.ok(!html.includes("requireStarCatalog(start,end);"));
});


test("Fixed V6 burn scope is applied before visual filters, not twice",()=>{
 const html=require("node:fs").readFileSync(require("node:path").join(__dirname,"../index.html"),"utf8");
 const build=html.slice(html.indexOf("const chainShatter=chainMeshShatter(c),attached=frameAttachment"),html.indexOf("  rows.push({id:c.id,kind:\"caption3d\""));
 const mask=[[0,0],[.5,0],[.5,1],[0,1]],c={id:1,kind:"text",layer:1};
 const R=require("../engine/tokie-light-render.js"),M=require("../engine/tokie-materials.js"),C=require("../engine/tokie-camera.js");
 const p=M.normalize({text3D:true,emission:80,emissionColor:"#55aaff"});
 const rig={...C.defaultItem(),bloomStrength:200,bloomRadius:80,bloomThreshold:20};
 const buildEffects=new Function("c","position","active","particleRenderSettings","chainMeshShatter","frameAttachment","frameGlint","TokieRenderEffects","lowerBurnScopes","EnvironmentParticles","exportTimeline","TokieModelPreview","TokieLightRender","p","rig",build+"\nreturn postEffects;");
 const sample=(scope,version="v6",attached=null,glint=null,camera=rig)=>buildEffects(c,0,[],()=>{},()=>null,()=>attached,()=>glint,{lowerMask:()=>scope},()=>[],{}, {},{caption3DVersion:()=>version},R,p,camera);
 assert.deepEqual(sample(mask),{attached:null,glint:null,mask,bloom:null});
 assert.deepEqual(sample([]),{attached:null,glint:null,mask:[],bloom:null});
 assert.deepEqual(sample(null),{attached:null,glint:null,mask:null,bloom:R.captionBloomPlan(p,rig)});
 assert.equal(sample(null,"v2"),null);
 assert.equal(sample(null,"v6",null,null,C.defaultItem()),null);
 const attached={kind:"particle"},glint={value:{strength:50},time:0};
 assert.deepEqual(sample(null,"v6",attached),{attached,glint:null,mask:null,bloom:null});
 assert.deepEqual(sample(null,"v6",null,glint),{attached:null,glint,mask:null,bloom:null});
 const line=html.match(/surface\.mask=mobileCaption3D\(c\)\?null:[^;]+;/)?.[0];
 assert.ok(line);
 const apply=new Function("surface","c","mobileCaption3D","TokieRenderEffects","particleFrame","EnvironmentParticles",line+"\nreturn surface.mask;");
 let calls=0;const api={lowerMask:()=>{calls++;return mask}};
 assert.equal(apply({},c,()=>true,api,{scopes:[]},{}),null);
 assert.deepEqual(apply({},{...c,kind:"model"},()=>false,api,{scopes:[]},{}),mask);
 assert.equal(calls,1);
});

test("offline video confirms metadata and seeks before waiting for decoded pixels",async()=>{
 const html=require("node:fs").readFileSync(require("node:path").join(__dirname,"../index.html"),"utf8").replace(/\r\n/g,"\n");
 const start=html.indexOf(" async function confirmVideo("),end=html.indexOf(" async function init(doc,w,h)",start);
 assert.ok(start>=0&&end>start);
 assert.ok(html.includes('pvideo.preload="auto";\n   nativeInstall(state)'));
 assert.ok(html.includes('el.preload=offlinePreview?"auto":"metadata"'));
 async function run(initial,time){
  const events=[],el={duration:3,error:null,muted:false,paused:false,readyState:initial.readyState,seeking:initial.seeking||false,t:initial.time||0,
   pause(){this.paused=true;},get currentTime(){return this.t;},set currentTime(v){events.push(["seek",v]);this.t=v;this.seeking=true;this.readyState=1;}};
  const wait=async(node,event)=>{events.push(event);await Promise.resolve();if(event==="loadedmetadata")node.readyState=1;else if(event==="seeked")node.seeking=false;else if(event==="loadeddata")node.readyState=2;};
  const confirm=new Function("wait","bounded",html.slice(start,end)+"\nreturn confirmVideo;")(wait,(v,a,b)=>Math.max(a,Math.min(b,v)));
  await confirm(el,time);assert.equal(el.readyState,2);assert.equal(el.seeking,false);assert.equal(el.muted,true);assert.equal(el.paused,true);
  return events;
 }
 assert.deepEqual(await run({readyState:0},1),["loadedmetadata","seeked",["seek",1],"loadeddata"]);
 assert.deepEqual(await run({readyState:1},0),["loadeddata"]);
 assert.deepEqual(await run({readyState:1,time:1,seeking:true},1),["seeked","loadeddata"]);
 assert.deepEqual(await run({readyState:2,time:1},1),[]);
});


test("direct planar eligibility rejects group opacity and non-affine or effect rows",()=>{
 const text={text:"A",style:{fontSize:32},opacity:100,scale:100};
 const rig={projection:"orthographic",rotationX:0,rotationY:0},pose={rx:0,ry:0};
 assert.equal(m.directFeedEligible([text,{...text,camera:{rig,pose}}]),true);
 for(const row of [{...text,opacity:50},{...text,scale:0},{...text,style:{motion:{}}},{...text,surface:{}},{...text,texture:{}},{...text,effects:{}},{...text,camera:{rig:{...rig,projection:"perspective"},pose}},{...text,camera:{rig,pose:{...pose,rx:45}}}]){
  assert.equal(m.directFeedEligible([row]),false);
 }
});
test("direct screen paints into the final canvas without allocating a feed texture",()=>{
 const events=[],source={width:20,height:10};
 const ctx={canvas:{width:320,height:180,ownerDocument:{createElement(){throw Error("intermediate canvas allocated");}}},save(){},restore(){},setTransform(){},clearRect(){},beginPath(){},clip(){},rect(...a){events.push(["rect",...a]);},fillRect(...a){events.push(["fill",...a]);},translate(...a){events.push(["translate",...a]);},rotate(){},scale(...a){events.push(["scale",...a]);},drawImage(...a){events.push(["image",...a]);},measureText(s){return {width:s.length*12};},fillText(...a){events.push(["text",...a]);}};
 const base={opacity:100,scale:100,x:0,y:0,rotation:0};
 const rows=[{...base,source,sourceWidth:20,sourceHeight:10},{...base,text:"A",style:{fontSize:24,fontFamily:"sans-serif",color:"#fff",anchor:[50,50],strokeWidth:0}}];
 m.paint(ctx,320,180,[{...base,directScreen:{width:160,height:90,rows}}]);
 assert.ok(events.some(a=>a[0]==="scale"&&a[1]===.5&&a[2]===.5));
 assert.ok(events.some(a=>a[0]==="rect"&&a[3]===320&&a[4]===180));
 assert.deepEqual(events.filter(a=>a[0]==="image"),[["image",source,0,0,20,10]]);
 assert.equal(events.filter(a=>a[0]==="text").length,1);
 const count=events.length;
 m.paintDirectFeed(ctx,320,180,rows,{x:160,y:90,width:320,height:180,fullWidth:640,fullHeight:360});
 assert.ok(events.slice(count).some(a=>a[0]==="translate"&&a[1]===-160&&a[2]===-90));
 assert.ok(events.slice(count).some(a=>a[0]==="scale"&&a[1]===2&&a[2]===2));
});

test("screen warp tiles the destination exactly and rejects aliased buffers",()=>{
 const W=require("../engine/tokie-timeline-worlds.js");
 for(const width of [1,7,320,4096])for(const strength of [-80,0,80]){
  const source={width,height:180},calls=[],ctx={canvas:{width,height:180},save(){},restore(){},setTransform(){},clearRect(){},drawImage(...args){calls.push(args);}};
  m.paintScreenWarp(ctx,source,strength,W.screenWarpU);
  let x=0;
  for(const [s,sx,sy,sw,sh,dx,dy,dw,dh] of calls){assert.equal(s,source);assert.equal(dx,x);assert.ok(sw>0&&dw>0&&sx>=0&&sx+sw<=width);assert.deepEqual([sy,sh,dy,dh],[0,180,0,180]);x+=dw;}
  assert.equal(x,width);assert.ok(calls.length<=256);
  assert.throws(()=>m.paintScreenWarp(ctx,ctx.canvas,strength,W.screenWarpU));
 }
});

test("vertical screen warp preserves the full rectangle and axis-specific strips",()=>{
 const W=require("../engine/tokie-timeline-worlds.js");
 for(const height of [1,7,180,4096])for(const strength of [-80,0,80]){
  const width=320,source={width,height},calls=[],ctx={canvas:{width,height},save(){},restore(){},setTransform(){},clearRect(){},drawImage(...args){calls.push(args);}};
  m.paintScreenWarp(ctx,source,strength,W.screenWarpU,"y");
  let y=0;
  for(const [s,sx,sy,sw,sh,dx,dy,dw,dh] of calls){
   assert.equal(s,source);assert.equal(dy,y);assert.deepEqual([sx,sw,dx,dw],[0,width,0,width]);
   assert.ok(sh>0&&dh>0&&sy>=0&&sy+sh<=height);y+=dh;
  }
  assert.equal(y,height);assert.ok(calls.length<=256);
  assert.throws(()=>m.paintScreenWarp(ctx,source,strength,W.screenWarpU,"z"));
 }
});
test("screen ellipse mask uses alpha intersection without allocating a surface",()=>{
 const W=require("../engine/tokie-timeline-worlds.js");
 assert.equal(W.screenShape(),"rect");assert.equal(W.screenShape("ellipse"),"ellipse");
 for(const invalid of [null,"sphere",0,{}])assert.throws(()=>W.screenShape(invalid));
 const calls=[],ctx={canvas:{width:320,height:180},globalAlpha:.5,globalCompositeOperation:"source-over",
  save(){calls.push("save");},restore(){calls.push("restore");},setTransform(...v){calls.push(v);},beginPath(){calls.push("begin");},ellipse(...v){calls.push(v);},fill(){calls.push([this.globalCompositeOperation,this.globalAlpha]);}};
 m.maskScreenEllipse(ctx);
 assert.deepEqual(calls,["save",[1,0,0,1,0,0],"begin",[160,90,160,90,0,0,Math.PI*2],["destination-in",1],"restore"]);
});

test("globe front face winding rejects rear faces and degenerate triangles",()=>{
 const a={x:0,y:0},b={x:1,y:0},c={x:0,y:1};
 assert.equal(m.screenFrontFacing(a,b,c),true);
 assert.equal(m.screenFrontFacing(a,c,b),false);
 assert.equal(m.screenFrontFacing(a,a,b),false);
 const W=require("../engine/tokie-timeline-worlds.js"),p={x:0,y:0,z:0,rx:0,ry:0,rz:0,scale:1,width:200,height:200};
 const front=[W.screenGlobePoint(p,.5,.5),W.screenGlobePoint(p,.53,.5),W.screenGlobePoint(p,.5,.53)];
 const back=[W.screenGlobePoint(p,0,.5),W.screenGlobePoint(p,.03,.5),W.screenGlobePoint(p,0,.53)];
 assert.equal(m.screenFrontFacing(...front),true);assert.equal(m.screenFrontFacing(...back),false);
});

test("interior globe bilinear samples wrap seam and preserve premultiplied alpha",()=>{
 const src=new Uint8ClampedArray([255,0,0,255,0,0,255,0]),out=new Uint8ClampedArray(4);
 m.globeSamplePixel(src,2,1,0,.5,out,0);assert.deepEqual([...out],[255,0,0,128]);
 m.globeSamplePixel(src,2,1,1,.5,out,0);assert.deepEqual([...out],[255,0,0,128]);
 m.globeSamplePixel(src,2,1,.75,.5,out,0);assert.deepEqual([...out],[0,0,0,0]);
});
test("interior output uses destination pixel centres and crop offsets",()=>{
 const src=new Uint8ClampedArray([255,0,0,255,0,0,255,255]),all=new Uint8ClampedArray(16),part=new Uint8ClampedArray(4);
 const rig={fov:90,zoom:100,near:1,far:1000},uv=(_,x,y)=>y>0?null:{u:x<0?.25:.75,v:.5};
 m.paintGlobeInteriorPixels(src,2,1,all,2,2,2,2,rig,{},uv);
 assert.deepEqual([...all],[255,0,0,255,0,0,255,255,0,0,0,0,0,0,0,0]);
 m.paintGlobeInteriorPixels(src,2,1,part,1,1,2,2,rig,{},uv,{fullWidth:2,fullHeight:2,x:1,y:0});
 assert.deepEqual([...part],[0,0,255,255]);
});

test("radial pixels preserve identity and use clamped premultiplied sampling",()=>{
 const src=new Uint8ClampedArray([255,0,0,255,0,0,255,0]),out=new Uint8ClampedArray(8);
 m.screenRadialPixels(src,out,2,1,(u,v)=>({u,v}));assert.deepEqual([...out],[...src]);
 m.screenRadialPixels(src,out,2,1,()=>({u:0,v:.5}));assert.deepEqual([...out],[255,0,0,255,255,0,0,255]);
 m.screenRadialPixels(src,out,2,1,()=>({u:.5,v:.5}));assert.deepEqual([...out],[255,0,0,128,255,0,0,128]);
 assert.throws(()=>m.screenRadialPixels(src,src,2,1,(u,v)=>({u,v})));
});
