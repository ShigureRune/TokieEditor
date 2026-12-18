const test=require("node:test"),assert=require("node:assert/strict"),P=require("../engine/tokie-physics.js"),fs=require("node:fs"),path=require("node:path");
test("free fall, impact, repeated bounce and rest",()=>{assert.equal(P.vertical(.5,0,100,50,.5),12.5);assert.equal(P.vertical(1,0,100,50,.5),50);assert.equal(P.vertical(1.5,0,100,50,.5),37.5);assert.equal(P.vertical(3,0,100,50,.5),50);assert.equal(P.vertical(10,0,100,0,1),0);assert.equal(P.vertical(3,20,0,20,.5),0);});
test("bake is repeatable and does not alter source",()=>{const o={duration:2,count:61,origin:[10,20,30],vx:10,vz:20,spin:90,gravity:100,floor:50,bounce:.5};const a=P.bake(o);assert.deepEqual(a,P.bake(o));assert.equal(a.x.values.at(-1),30);assert.equal(a.z.values.at(-1),70);assert.equal(a.rotation.values.at(-1),180);assert.ok(a.y.values.every(v=>v<=70));assert.deepEqual(o.origin,[10,20,30]);assert.throws(()=>P.bake({...o,count:65}));});
test("legacy fracture unchanged by disabled floor, bounce stays above floor",()=>{const {meshShatterPose}=require("../engine/tokie-model-preview.js"),p={count:64,duration:2,spread:470,gravity:300,spin:240,hold:15,seed:1};assert.deepEqual(meshShatterPose(p,1,[.2,.1,.3],0),meshShatterPose({...p,floorBounce:-1,floorDistance:20},1,[.2,.1,.3],0));for(let i=0;i<20;i++)assert.ok(meshShatterPose({...p,floorBounce:.6,floorDistance:20},1.9,[.2,-.9,.3],i).translation[1]>=-20);});
test("editor and version integration",()=>{const h=fs.readFileSync(path.join(__dirname,"../index.html"),"utf8");for(const s of ["engine/tokie-physics.js","physicsBakeGroup","TokiePhysics.bake(","refreshPhysicsBake(c)"])assert.ok(h.includes(s),s);});

const body=(id,x,v,mass=1,z=0)=>({id,origin:[x,0,z],velocity:[v,0,0],radius:10,mass});
const scene=(bodies,extra={})=>P.bakeCollisions({duration:1,count:61,gravity:0,floor:100,bounce:1,friction:0,bodies,...extra});
test("equal-mass collision exchanges velocity deterministically",()=>{const a=body(1,-30,40),b=body(2,30,-40),r=scene([a,b]);assert.deepEqual(r,scene([b,a]));assert.ok(r[0].animation.x.values.at(-1)<-10);assert.ok(r[1].animation.x.values.at(-1)>10);assert.ok(r[0].animation.x.values.every((x,i)=>r[1].animation.x.values[i]-x>=19.999));assert.equal(a.origin[0],-30);});
test("fixed body reflects a moving body; unequal mass and z separation",()=>{let r=scene([body(1,-30,60),body(2,0,0,0)]);assert.equal(r.length,1);assert.ok(r[0].animation.x.values.at(-1)<-30);r=scene([body(1,-30,40,1),body(2,30,-40,5)]);assert.ok(r[0].animation.x.values.at(-1)<-20);r=scene([body(1,-30,40,1,40),body(2,30,-40)]);assert.ok(Math.abs(r[0].animation.x.values.at(-1)-10)<1e-6);});
test("floor and friction keep a falling sphere above the floor",()=>{const r=scene([body(1,0,50),body(2,500,0,0)],{duration:2,gravity:100,floor:40,bounce:0,friction:1});assert.ok(r[0].animation.y.values.every(y=>y<=30+1e-9));assert.ok(Math.abs(r[0].animation.y.values.at(-1)-30)<1e-9);assert.ok(r[0].animation.x.values.at(-1)<100);});
test("reject overlap, unsafe workload, duplicate IDs and all fixed",()=>{assert.throws(()=>scene([body(1,0,0),body(2,5,0)]));assert.throws(()=>scene([body(1,-30,100000),body(2,30,0)]));assert.throws(()=>scene([body(1,-30,0),body(1,30,0)]));assert.throws(()=>scene([body(1,-30,0,0),body(2,30,0,0)]));});
test("collision UI uses one atomic editing command",()=>{const h=fs.readFileSync(path.join(__dirname,"../index.html"),"utf8");for(const s of ["collisionCandidates(c)","TokiePhysics.bakeCollisions(","refreshCollision(c)","applyCodeText(JSON.stringify(commands),false)"])assert.ok(h.includes(s),s);});

const box=(id,x,v,mass=1,ext=[10,10,10],y=0,z=0)=>({id,shape:"box",halfExtents:ext,mass,origin:[x,y,z],velocity:[v,0,0]});
const cap=(id,x,v,mass=1,y=0,z=0)=>({...body(id,x,v,mass,z),shape:"capsule",halfHeight:20,origin:[x,y,z]});
test("all six proxy shape pairings collide and retain input ordering determinism",()=>{
 const shapes=[body,box,cap];
 for(let i=0;i<shapes.length;i++)for(let j=i;j<shapes.length;j++){
  const a=shapes[i](1,-30,60),b=shapes[j](2,0,0,0),r=scene([a,b]);
  assert.ok(r[0].animation.x.values.at(-1)<-30,i+" "+j);assert.deepEqual(r,scene([b,a]));
 }
});
test("box uses independent extents; capsule contacts along its Y segment",()=>{
 const pass=scene([body(1,-30,60,1,30),box(2,0,0,0,[15,15,5])]);assert.ok(Math.abs(pass[0].animation.x.values.at(-1)-30)<1e-6);
 const sphere={...body(1,-30,60),origin:[-30,18,0]};assert.ok(scene([sphere,cap(2,0,0,0)])[0].animation.x.values.at(-1)<-30);
});
test("rounded box corner rejects a false positive but detects actual overlap",()=>{
 const fixed=box(2,0,0,0),outside={...body(1,18,0,1,18),origin:[18,0,18]};assert.equal(scene([outside,fixed]).length,1);
 assert.throws(()=>scene([{...outside,origin:[16,0,16]},fixed]));
});
test("shape floor uses box height and capsule total half-height",()=>{
 for(const [a,expected] of [[box(1,0,0,1,[8,20,9]),20],[cap(1,0,0),10]]){
  const r=scene([a,body(2,500,0,0)],{duration:2,gravity:100,floor:40,bounce:0});assert.ok(r[0].animation.y.values.every(y=>y<=expected+1e-9));assert.ok(Math.abs(r[0].animation.y.values.at(-1)-expected)<1e-9);
 }
});
test("invalid proxy dimensions are rejected and old sphere API remains unchanged",()=>{
 assert.throws(()=>scene([box(1,-30,0,1,[0,10,10]),body(2,30,0)]));assert.throws(()=>scene([{...cap(1,-30,0),halfHeight:-1},body(2,30,0)]));assert.throws(()=>scene([{...body(1,-30,0),shape:"mesh"},body(2,30,0)]));
 const a=body(1,-30,40),b=body(2,30,-40);assert.deepEqual(scene([a,b]),scene([{...a,shape:"sphere"},{...b,shape:"sphere"}]));
});
test("shape controls and parameters are connected",()=>{const h=fs.readFileSync(path.join(__dirname,"../index.html"),"utf8");for(const s of ["data-collision-shape","halfExtents:[v.hx,v.hy,v.hz]","halfHeight:v.halfHeight","syncShape"])assert.ok(h.includes(s),s);});

const orient=(b,e)=>({...b,rotations:[e,e]});
test("oriented box differs from an axis-aligned box",()=>{
 const a=body(1,0,0),long=box(2,0,0,0,[30,2,2],25);
 assert.equal(scene([a,long]).length,1);assert.throws(()=>scene([a,orient(long,[0,0,90])]));
});
test("oriented box-box, capsule-box, and capsule-capsule",()=>{
 const shapes=[orient(box(1,-50,70),[0,20,35]),orient(cap(1,-50,70),[0,0,90])];
 for(const a of shapes)for(const b of [orient(box(2,0,0,0),[20,0,25]),orient(cap(2,0,0,0),[20,0,35])]){
  const r=scene([a,b]);assert.deepEqual(r,scene([b,a]));assert.ok(r[0].animation.x.values.at(-1)<20);
 }
});
test("oriented capsule tip and box corner preserve separation",()=>{
 const a=orient(cap(1,0,0),[0,0,90]);assert.throws(()=>scene([a,body(2,35,0,0)]));assert.equal(scene([a,body(2,0,0,0,25)]).length,1);
 const b=orient(box(2,0,0,0),[0,0,45]);assert.equal(scene([body(1,22,0,1,22),b]).length,1);
});
test("rotated floor extent and animated orientation",()=>{
 const a=orient(box(1,0,0,1,[30,5,5]),[0,0,90]),fixed=body(2,500,0,0);
 let r=scene([a,fixed],{duration:2,gravity:100,floor:60,bounce:0});assert.ok(Math.abs(r[0].animation.y.values.at(-1)-30)<1e-8);
 r=scene([{...a,rotations:[[0,0,0],[0,0,90]]},fixed],{duration:2,gravity:100,floor:60,bounce:0});const ys=r[0].animation.y.values;
 assert.ok(ys.every((y,i)=>y+30*Math.sin(i*Math.PI/120)+5*Math.cos(i*Math.PI/120)<=60+1e-7));assert.ok(Math.abs(ys.at(-1)-30)<1);
});
test("auto box dimensions and invalid orientation",()=>{assert.deepEqual(P.fitBox([256,128,0],.5),[64,32,1]);assert.throws(()=>P.fitBox([0,0,0]));assert.throws(()=>scene([{...body(1,-30,0),rotations:[[0,0,0]]},body(2,30,0)]));});
test("fit and existing rotation are wired into inspector",()=>{const h=fs.readFileSync(path.join(__dirname,"../index.html"),"utf8");for(const s of ["collisionAngles(x,at)","collisionFitBox(x)","TokieModelPreview.loadCaption3D(spec,geometry,material)","形状から箱寸法を取得"])assert.ok(h.includes(s),s);});

const tri=(a,b,c)=>[...a,...b,...c];
const wall=(id,x=0,y=0,z=0)=>({id,shape:"mesh",mass:0,origin:[x,y,z],velocity:[0,0,0],triangles:[tri([0,-100,-100],[0,100,-100],[0,100,100]),tri([0,-100,-100],[0,100,100],[0,-100,100])]});
test("sphere, box and capsule bounce from actual mesh triangles",()=>{
 for(const a of [body(1,-30,60),box(1,-30,60),cap(1,-30,60),orient(box(1,-30,60),[0,0,20]),orient(cap(1,-40,70),[0,0,45])]){
  const b=wall(2),r=scene([a,b]);assert.equal(r.length,1);assert.ok(r[0].animation.x.values.at(-1)<-20);assert.deepEqual(r,scene([b,a]));
 }
});
test("triangle mesh hole allows passage, not a solid bounding box",()=>{
 const m=wall(2);m.triangles=[];
 for(const [lo,hi] of [[-100,-20],[20,100]])m.triangles.push(tri([0,lo,-100],[0,hi,-100],[0,hi,100]),tri([0,lo,-100],[0,hi,100],[0,lo,100]));
 let r=scene([body(1,-30,60),m]);assert.ok(Math.abs(r[0].animation.x.values.at(-1)-30)<1e-6);
 const a={...body(1,-30,60),origin:[-30,35,0]};r=scene([a,m]);assert.ok(r[0].animation.x.values.at(-1)<-30);
});
test("mesh translation and fixed rotation match the local coordinates",()=>{
 const m=wall(2,10);let r=scene([body(1,-30,60),m]);assert.ok(r[0].animation.x.values.at(-1)<-10);
 const rotated={...wall(2),meshRotation:[0,90,0]},a={...body(1,0,0),origin:[0,0,-30],velocity:[0,0,60]};r=scene([a,rotated]);assert.ok(r[0].animation.z.values.at(-1)<-20);
});
test("mesh edges and vertices are not infinite planes",()=>{
 const m=wall(2);m.triangles=[tri([0,0,0],[0,20,0],[0,0,20])];const a={...body(1,-30,60),origin:[-30,30,30]};assert.ok(Math.abs(scene([a,m])[0].animation.x.values.at(-1)-30)<1e-6);
 const b={...a,origin:[-30,3,3]};assert.ok(scene([b,m])[0].animation.x.values.at(-1)<-20);
});
test("mesh rejects animated orientation, bad triangles, overlap and over-limit",()=>{
 const m=wall(2);assert.throws(()=>scene([body(1,-30,60),{...m,rotations:[[0,0,0],[0,0,10]]}]));assert.throws(()=>scene([body(1,-30,60),{...m,triangles:[[0,0,0]]}]));assert.throws(()=>scene([body(1,-5,60),m]));assert.throws(()=>scene([body(1,-30,60),{...m,triangles:Array(12001).fill(m.triangles[0])}]));
});
test("mesh extraction and async inspector path are connected",()=>{const h=fs.readFileSync(path.join(__dirname,"../index.html"),"utf8"),m=fs.readFileSync(path.join(__dirname,"../engine/tokie-model-preview.js"),"utf8");for(const s of ["実メッシュ（固定）","await collisionMeshData","collisionMeshKey(x)","collisionBakeBusy"])assert.ok(h.includes(s),s);assert.ok(m.includes("collisionTriangles"));assert.ok(m.includes("traverseVisible(extract)"));});

const movingMesh=(id,x,v,mass=1)=>({...wall(id,x),mass,velocity:[v,0,0]});
const cubeMesh=(id,x,v,mass=1,y=0,z=0)=>{
 const vertices=[[-5,-5,-5],[5,-5,-5],[5,5,-5],[-5,5,-5],[-5,-5,5],[5,-5,5],[5,5,5],[-5,5,5]],faces=[[0,1,2,3],[4,7,6,5],[0,4,5,1],[3,2,6,7],[0,3,7,4],[1,5,6,2]];
 return {id,shape:"mesh",mass,origin:[x,y,z],velocity:[v,0,0],triangles:faces.flatMap(([a,b,c,d])=>[tri(vertices[a],vertices[b],vertices[c]),tri(vertices[a],vertices[c],vertices[d])])};
};
test("moving mesh transfers momentum to a sphere",()=>{
 const a=movingMesh(1,-30,60),b=body(2,0,0),r=scene([a,b]);assert.equal(r.length,2);assert.ok(r[0].animation.x.values.at(-1)<-9);assert.ok(r[1].animation.x.values.at(-1)>20);assert.deepEqual(r,scene([b,a]));
});
test("swept actual mesh surfaces collide with a fixed mesh and separate after rebound",()=>{
 const a=cubeMesh(1,-30,60),b=wall(2),r=scene([a,b]);assert.ok(r[0].animation.x.values.at(-1)<-20);assert.ok(r[0].animation.x.values.every(x=>x<=-5+1e-8));assert.deepEqual(r,scene([b,a]));
});
test("two moving cube meshes exchange velocity",()=>{
 const a=cubeMesh(1,-25,40),b=cubeMesh(2,25,-40),r=scene([a,b]);
 assert.ok(r[0].animation.x.values.at(-1)<-5);assert.ok(r[1].animation.x.values.at(-1)>5);assert.ok(r[0].animation.x.values.every((v,i)=>r[1].animation.x.values[i]-v>=9.999));assert.deepEqual(r,scene([b,a]));
});
test("real mesh opening allows another mesh to pass",()=>{
 const m=wall(2);m.triangles=[];for(const [lo,hi] of [[-100,-20],[20,100]])m.triangles.push(tri([0,lo,-100],[0,hi,-100],[0,hi,100]),tri([0,lo,-100],[0,hi,100],[0,lo,100]));
 const a=cubeMesh(1,-30,60);assert.ok(Math.abs(scene([a,m])[0].animation.x.values.at(-1)-30)<1e-6);
 assert.ok(scene([cubeMesh(1,-30,60,1,35),m])[0].animation.x.values.at(-1)<-20);
});
test("dynamic mesh floor uses actual lowest vertex",()=>{
 const a=cubeMesh(1,0,0),r=scene([a,wall(2,500)],{duration:2,gravity:100,floor:40,bounce:0});
 assert.ok(r[0].animation.y.values.every(v=>v<=35+1e-8));assert.ok(Math.abs(r[0].animation.y.values.at(-1)-35)<1e-8);
});
test("coplanar but disjoint mesh triangles do not collide",()=>{
 const a={...cubeMesh(1,-30,60),triangles:[tri([0,0,0],[0,10,0],[0,0,10])]},b={...wall(2),triangles:[tri([0,30,30],[0,40,30],[0,30,40])]};
 assert.ok(Math.abs(scene([a,b])[0].animation.x.values.at(-1)-30)<1e-6);
});
test("initial touching or crossing mesh surfaces are rejected",()=>{assert.throws(()=>scene([cubeMesh(1,-5,60),wall(2)]));assert.throws(()=>scene([cubeMesh(1,0,60),wall(2)]));});
test("moving mesh UI is wired to mass, velocity and geometry extraction",()=>{const h=fs.readFileSync(path.join(__dirname,"../index.html"),"utf8");for(const s of ["meshDynamic","実メッシュ（移動・姿勢固定）","remaining,b.mass>0","mass:v.mass,shape:\"mesh\""])assert.ok(h.includes(s),s);});

const fragmentScene=(bodies,extra={})=>P.bakeFragments({duration:1,gravity:0,bounce:1,friction:0,bodies,...extra});
const frag=(x,v,r=10,y=0)=>({center:[x,y,0],velocity:[v,0,0],radius:r});
test("fragment proxies exchange velocity and seek deterministically",()=>{
 const a=[frag(-30,40),frag(30,-40)],r=fragmentScene(a),r2=fragmentScene(a);assert.deepEqual(r.data,r2.data);
 assert.ok(P.sampleFragments(r,1,0)[0]<20);assert.ok(P.sampleFragments(r,1,1)[0]>-20);
 assert.deepEqual(P.sampleFragments(r,0,0),[0,0,0]);assert.deepEqual(a[0].center,[-30,0,0]);assert.deepEqual(P.sampleFragments(r,.63,0),P.sampleFragments(r2,.63,0));
});
test("overlapping initial fragment proxies separate without a positional jump",()=>{
 const a=[frag(-5,-10),frag(5,10)],r=fragmentScene(a);assert.deepEqual(P.sampleFragments(r,0,0),[0,0,0]);assert.ok(Math.abs(P.sampleFragments(r,1,0)[0]+10)<1e-8);
 const b=fragmentScene([frag(0,0),frag(0,0)]);assert.deepEqual(P.sampleFragments(b,1,0),[0,0,0]);
});
test("fragment gravity and independent local center floors",()=>{
 const a=[frag(0,0),frag(100,0,10,20)],r=fragmentScene(a,{duration:2,gravity:100,floorBounce:0,floorDistance:30});assert.ok(Math.abs(P.sampleFragments(r,2,0)[1]+30)<1e-8);assert.ok(Math.abs(P.sampleFragments(r,2,1)[1]+30)<1e-8);
});
test("fragment simulation supports max cut count and rejects invalid input",()=>{
 const a=Array.from({length:125},(_,i)=>frag(i*30,0));const r=fragmentScene(a,{duration:.1});assert.equal(r.count,125);assert.throws(()=>fragmentScene([...a,frag(4000,0)]));assert.throws(()=>fragmentScene([frag(0,0,0),frag(30,0)]));
});
test("fragment renderer cache matches original seeded launch direction",()=>{
 const {fragmentPhysicsCache,fragmentPhysicsSample,meshShatterPose}=require("../engine/tokie-model-preview.js"),p={count:8,duration:2,hold:15,gravity:0,spread:100,spin:240,seed:1,fragmentBounce:.5,fragmentFriction:0,fragmentRadiusScale:.85,floorBounce:-1};
 const f=[{center:{toArray:()=>[-100,0,0]},radius:1,direction:[-1,0,0]},{center:{toArray:()=>[100,0,0]},radius:1,direction:[1,0,0]}],r=fragmentPhysicsCache(p,f);
 for(let i=0;i<2;i++){const expected=meshShatterPose(p,1.3,f[i].direction,i).translation;assert.ok(fragmentPhysicsSample(r,p,1.3,i).every((x,k)=>Math.abs(x-expected[k])<1e-8));}
 assert.deepEqual(fragmentPhysicsSample(r,p,0,0),[0,0,0]);
});
test("fragment settings default to off and renderer caches tracks",()=>{const h=fs.readFileSync(path.join(__dirname,"../index.html"),"utf8"),v=fs.readFileSync(path.join(__dirname,"../engine/visual-filters.js"),"utf8"),m=fs.readFileSync(path.join(__dirname,"../engine/tokie-model-preview.js"),"utf8");assert.ok(h.includes("fragmentBounce:-1"));assert.ok(v.includes("fragmentBounce:-1"));assert.ok(m.includes("physicsCache?fragmentPhysicsSample"));});

test("glyph boundaries preserve kerning, spaces and anchor offset",()=>{
 const {glyphInkBounds}=require("../engine/tokie-model-preview.js"),measure=s=>({width:[...s].length*10,actualBoundingBoxLeft:0,actualBoundingBoxRight:[...s].length*10});
 const a=glyphInkBounds({text:"字 A",size:10,anchor:[50,50]},measure);assert.deepEqual(a,[{index:0,char:"字",lo:-15,hi:-5},{index:2,char:"A",lo:5,hi:15}]);
 const b=glyphInkBounds({text:"AB",size:10,anchor:[0,50]},measure);assert.equal(b[0].lo,4);assert.equal(glyphInkBounds({text:"A",size:10},measure),null);assert.equal(glyphInkBounds({text:"A🙂",size:10},measure),null);
});
test("separate strokes of one glyph share one body, ambiguous boundaries rejected",()=>{
 const {assignGlyphRegions}=require("../engine/tokie-model-preview.js"),glyphs=[{index:0,char:"i",lo:0,hi:10},{index:1,char:"字",lo:12,hi:22}],region=(id,minX,maxX)=>({id,bounds:{minX,maxX}});
 const r=[region(0,1,3),region(1,2,4),region(2,14,20)],a=assignGlyphRegions(glyphs,r);
 assert.deepEqual(a.map(g=>g.regions.map(r=>r.id)),[[0,1],[2]]);
 assert.equal(assignGlyphRegions(glyphs,[region(0,1,15),r[2]]),null);assert.equal(assignGlyphRegions(glyphs,[r[0]]),null);
 assert.equal(assignGlyphRegions([{index:0,lo:0,hi:11},{index:1,lo:9,hi:20}],[region(0,9,10),r[2]]),null);
});
test("glyph geometry preserves original cap, side and bevel triangle ranges",()=>{
 const {glyphRegionIndices}=require("../engine/tokie-model-preview.js"),src=[0,1,2,3,4,5,6,7,8,9,10,11],r=[{capStart:0,capCount:3,sideStart:6,sideCount:3},{capStart:3,capCount:3,bevelStart:9,bevelCount:3}];
 assert.deepEqual(glyphRegionIndices(src,r,0),[0,1,2,3,4,5]);assert.deepEqual(glyphRegionIndices(src,r,1),[6,7,8]);assert.deepEqual(glyphRegionIndices(src,r,2),[9,10,11]);assert.throws(()=>glyphRegionIndices(src,[{capStart:11,capCount:3}],0));
});
test("glyph mode opt-in and V6 region ownership are wired",()=>{
 const h=fs.readFileSync(path.join(__dirname,"../index.html"),"utf8"),m=fs.readFileSync(path.join(__dirname,"../engine/tokie-model-preview.js"),"utf8"),v=fs.readFileSync(path.join(__dirname,"../engine/visual-filters.js"),"utf8");
 assert.ok(h.includes("glyphMode:0"));assert.ok(v.includes("glyphMode:0"));assert.ok(m.includes("geometry?.userData?.v6?.regions"));assert.ok(m.includes("p.glyphMode===1?"));assert.ok(m.includes("fragmentEffect(T,group,fragments,groups.length"));
});

test("2D glyph layout retains spaces and centered pivots",()=>{
 const M=require("../engine/tokie-mobile-export.js"),measure=s=>({width:[...s].length*10,actualBoundingBoxLeft:0,actualBoundingBoxRight:[...s].length*10,actualBoundingBoxAscent:5,actualBoundingBoxDescent:5});
 const l=M.glyph2DLayout("物 理",{fontSize:10,lineHeight:120},measure);
 assert.equal(l.width,30);assert.equal(l.height,12);assert.deepEqual(l.units.map(u=>[u.char,u.left,u.center,u.radius]),[["物",0,5,5],["理",20,25,5]]);
 assert.equal(M.glyph2DLayout("A",{fontSize:10},measure),null);
});
test("2D glyph trajectory is planar, deterministic, and preserves hold",()=>{
 const M=require("../engine/tokie-mobile-export.js"),model=require("../engine/tokie-model-preview.js"),l={width:100,height:20,units:[{char:"A",left:0,center:10,radius:5,extent:10},{char:"B",left:80,center:90,radius:5,extent:10}]},p={duration:2,hold:25,spread:0,gravity:100,spin:0,seed:1,fragmentBounce:.35,fragmentFriction:.2,fragmentRadiusScale:.85,floorBounce:0,floorDistance:30};
 const a=M.glyph2DPlan(l,p,P,model),b=M.glyph2DPlan(l,p,P,model);
 assert.deepEqual(M.glyph2DFrame(a,.25,P,model).map(x=>[x.x,x.y,x.active]),[[10,10,false],[90,10,false]]);
 const f=M.glyph2DFrame(a,2,P,model);assert.deepEqual(f,M.glyph2DFrame(b,2,P,model));assert.ok(f.every(x=>Math.abs(x.y-40)<1e-8));assert.ok(a.bodies.every(x=>x.velocity[2]===0));
 assert.ok(M.glyph2DFrame(a,1,P,model).every(x=>x.y>10));
});
test("2D glyph renderer allows only supported plain captions",()=>{
 const M=require("../engine/tokie-mobile-export.js"),c={kind:"text",text:"物理",workspaceEffects:{meshShatter:{glyphMode:1}}},p={letterSpacing:0};
 assert.equal(M.glyph2DReason(c,p),null);assert.equal(M.unsupportedReason(c,p,false,true,false),null);
 assert.ok(M.glyph2DReason({...c,text:"A🙂"},p));assert.ok(M.glyph2DReason(c,{...p,wrap:true}));assert.ok(M.glyph2DReason({...c,workspaceAnimation:{fontSize:{}}},p));
 assert.ok(M.unsupportedReason({...c,workspaceEffects:{meshShatter:{glyphMode:0}}},p,false,true,false));assert.ok(M.glyph2DReason({...c,workspaceEffects:{...c.workspaceEffects,subtitle:{}}},p));
});
test("2D physics preview and export share the texture renderer",()=>{
 const h=fs.readFileSync(path.join(__dirname,"../index.html"),"utf8"),m=fs.readFileSync(path.join(__dirname,"../engine/tokie-mobile-export.js"),"utf8");
 for(const s of ["glyph2DEnable","renderGlyph2DPreview","TokieMobileExport.glyph2DTexture","row.style=glyph2DStyle(c,at)"])assert.ok(h.includes(s),s);
 assert.ok(m.includes('if(row.style?.glyphPhysics){if(place)throw Error("グリフ物理は直接描画未対応");return glyph2DTexture(ctx,row);}'));
});

test("capture fixed obstacle converts legacy coordinates and source scale",()=>{
 const s=P.captureFragmentObstacle({origin:[10,20,30],scale:2},[30,80,50],[20,10,4]);
 assert.deepEqual(s,{obstacleEnabled:1,obstacleX:10,obstacleY:-30,obstacleZ:10,obstacleHX:10,obstacleHY:5,obstacleHZ:2});
 assert.deepEqual(P.fragmentObstacle(s,[5,2,0]),{center:[15,-28,10],halfExtents:[10,5,2]});assert.equal(P.fragmentObstacle({}),null);
 assert.throws(()=>P.captureFragmentObstacle({origin:[0,0,0],scale:0},[1,1,1],[1,1,1]));
});
test("fragment rebounds against captured fixed box and misses outside bounds",()=>{
 const o={center:[0,0,0],halfExtents:[5,30,30]},r=fragmentScene([frag(-30,60,5),frag(-30,60,5,80)],{obstacle:o});
 assert.ok(P.sampleFragments(r,1,0)[0]<0);assert.ok(Math.abs(P.sampleFragments(r,1,1)[0]-60)<1e-7);
 assert.deepEqual(r.data,fragmentScene([frag(-30,60,5),frag(-30,60,5,80)],{obstacle:o}).data);
});
test("planar glyphs collide with box slice without Z displacement",()=>{
 const a=[frag(-30,60,5),frag(-30,60,5,80)],o={center:[0,0,0],halfExtents:[5,30,.1]},r=fragmentScene(a,{obstacle:o,planar:true});
 assert.ok(P.sampleFragments(r,1,0)[0]<0);assert.equal(P.sampleFragments(r,1,0)[2],0);
 const miss=fragmentScene(a,{obstacle:{...o,center:[0,0,2]},planar:true});assert.ok(Math.abs(P.sampleFragments(miss,1,0)[0]-60)<1e-7);
});
test("initial obstacle overlap does not jump; invalid box rejected",()=>{
 const o={center:[0,0,0],halfExtents:[5,30,30]},r=fragmentScene([frag(0,20,5),frag(0,20,5,80)],{obstacle:o});
 assert.deepEqual(P.sampleFragments(r,0,0),[0,0,0]);assert.ok(Math.abs(P.sampleFragments(r,1,0)[0]-20)<1e-7);
 assert.throws(()=>fragmentScene([frag(0,0),frag(30,0)],{obstacle:{...o,halfExtents:[0,1,1]}}));
});
test("obstacle settings integrated with both rendering paths and inspector",()=>{
 const h=fs.readFileSync(path.join(__dirname,"../index.html"),"utf8"),v=fs.readFileSync(path.join(__dirname,"../engine/visual-filters.js"),"utf8"),m=fs.readFileSync(path.join(__dirname,"../engine/tokie-model-preview.js"),"utf8"),e=fs.readFileSync(path.join(__dirname,"../engine/tokie-mobile-export.js"),"utf8");
 assert.ok(h.includes("obstacleEnabled:0"));assert.ok(v.includes("obstacleEnabled:0"));assert.ok(h.includes("captureFragmentObstacle(source,dest.origin,dims)"));assert.ok(m.includes("obstacle:physics.fragmentObstacle(p)"));assert.ok(e.includes("planar:true,obstacle:physics.fragmentObstacle"));
});

test("uniform wind single body, signs, drag and legacy default",()=>{
 const o={duration:2,count:3,origin:[10,20,30],gravity:0,windX:100,windZ:-50};
 const r=P.bake(o);assert.deepEqual(r.x.values,[10,60,210]);assert.deepEqual(r.z.values,[30,5,-70]);assert.deepEqual(r.y.values,[20,20,20]);
 const d=P.bake({...o,drag:2});assert.ok(Math.abs(d.x.values.at(-1)-(10+100*(2-(1-Math.exp(-4))/2)/2))<1e-8);
 assert.ok(Math.abs(P.bake({...o,drag:1e-10}).x.values.at(-1)-210)<1e-6);
 const base={...o,windX:0,windZ:0};const {windX,windZ,...legacy}=base;assert.deepEqual(P.bake(base),P.bake(legacy));
 assert.throws(()=>P.bake({...o,windX:2001}));assert.throws(()=>P.bake({...o,windZ:NaN}));
});
test("wind accelerates moving colliders, not fixed ones, with reproducible results",()=>{
 const a=body(1,0,0),b=body(2,500,0,0),opts={windX:20,windZ:-10};
 const r=scene([a,b],opts);assert.equal(r.length,1);assert.deepEqual(r,scene([b,a],opts));assert.ok(Math.abs(r[0].animation.x.values.at(-1)-10)<.1);assert.ok(Math.abs(r[0].animation.z.values.at(-1)+5)<.1);
 assert.deepEqual(scene([a,b]),scene([a,b],{windX:0,windZ:0}));
 assert.throws(()=>scene([a,b],{windZ:Infinity}));assert.throws(()=>scene([a,b],{windX:2000}));
});
test("wind-driven body collides with a fixed obstacle",()=>{
 const r=scene([body(1,-30,0),body(2,0,0,0)],{windX:100});
 assert.ok(r[0].animation.x.values.every(x=>x<=-20+1e-8));assert.ok(r[0].animation.x.values.at(-1)<-20);
});
test("wind inspector controls and Z-only motion are wired",()=>{
 const h=fs.readFileSync(path.join(__dirname,"../index.html"),"utf8");assert.equal(h.split('["windX","風 X（px/s²）"').length,3);assert.equal(h.split('["windZ","風 Z（px/s²）"').length,3);assert.ok(h.includes('opts.vz===0&&opts.windZ===0'));
});
