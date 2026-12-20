const test=require("node:test"),assert=require("node:assert/strict");
const W=require("../engine/tokie-timeline-worlds.js");
test("old project stays single section and explicit boundaries retain global IDs",()=>{
 assert.deepEqual(W.sections(undefined,12),[{world:1,start:0,end:12}]);
 assert.deepEqual(W.sections([0,4],12),[{world:1,start:0,end:4},{world:2,start:4,end:12}]);
 assert.equal(W.sectionFor([0,4],12,6).world,2);
});
test("validate strictly and append without moving existing tracks",()=>{
 assert.deepEqual(W.append([0,4],12,4),{starts:[0,4,12],layerCount:16});
 assert.deepEqual(W.command({starts:[0,4]},12),{starts:[0,4],layerCount:12});
 for(const x of [[],[1],[0,0],[0,12],[0,2.5],null])assert.throws(()=>W.normalize(x,12));
 assert.throws(()=>W.append([0],512,1));assert.throws(()=>W.command({starts:[0],layerCount:3},12));
 assert.throws(()=>W.command({starts:[0],unknown:1},12));
});
test("vertical target accounts for inserted headers and collapsed rows",()=>{
 const rows=[{layer:0,center:20},{layer:1,center:54},{layer:6,center:122}];
 assert.equal(W.closestLayer(rows,1,68),6);
 assert.equal(W.closestLayer(rows,6,-102),0);
 assert.equal(W.closestLayer(rows,1,0),1);
});

test("four worlds are the maximum across append, command and save validation",()=>{
 assert.equal(W.MAX_WORLDS,4);
 let state={starts:[0],layerCount:12};
 for(let i=0;i<3;i++)state=W.append(state.starts,state.layerCount,4);
 assert.deepEqual(state,{starts:[0,12,16,20],layerCount:24});
 assert.throws(()=>W.append(state.starts,state.layerCount,4),/最大4/);
 assert.deepEqual(W.command({starts:[0,3,6,9]},12),{starts:[0,3,6,9],layerCount:12});
 assert.throws(()=>W.normalize([0,2,4,6,8],12),/最大4/);
 assert.throws(()=>W.command({starts:[0,2,4,6,8]},12),/最大4/);
 assert.deepEqual(state,{starts:[0,12,16,20],layerCount:24});
});

test("item world metadata is derived for legacy files and validated for explicit files",()=>{
 const starts=[0,3,6,9];
 for(let layer=0;layer<12;layer++){
  const worldId=Math.floor(layer/3)+1;
  assert.equal(W.itemWorldId(starts,12,layer),worldId);
  assert.equal(W.validateItemWorld({layer},starts,12),worldId);
  assert.equal(W.validateItemWorld({layer,worldId},starts,12),worldId);
 }
 assert.equal(W.validateItemWorld({layer:11},undefined,12),1);
 for(const worldId of [0,5,1.5,"2",null,undefined,1,3,4])assert.throws(()=>W.validateItemWorld({layer:4,worldId},starts,12),/worldId/);
 for(const layer of [-1,12,1.5,"2"])assert.throws(()=>W.itemWorldId(starts,12,layer));
 assert.equal(W.itemWorldId([0,4],12,3),1);
 assert.equal(W.itemWorldId([0,3],12,3),2);
});

test("world split skips whole-interval collisions without changing time or identity",()=>{
 const item={id:1,start:0,length:5,layer:0},items=[item,{id:2,start:3,length:1,layer:3},{id:3,start:4,length:1,layer:4}];
 const p=W.planMove(items,item,[0,3],6,2,2);
 assert.equal(p.layer,5);assert.equal(p.time,2);assert.deepEqual(p.worldMoves,[{at:2,layer:5,worldId:2}]);assert.deepEqual(item,{id:1,start:0,length:5,layer:0});
 assert.deepEqual(W.segments({...item,worldMoves:p.worldMoves}),[{id:1,start:0,length:2,layer:0},{id:1,start:2,length:3,layer:5}]);
 const moved={...item,worldMoves:p.worldMoves},back=W.planMove([moved,...items.slice(1)],moved,[0,3],6,4,1);
 assert.deepEqual(back.worldMoves,[{at:2,layer:5,worldId:2},{at:4,layer:0,worldId:1}]);
 assert.throws(()=>W.planMove(items,item,[0,3],6,2,1));assert.throws(()=>W.planMove(items,item,[0,3],6,5,2));
 assert.equal(W.planMove(items,item,[0,3],6,2,2,n=>n===5).layerCount,7);
 assert.throws(()=>W.planMove(items,item,[0,3,6],8,2,2,n=>n===5),/空きレイヤー/);
 assert.throws(()=>W.validateMoves({...item,worldMoves:[{at:2,layer:5,worldId:1}]},[0,3],6));
 assert.throws(()=>W.validateProjectMoves([{...item,worldMoves:[{at:2,layer:3,worldId:2}]},items[1]],[0,3],6),/重な/);
});

test("transition light decays exponentially and directional sine particles stay in evenly spaced lanes",()=>{
 assert.equal(W.portalGlow(0),1);assert.equal(W.portalGlow(1),0);
 assert.ok(W.portalGlow(.25)>W.portalGlow(.5)&&W.portalGlow(.5)>W.portalGlow(.75));
 assert.ok(Math.abs(W.portalGlow(.5)-(Math.exp(-2.4)-Math.exp(-4.8))/(1-Math.exp(-4.8)))<1e-10);
 const a=W.portalParticle(0,0),b=W.portalParticle(.3,0),c=W.portalParticle(.6,0),d=W.portalParticle(1.149999,0);
 assert.equal(a.distance,1);assert.equal(a.alpha,0);assert.ok(a.distance>b.distance&&b.distance>c.distance&&c.distance>d.distance);
 assert.ok(b.wave>0&&c.wave<0);assert.ok(d.alpha<.001);
 const blue=[0,.3,.6,1.149999].map(t=>W.portalParticle(t,0,0,-1));
 assert.equal(blue[0].distance,0);assert.equal(blue[0].alpha,0);
 assert.ok(blue[0].distance<blue[1].distance&&blue[1].distance<blue[2].distance&&blue[2].distance<blue[3].distance);
 assert.ok(blue[3].alpha<.001);
 for(const direction of [-1,1])for(let t=0;t<5;t+=.025){
  const positions=[];
  for(let i=0;i<12;i++){
   const p=W.portalParticle(t,i,3,direction),v=p.lane+p.wave;
   assert.equal(p.lane,(i+.5)/12);
   assert.ok(p.distance>=0&&p.distance<=1&&Math.abs(p.wave)<=.38/12&&p.alpha>=0&&p.alpha<=1);
   assert.ok(v>i/12&&v<(i+1)/12);
   positions.push(v);
  }
  assert.ok(positions[0]<.08&&positions[11]>.92);
 }
 assert.equal(W.portalLightSpan(10,40),10);assert.equal(W.portalLightSpan(300,80),96);
 assert.deepEqual(W.portalColor(-1).glow,[94,220,255]);assert.deepEqual(W.portalColor(1).glow,[255,106,142]);
 const stops=[],arcs=[],fills=[],clips=[];const ctx={clearRect(){},save(){},restore(){},beginPath(){},rect(...a){clips.push(a)},clip(){},createLinearGradient(){return {addColorStop(...a){stops.push(a)}}},createRadialGradient(){return {addColorStop(){}}},fillRect(...a){fills.push(a)},arc(...a){arcs.push(a)},fill(){}};
 W.paintPortalLights(ctx,300,100,[{x:20,y:10,w:80,h:30,direction:1,seed:0}],.3);
 assert.equal(stops.length,17);assert.equal(arcs.length,12);assert.deepEqual(clips[0],[20,10,80,30]);assert.equal(stops[16][1],"rgba(255,106,142,0)");
 assert.ok(arcs.every(([x,y],i)=>x>=40&&x<=100&&y>10+30*i/12&&y<10+30*(i+1)/12));
 const redArcs=arcs.splice(0);
 W.paintPortalLights(ctx,300,100,[{x:20,y:10,w:80,h:30,direction:-1,seed:0}],.3);
 assert.equal(arcs.length,12);
 assert.ok(arcs.every(([x,y],i)=>x>=20&&x<=80&&y>10+30*i/12&&y<10+30*(i+1)/12));
 assert.notEqual(arcs[0][0],redArcs[0][0]);
});

test("standard layout contains exactly four seven-track worlds and rejects W0",()=>{
 const d=W.defaultLayout();
 assert.deepEqual(d,{starts:[0,7,14,21],layerCount:28});
 assert.deepEqual(W.sections(d.starts,d.layerCount).map(s=>[s.world,s.end-s.start]),[[1,7],[2,7],[3,7],[4,7]]);
 assert.throws(()=>W.normalize([10,17,24,31],38));
 assert.throws(()=>W.validateItemWorld({layer:3,worldId:0},d.starts,d.layerCount));
 assert.equal(W.validateItemWorld({layer:3,worldId:1},d.starts,d.layerCount),1);
 assert.equal(W.planMove([{id:1,layer:0,start:0,length:3}],{id:1,layer:0,start:0,length:3},d.starts,d.layerCount,1,2).layer,7);
});
test("reserve two trailing rows per section, preserving every existing world and portal segment",()=>{
 const d=W.defaultLayout(),items=[{id:1,layer:6,start:0,length:1},{id:2,layer:12,start:0,length:2,worldMoves:[{at:1,layer:20,worldId:3}]}];
 const p=W.reserveTracks(d.starts,d.layerCount,items);
 assert.deepEqual(p.starts,[0,9,17,26]);assert.equal(p.layerCount,33);
 for(let n=0;n<d.layerCount;n++)assert.equal(W.itemWorldId(d.starts,d.layerCount,n),W.itemWorldId(p.starts,p.layerCount,p.remap(n)));
 const moved=items.map(c=>({...c,layer:p.remap(c.layer),...(c.worldMoves?{worldMoves:c.worldMoves.map(m=>({...m,layer:p.remap(m.layer)}))}:{})}));
 W.validateProjectMoves(moved,p.starts,p.layerCount);
 assert.equal(W.reserveTracks(p.starts,p.layerCount,moved).layerCount,p.layerCount);
 assert.equal(W.reserveTracks([0,7,14,21],512,[{id:3,layer:511,start:0,length:1}]).layerCount,512);
});
test("W assignment moves an unsplit item to a free track or inserts in the target section",()=>{
 const d=W.defaultLayout(),item={id:1,layer:0,start:2,length:3};
 const other={id:2,layer:7,start:0,length:6};
 assert.deepEqual(W.planWorldAssignment([item,other],item,d.starts,d.layerCount,2),{layer:8,insert:null});
 assert.deepEqual(W.planWorldAssignment([item],item,d.starts,d.layerCount,1),{layer:0,insert:null});
 const filled=Array.from({length:7},(_,i)=>({id:i+3,layer:14+i,start:0,length:6}));
 const p=W.planWorldAssignment([item,...filled,other],item,d.starts,d.layerCount,3);
 assert.equal(p.layer,21);assert.equal(p.insert.layerCount,29);assert.deepEqual(p.insert.starts,[0,7,14,22]);
 assert.equal(p.insert.remap(21),22);assert.equal(item.layer,0);
 assert.throws(()=>W.planWorldAssignment([item],item,d.starts,d.layerCount,0));
 assert.throws(()=>W.planWorldAssignment([item],item,d.starts,d.layerCount,1.5));
 assert.throws(()=>W.planWorldAssignment([item],{...item,worldMoves:[{at:1,layer:7,worldId:2}]},d.starts,d.layerCount,3));
 assert.throws(()=>W.planWorldAssignment([item],item,d.starts,d.layerCount,2,n=>n===0));
});

test("frame world index follows exact transition times and filters inactive or hidden sources",()=>{
 const {starts,layerCount}=W.defaultLayout(),items=[
  {id:1,kind:"screen",layer:0,start:0,length:3},
  {id:2,kind:"camera",layer:7,start:0,length:3},
  {id:3,kind:"text",layer:8,start:0,length:3,worldMoves:[{at:1,layer:15,worldId:3}]},
  {id:4,kind:"camera",layer:14,start:0,length:1},
  {id:5,kind:"text",layer:9,start:0,length:3}];
 const at=t=>W.frameIndex(items,starts,layerCount,t,(_,l)=>l!==9);
 assert.deepEqual(at(.999).active.get(2).map(c=>c.id),[2,3]);
 assert.deepEqual(at(1).active.get(2).map(c=>c.id),[2]);
 assert.deepEqual(at(1).active.get(3).map(c=>c.id),[3]);
 assert.equal(at(1).layerById.get(3),15);
 assert.equal(at(1).worldById.get(3),3);
 assert.deepEqual(at(.5).active.get(2).map(c=>c.id),[2,3]);
 assert.equal(items[2].layer,8);
 assert.equal(at(3).activeById.size,0);
});
test("screen feed references are demand-driven, ancestry-sensitive and cycle bounded",()=>{
 const {starts,layerCount}=W.defaultLayout(),items=[
  {id:1,kind:"screen",layer:0,start:0,length:5},
  {id:2,kind:"camera",layer:7,start:0,length:5},
  {id:3,kind:"screen",layer:8,start:0,length:5},
  {id:4,kind:"camera",layer:14,start:0,length:5},
  {id:5,kind:"screen",layer:15,start:0,length:5},
  {id:6,kind:"camera",layer:1,start:0,length:5},
  {id:7,kind:"screen",layer:2,start:0,length:5},
  {id:8,kind:"camera",layer:21,start:0,length:5}];
 const index=W.frameIndex(items,starts,layerCount,1);
 const a=W.screenFeed(index,items[0],2),b=W.screenFeed(index,items[2],4,a.path);
 assert.deepEqual(a.path,[1,2]);assert.deepEqual(a.items.map(c=>c.id),[2,3]);
 assert.equal(W.screenFeed(index,items[6],2).key,a.key);
 assert.deepEqual(b.path,[1,2,3]);
 assert.equal(W.screenFeed(index,items[4],6,b.path).reason,"循環参照");
 assert.equal(W.screenFeed(index,items[2],2,a.path).reason,"同一次元参照は未対応");
 assert.equal(W.screenFeed(index,items[0],99).reason,"カメラ未接続・範囲外");
 assert.notEqual(W.screenFeed(index,items[0],4).key,b.key);
 assert.deepEqual(W.screenFeed(index,items[4],8,b.path).path,[1,2,3,4]);
});


test("screen raster density follows output and projection rather than 960px",()=>{
 const rect=(w,h)=>[{x:0,y:0,w:1},{x:w,y:0,w:1},{x:w,y:h,w:1},{x:0,y:h,w:1}];
 for(const [w,h] of [[480,270],[1920,1080],[3840,2160]]){
  assert.deepEqual(W.screenRasterPlan(1920,1080,rect(w,h)),{width:w,height:h,requiredWidth:w,requiredHeight:h,limited:false});
 }
 const large=W.screenRasterPlan(1920,1080,rect(7680,4320));
 assert.equal(large.requiredWidth,7680);assert.equal(large.width,4096);assert.equal(large.limited,true);
 const perspective=[{x:0,y:0,w:1},{x:200,y:0,w:2},{x:200,y:100,w:2},{x:0,y:100,w:1}];
 const p=W.screenRasterPlan(200,100,perspective);assert.ok(p.width>=200&&p.height>=100);
 const translated=perspective.map(q=>({...q,x:q.x+1000*q.w,y:q.y-2000*q.w}));assert.deepEqual(W.screenRasterPlan(200,100,translated),p);
 const bounded=W.screenRasterPlan(1920,1080,rect(3840,2160),1,4096,1000000);assert.ok(bounded.width*bounded.height<=1000000&&bounded.limited);
 const tiny=W.screenRasterPlan(10000,1,rect(10000,1),1,4096,3);assert.ok(tiny.width*tiny.height<=3&&tiny.limited);
 assert.throws(()=>W.screenRasterPlan(0,1080,rect(10,10)));assert.throws(()=>W.screenRasterPlan(1920,1080,[]));
});


test("screen crop preserves full density and clips only an axis-aligned visible UV rectangle",()=>{
 const q=[{x:-1920,y:-1080,w:1},{x:5760,y:-1080,w:1},{x:5760,y:3240,w:1},{x:-1920,y:3240,w:1}];
 const r=W.screenRasterPlan(1920,1080,q),crop=W.screenRasterCrop(r,q,{x:0,y:0,w:1920,h:1080});
 assert.equal(r.limited,true);assert.equal(crop.limited,false);assert.deepEqual(crop.crop,{x:1918,y:1078,width:1924,height:1084,fullWidth:7680,fullHeight:4320});
 assert.equal(W.screenRasterCrop(r,q,{x:-1920,y:-1080,w:7680,h:4320}),r);
 assert.equal(W.screenRasterCrop(r,q,{x:8000,y:0,w:100,h:100}),r);
 const tilted=q.map((p,i)=>({...p,w:i===0?2:1}));assert.equal(W.screenRasterCrop(r,tilted,{x:0,y:0,w:1920,h:1080}),r);
 assert.equal(W.screenRasterCrop(r,q,{x:0,y:0,w:1920,h:1080},512),r);
});


test("screen culling skips only opted-in separated axis-aligned planes",()=>{
 const rect=(x,y,w,h)=>[{x,y,w:1},{x:x+w,y,w:1},{x:x+w,y:y+h,w:1},{x,y:y+h,w:1}];
 const viewport={x:0,y:0,w:320,h:180};
 for(const q of [rect(5000,0,6400,3600),rect(-7000,0,6400,3600),rect(0,200,6400,3600),rect(0,-4000,6400,3600)]){
  const r=W.screenRasterPlan(320,180,q);
  assert.equal(r.limited,true);
  const c=W.screenRasterCrop(r,q,viewport,4096,16777216,true);
  assert.deepEqual(c,{...r,width:1,height:1,limited:false,outside:true});
  assert.equal(W.screenRasterCrop(r,q,viewport),r);
 }
 const q=rect(321,0,6400,3600),r=W.screenRasterPlan(320,180,q);
 assert.equal(W.screenRasterCrop(r,q,viewport,4096,16777216,true),r,"keep antialias margin");
 const tilted=rect(5000,0,6400,3600).map((p,i)=>({...p,w:i===0?2:1}));
 assert.equal(W.screenRasterCrop(r,tilted,viewport,4096,16777216,true),r,"do not cull varying depth");
 const turned=rect(5000,0,6400,3600);turned[1].y+=20;turned[2].y+=20;
 assert.equal(W.screenRasterCrop(r,turned,viewport,4096,16777216,true),r,"do not cull tilted planes");
 const croppedViewport={x:6000,y:100,w:320,h:180};
 const nested=rect(0,0,320,180),nr=W.screenRasterPlan(320,180,nested);
 assert.equal(W.screenRasterCrop(nr,nested,croppedViewport,4096,16777216,true).outside,true);
});

test("screen warp is monotonic, bounded and increases source density",()=>{
 for(const strength of [-80,-35,0,35,80]){
  assert.equal(W.screenWarpU(0,strength),0);assert.equal(W.screenWarpU(1,strength),1);
  let prev=0;
  for(let i=1;i<=100;i++){const u=i/100,v=W.screenWarpU(u,strength);assert.ok(v>prev&&v<=1);assert.ok(Math.abs(v-prev)<=.0180000001);prev=v;}
 }
 assert.equal(W.screenWarpU(.25,0),.25);
 assert.ok(W.screenWarpU(.25,80)<.25);assert.ok(W.screenWarpU(.25,-80)>.25);
 for(const invalid of [null,"10",81,-81,.5,NaN])assert.throws(()=>W.screenWarpStrength(invalid));
 const rect=[{x:0,y:0,w:1},{x:320,y:0,w:1},{x:320,y:180,w:1},{x:0,y:180,w:1}];
 assert.deepEqual(W.screenRasterPlan(320,180,rect,1,4096,16777216,1.8),{width:576,height:324,requiredWidth:576,requiredHeight:324,limited:false});
});

test("cylindrical screen has real depth, symmetric arc length and rotates in 3D",()=>{
 const p={x:0,y:0,z:0,rx:0,ry:0,rz:0,scale:1,width:320,height:180};
 const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-8);
 for(const angle of [-120,-60,0,60,120]){
  assert.deepEqual(W.screenCurvePoint(p,.5,.5,angle),{x:0,y:0,z:0});
  const l=W.screenCurvePoint(p,0,0,angle),r=W.screenCurvePoint(p,1,1,angle);
  near(l.x,-r.x);near(l.z,r.z);near(l.y,-90);near(r.y,90);
  if(angle){assert.ok(Math.sign(l.z)===Math.sign(angle));assert.ok(Math.abs(l.x)<160);}
  else {near(l.x,-160);near(l.z,0);}
  const turned=W.screenCurvePoint({...p,ry:90,x:12,z:5},0,0,angle);
  near(turned.x,12+l.z);near(turned.z,5-l.x);
  let length=0;
  for(let i=0;i<100;i++){const a=W.screenCurvePoint(p,i/100,.5,angle),b=W.screenCurvePoint(p,(i+1)/100,.5,angle);length+=Math.hypot(a.x-b.x,a.z-b.z);}
  assert.ok(Math.abs(length-320)<.01);
 }
 for(const invalid of [121,-121,.5,null,"90"])assert.throws(()=>W.screenCurveAngle(invalid));
});
test("curve density samples the interior rather than the narrowed outer chord",()=>{
 const p={x:0,y:0,z:0,rx:0,ry:0,rz:0,scale:1,width:640,height:180};
 const point=(u,v)=>({...W.screenCurvePoint(p,u,v,120),w:1});
 const raster=W.screenCurveRasterPlan(640,180,point);
 assert.ok(raster.requiredWidth>=639&&raster.requiredWidth<=644);
 const doubled=W.screenCurveRasterPlan(640,180,(u,v)=>{const q=point(u,v);return {x:q.x*2,y:q.y*2,w:1};});
 assert.ok(doubled.requiredWidth>=1278&&doubled.requiredWidth<=1288);
 assert.equal(W.screenCurveRasterPlan(640,180,point,1,1.8).requiredWidth,1152);
});

test("screen keys evaluate source-time strengths with deterministic interpolation and preserve base",()=>{
 const base={width:320,height:180,cameraId:3,warpX:20,shape:"ellipse"};
 const keys=W.screenKeys([{time:1,warpX:-80,warpY:80,curveAngle:120,ease:"smooth"},{time:3,warpX:80,warpY:-80,curveAngle:-120,ease:"hold"},{time:4,warpX:0,warpY:0,curveAngle:0}]);
 const s={...base,keys},original=JSON.stringify(s);
 assert.deepEqual(W.screenSample(s,0),base);
 assert.deepEqual(W.screenSample(s,.5),{...base,warpX:-30,warpY:40,curveAngle:60});
 assert.deepEqual(W.screenSample(s,2),{width:320,height:180,cameraId:3,shape:"ellipse"});
 assert.deepEqual(W.screenSample(s,1.5),{...base,warpX:-55,warpY:55,curveAngle:83});
 assert.deepEqual(W.screenSample(s,3.5),{...base,warpX:80,warpY:-80,curveAngle:-120});
 assert.deepEqual(W.screenSample(s,4),{width:320,height:180,cameraId:3,shape:"ellipse"});
 assert.deepEqual(W.screenSample(s,100),W.screenSample(s,4));
 assert.deepEqual(W.screenSample(s,.5),W.screenSample(s,.5));
 assert.equal(JSON.stringify(s),original);
 assert.deepEqual(W.screenSample(base,1),base);
});
test("screen key schema rejects duplicates, bad values and invalid easing atomically",()=>{
 const k={time:0,warpX:0,warpY:0,curveAngle:0};
 assert.deepEqual(W.screenKeys([k]),[{...k,ease:"linear"}]);
 assert.deepEqual(W.screenKeys([]),[]);
 for(const invalid of [null,{},[{}],[k,k],[{...k,time:2},k],[{...k,time:-1}],[{...k,time:Infinity}],[{...k,time:86401}],[{...k,warpX:81}],[{...k,warpY:"0"}],[{...k,curveAngle:121}],[{...k,ease:"bad"}],[{...k,ease:null}],[{...k,extra:true}],Array.from({length:257},(_,i)=>({...k,time:i}))])assert.throws(()=>W.screenKeys(invalid));
});

test("spherical patch has a common signed radius, tangent centre and two-axis curvature",()=>{
 const p={x:0,y:0,z:0,rx:0,ry:0,rz:0,scale:1,width:320,height:180},diag=Math.hypot(p.width,p.height);
 const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-7);
 assert.equal(W.screenCurveMode(),"cylinder");assert.equal(W.screenCurveMode("sphere"),"sphere");
 for(const mode of [null,"ball","",42])assert.throws(()=>W.screenCurveMode(mode));
 for(const angle of [-120,-60,60,120]){
  const R=diag/(angle*Math.PI/180);
  for(let j=0;j<=8;j++)for(let i=0;i<=8;i++){
   const q=W.screenSpherePoint(p,i/8,j/8,angle);
   close(Math.hypot(q.x,q.y,q.z-R),Math.abs(R));
   const opposite=W.screenSpherePoint(p,1-i/8,1-j/8,angle);
   close(q.x,-opposite.x);close(q.y,-opposite.y);close(q.z,opposite.z);
  }
  const center=W.screenSpherePoint(p,.5,.5,angle),top=W.screenSpherePoint(p,.5,0,angle);
  close(center.z,0);assert.ok(Math.sign(top.z)===Math.sign(angle));
  const corner=W.screenSpherePoint(p,0,0,angle),rot=W.screenSpherePoint({...p,ry:90,x:7,z:9},0,0,angle);
  close(rot.x,7+corner.z);close(rot.z,9-corner.x);
 }
 assert.deepEqual(W.screenSpherePoint(p,0,1,0),{x:-160,y:90,z:0});
 const s={curveMode:"sphere",keys:W.screenKeys([{time:0,warpX:0,warpY:0,curveAngle:0},{time:1,warpX:0,warpY:0,curveAngle:120}])};
 assert.deepEqual(W.screenSample(s,.5),{curveMode:"sphere",curveAngle:60});
 assert.deepEqual(W.screenSample(s,0),{curveMode:"sphere"});
});
test("sphere triangle density accounts for interior depth and both UV axes",()=>{
 const rect=(u,v)=>({x:320*u,y:180*v,w:1});
 assert.deepEqual(W.screenSphereRasterPlan(320,180,rect),W.screenRasterPlan(320,180,[rect(0,0),rect(1,0),rect(1,1),rect(0,1)]));
 const p={x:0,y:0,z:0,rx:0,ry:0,rz:0,scale:1,width:320,height:180};
 const point=(u,v)=>({...W.screenSpherePoint(p,u,v,120),w:1});
 const raster=W.screenSphereRasterPlan(320,180,point);
 assert.ok(raster.requiredWidth>=319&&raster.requiredWidth<=320);
 const perspective=(u,v)=>{const q=W.screenSpherePoint(p,u,v,120);return {x:q.x*200,y:q.y*200,w:200-q.z};};
 const magnified=W.screenSphereRasterPlan(320,180,perspective);
 assert.ok(magnified.requiredWidth>raster.requiredWidth);
 const warped=W.screenSphereRasterPlan(320,180,point,1,1.8);
 assert.ok(warped.requiredWidth>=574&&warped.requiredWidth<=576);
 assert.throws(()=>W.screenSphereRasterPlan(320,180,()=>({x:NaN,y:0,w:1})));
});

test("full globe has exact UV seam and poles, common radius and rotation",()=>{
 const p={x:0,y:0,z:0,rx:0,ry:0,rz:0,scale:1,width:320,height:180};
 const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-8);
 assert.equal(W.screenCurveMode("globe"),"globe");assert.equal(W.screenGlobeRadius(p),90);
 assert.equal(W.screenGlobeRadius({...p,scale:2}),180);
 for(let j=0;j<=16;j++){
  assert.deepEqual(W.screenGlobePoint(p,0,j/16),W.screenGlobePoint(p,1,j/16));
  for(let i=0;i<=32;i++){
   const q=W.screenGlobePoint(p,i/32,j/16);close(Math.hypot(q.x,q.y,q.z),90);
   if(j===0||j===16)assert.deepEqual(q,W.screenGlobePoint(p,.5,j/16));
  }
 }
 const front=W.screenGlobePoint(p,.5,.5),back=W.screenGlobePoint(p,0,.5),rot=W.screenGlobePoint({...p,ry:90,x:5,z:7},.5,.5);
 close(front.z,90);close(back.z,-90);close(rot.x,95);close(rot.z,7);
 const sample=W.screenSample({curveMode:"globe",keys:W.screenKeys([{time:0,warpX:0,warpY:0,curveAngle:0},{time:1,warpX:80,warpY:0,curveAngle:120}])},.5);
 assert.deepEqual(sample,{curveMode:"globe",warpX:40,curveAngle:60});
});
test("globe projection bounds and clip rejection are explicit",()=>{
 const p={x:0,y:0,z:0,rx:0,ry:0,rz:0,scale:1,width:320,height:180};
 const point=(u,v)=>({...W.screenGlobePoint(p,u,v),w:1});
 const a=W.screenSphereRasterPlan(320,180,point);
 assert.ok(a.requiredWidth>=560&&a.requiredWidth<=570);
 assert.ok(a.requiredHeight>=315);
 assert.equal(W.screenGlobeClip(2000,90,1,10000),"visible");
 assert.equal(W.screenGlobeClip(-100,90,1,10000),"outside");
 assert.equal(W.screenGlobeClip(10100,90,1,10000),"outside");
 for(const center of [0,50,90,10000])assert.throws(()=>W.screenGlobeClip(center,90,1,10000));
 assert.throws(()=>W.screenGlobeClip(NaN,90,1,10000));
});

test("globe interior rays hit signed local longitude, latitude and clip correctly",()=>{
 const p={x:0,y:0,z:0,rx:0,ry:0,rz:0,scale:1,width:200,height:200};
 const rig={projection:"perspective",fov:90,zoom:100},view=q=>({x:q.x,y:q.y,distance:-q.z});
 const b=W.screenGlobeInteriorBasis(p,rig,view),close=(a,b)=>assert.ok(Math.abs(a-b)<1e-8);
 assert.equal(W.screenCurveMode("globeInside"),"globeInside");
 close(b.margin,100);
 const front=W.screenGlobeInteriorUV(b,0,0,1,1000);close(front.u,0);close(front.v,.5);
 const right=W.screenGlobeInteriorUV(b,1,0,1,1000);close(right.u,.875);close(right.v,.5);
 const down=W.screenGlobeInteriorUV(b,0,1,1,1000);close(down.v,.75);
 const turned=W.screenGlobeInteriorBasis({...p,ry:180},rig,view);close(W.screenGlobeInteriorUV(turned,0,0,1,1000).u,.5);
 const offset=W.screenGlobeInteriorBasis(p,rig,q=>({x:q.x-30,y:q.y,distance:-q.z}));
 close(offset.margin,70);close(W.screenGlobeInteriorUV(offset,0,0,1,1000).u,.5+Math.atan2(.3,-Math.sqrt(.91))/(2*Math.PI));
 assert.equal(W.screenGlobeInteriorUV(b,0,0,101,1000),null);
 assert.equal(W.screenGlobeInteriorUV(b,0,0,1,99),null);
 assert.throws(()=>W.screenGlobeInteriorBasis(p,{...rig,projection:"orthographic"},view));
 assert.throws(()=>W.screenGlobeInteriorBasis(p,rig,q=>({x:q.x-100,y:q.y,distance:-q.z})));
 const normal=W.screenGlobeInteriorRasterPlan(320,180,320,180,rig,b),near=W.screenGlobeInteriorRasterPlan(320,180,320,180,rig,offset);
 assert.ok(normal.requiredWidth>320);assert.ok(near.requiredWidth>normal.requiredWidth);
 assert.ok(W.screenGlobeInteriorRasterPlan(320,180,3840,2160,rig,b).limited);
});

test("radial screen maps fix the boundary and centre, stay monotonic in radius, and preserve old keys",()=>{
 const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-9);
 for(const fish of [-80,0,80])for(const twist of [-80,0,80]){
  const map=W.screenRadialMap(fish,twist);
  assert.deepEqual(map(.5,.5),{u:.5,v:.5});
  assert.deepEqual(map(0,0),{u:0,v:0});assert.deepEqual(map(1,.5),{u:1,v:.5});
  let last=0;
  for(let i=1;i<=100;i++){
   const r=i/100,q=map(.5+.5*r,.5),R=2*Math.hypot(q.u-.5,q.v-.5);
   assert.ok(R>last&&R<=1+1e-9);last=R;
   near(R,r*(1+fish/200*(1-r)**2));
   assert.ok(q.u>=0&&q.u<=1&&q.v>=0&&q.v<=1);
  }
 }
 assert.throws(()=>W.screenRadialMap(81,0));assert.throws(()=>W.screenRadialMap(0,-81));
 const k={time:0,warpX:0,warpY:0,curveAngle:0};
 const keys=W.screenKeys([{...k,fish:80,twist:-80},{...k,time:1}]);
 assert.deepEqual(W.screenSample({keys},.5),{fish:40,twist:-40});
 assert.deepEqual(W.screenSample({keys},1),{});
 assert.deepEqual(W.screenKeys([k]),[{...k,ease:"linear"}]);
 assert.throws(()=>W.screenKeys([{...k,fish:null}]));assert.throws(()=>W.screenKeys([{...k,twist:81}]));
 assert.equal(W.screenWarpDensity({warpX:80},320,180),1.8);
 const density=W.screenWarpDensity({fish:80,twist:80},320,180);
 assert.ok(density>1.8);
 const plan=W.screenRasterPlan(320,180,[{x:0,y:0,w:1},{x:320,y:0,w:1},{x:320,y:180,w:1},{x:0,y:180,w:1}],1,4096,16777216,density);
 assert.ok(plan.requiredWidth>576);
});
