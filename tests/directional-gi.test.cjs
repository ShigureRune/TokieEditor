const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path"),vm=require("node:vm");
const read=p=>fs.readFileSync(path.join(__dirname,"..",p),"utf8"),ctx={};
vm.runInNewContext(read("engine/renderer/scene.js"),ctx);
const {giTriangle,giRayBlocked,buildGIBVH,giStrata,giIncident,estimateGIBounces,collectGITriangles}=ctx.TokieRendererScene;
const lights=require("../engine/tokie-lights.js"),render=require("../engine/tokie-light-render.js");
const patch=(z,id=1,color=[1,0,0])=>giTriangle([-2,-2,z],[2,-2,z],[0,4,z],id,color);
const direct={type:"directional",giId:7,giStrength:1,sourceGain:1,direction:[0,0,1],color:[1,1,1]};
const run=(triangles,center=[0,0,3],source=direct,receiver=direct)=>estimateGIBounces(triangles,2,center,[receiver],new Map([[1,[source]]]));
test("GI settings default off, validation, animation and explicit scoped metadata",()=>{
 assert.equal(lights.defaults("directional").giStrength,0);
 assert.throws(()=>lights.create("directional",{giStrength:101}));
 for(const type of ["point","spot"]){assert.equal(lights.defaults(type).giStrength,0);assert.equal(lights.create(type,{giStrength:50}).props.giStrength,50);assert.throws(()=>lights.create(type,{giStrength:101}));const item=lights.create(type,{giStrength:0},[{field:"giStrength",time:2,value:100,ease:"linear"}]);assert.equal(lights.sample(item,1).props.giStrength,50);}
 assert.throws(()=>lights.create("area",{giStrength:50}));
 const item=lights.create("directional",{giStrength:0},[{field:"giStrength",time:2,value:100,ease:"linear"}]);
 assert.equal(lights.sample(item,1).props.giStrength,50);
 const row={id:7,layer:3,item:lights.create("directional",{giStrength:100})};
 const a=render.modelLights([row],2,{x:0,y:0,z:0},1);
 assert.equal(a[0].giId,7);assert.equal(a[0].giStrength,1);
 assert.equal(render.modelLights([row],2,{x:0,y:0,z:0},4).length,0);
 const legacy=render.modelLights([{...row,item:lights.create("directional")}],2,{x:0,y:0,z:0},1)[0];
 assert.ok(!Object.hasOwn(legacy,"giStrength"));
});
test("one diffuse bounce transfers color, direction and distance attenuation",()=>{
 const a=run([patch(0)]),b=run([patch(0)],[0,0,6]);
 assert.equal(a.length,1);assert.equal(a[0].color[0],1);assert.equal(a[0].color[1],0);assert.equal(a[0].color[2],0);
 assert.ok(Math.abs(a[0].direction[2]+1)<1e-12);assert.ok(a[0].gain>b[0].gain&&b[0].gain>0);
 assert.ok(Math.abs(run([patch(0)],undefined,{...direct,giStrength:.5})[0].gain/a[0].gain-.5)<1e-12);
});
test("opposite surface, unlit material, disabled or mismatched light scope never bounces",()=>{
 const cases=[run([patch(0)],[0,0,-3]),run([patch(0,1,null)]),run([patch(0)],undefined,{...direct,direction:[0,0,-1]}),run([patch(0)],undefined,direct,{...direct,giId:8}),run([patch(0)],undefined,direct,{...direct,giStrength:0}),run([patch(0,2)])];
 for(const a of cases)assert.equal(a.length,0);
});
test("occluders block direct and reflected paths independently",()=>{
 const a=patch(0),block=patch(1,3,null),far=patch(5,3,null);
 assert.equal(giRayBlocked([0,0,.01],[0,0,1],3,[a,block],a),true);
 assert.equal(giRayBlocked([0,0,.01],[0,0,1],3,[a,far],a),false);
 assert.equal(run([a,block]).length,0);assert.equal(run([a,far]).length,0);
 const angled={...direct,direction:[1,0,1]};
 const small=giTriangle([-.3,-.3,1],[.3,-.3,1],[0,.4,1],3,null);
 assert.equal(giRayBlocked([0,0,.01],[1/Math.sqrt(2),0,1/Math.sqrt(2)],Infinity,[a,small],a),false);
 assert.equal(run([a,small],undefined,angled).length,0);
 assert.equal(giRayBlocked([0,0,.01],[0,0,1],3,[a,small],a,3),false);
});
test("light and geometry budgets are bounded and invalid triangles are ignored",()=>{
 assert.equal(giTriangle([0,0,0],[0,0,0],[0,0,0],1,[1,1,1]),null);
 assert.equal(run(Array.from({length:2049},()=>patch(0))).length,0);
 const a=run(Array.from({length:20},()=>patch(0)));
 assert.ok(a.length<=8);assert.ok(a.reduce((n,v)=>n+v.gain,0)<=1.5000001);
 assert.ok(a.length>0);
});
test("geometry collection uses transformed vertices, material color and rejects unsupported meshes",()=>{
 const points=[[-2,-2,0],[2,-2,0],[0,4,0]],position={count:3,points};
 class Vector3{fromBufferAttribute(p,i){this.v=p.points[i].slice();return this}applyMatrix4(m){this.v=this.v.map((v,i)=>v+m.offset[i]);return this}toArray(){return this.v.slice()}}
 const mesh={isMesh:true,geometry:{index:null,drawRange:{start:0,count:Infinity},getAttribute:()=>position},material:{isMeshStandardMaterial:true,color:{r:.8,g:.4,b:.2},metalness:.5,opacity:1,depthWrite:true},matrixWorld:{offset:[0,0,2],determinant:()=>1}};
 const row={id:1,node:{pivot:{updateWorldMatrix(){},traverseVisible(fn){fn(mesh)}}}};
 const data=collectGITriangles({Vector3},[row]);
 assert.equal(data.triangles.length,1);assert.equal(data.triangles[0].area,12);
 assert.equal(data.triangles[0].center[2],2);assert.equal(data.triangles[0].albedo[0],.4);
 assert.equal(data.centers.get(1)[1],1);
 mesh.material.map={};assert.equal(collectGITriangles({Vector3},[row]).triangles[0].albedo,null);
 mesh.isSkinnedMesh=true;assert.equal(collectGITriangles({Vector3},[row]),null);
 mesh.isSkinnedMesh=false;position.count=6147;assert.equal(collectGITriangles({Vector3},[row]),null);
});
test("cache, batching, geometry extraction and UI are integrated",()=>{
 const s=read("engine/renderer/scene.js"),m=read("engine/tokie-model-preview.js"),h=read("index.html");
 for(const k of ["GI_TRIANGLE_LIMIT=2048","GI_CANDIDATE_LIMIT=32","GI_LIGHT_LIMIT=8","mesh.isSkinnedMesh","mesh.isInstancedMesh","matrixWorld.determinant()<0","g.drawRange.start","new THREE.DirectionalLight","objects.add(light,light.target)","objects.clear()"])assert.ok(s.includes(k),k);
 for(const k of ["row.shadowId!=null||hasGI(row)","sharedPassKey(r)!==null","const giState=hasGI(first)","giState,historyActive","giModel:(!row.kind"])assert.ok(m.includes(k),k);
 assert.ok(h.includes('["間接照明（試験版）",["giStrength"]]'));
});

const point={...direct,type:"point",position:[0,0,256],range:1024,decay:2};
const spot={...point,type:"spot",aim:[0,0,-1],cone:Math.PI/4,penumbra:.5};
test("native positional distance falloff, hard range cutoff and valid direction",()=>{
 const a=giIncident(point,[0,0,0]),b=giIncident({...point,position:[0,0,512]},[0,0,0]);
 assert.ok(a.attenuation>b.attenuation);
 assert.ok(Math.abs(a.attenuation-(1-Math.pow(.25,4))**2)<1e-12);
 assert.equal(giIncident({...point,range:256},[0,0,0]),null);
 assert.equal(giIncident({...point,position:[0,0,0]},[0,0,0]),null);
 assert.equal(giIncident({...point,decay:NaN},[0,0,0]),null);
 assert.equal(giIncident({...point,position:[0,0,NaN]},[0,0,0]),null);
});
test("spot smooth penumbra and world Y-up direction",()=>{
 const polar=a=>[256*Math.sin(a),0,256-256*Math.cos(a)];
 const full=giIncident(spot,[0,0,0]).attenuation;
 const edge=giIncident(spot,polar(Math.PI*3/16)).attenuation;
 assert.ok(edge>0&&edge<full);
 assert.equal(giIncident(spot,polar(Math.PI/3)),null);
 assert.ok(Math.abs(giIncident({...spot,penumbra:0},polar(Math.PI*3/16)).attenuation-full)<1e-10);
 assert.ok(giIncident({...spot,position:[0,256,0],aim:[0,-1,0]},[0,0,0]));
 assert.equal(giIncident({...spot,aim:[0,0,1]},[0,0,0]),null);
});
test("point and spot bounce, finite direct path and independent reflected occlusion",()=>{
 for(const source of [point,spot]){
  const a=run([patch(0)],undefined,source,source);
  assert.equal(a.length,1);assert.equal(a[0].color[0],1);
  assert.ok(run([patch(0),patch(300,3,null)],undefined,source,source).length);
  assert.equal(run([patch(0),patch(100,3,null)],undefined,source,source).length,0);
  assert.equal(run([patch(0),patch(1,3,null)],undefined,source,source).length,0);
  assert.equal(run([patch(0)],undefined,source,{...source,giId:8}).length,0);
  assert.equal(run([patch(0)],undefined,source,{...source,giStrength:0}).length,0);
  assert.equal(run([patch(0)],undefined,{...source,range:128},source).length,0);
 }
});
test("center outside light footprint retains GI scope without enabling direct light or shadows",()=>{
 for(const type of ["point","spot"]){
  const props={x:0,y:0,z:0,range:100,autoRange:false,giStrength:100,shadows:true,color:"#ff8040"};
  const row={id:7,layer:3,item:lights.create(type,props)};
  const center={x:0,y:200,z:0};
  const result=render.modelLights([row],2,center,1);
  assert.equal(result.length,1);assert.equal(result[0].giOnly,true);assert.equal(result[0].gain,0);
  assert.equal(result[0].giId,7);assert.equal(result[0].shadow,undefined);assert.equal(result[0].color[0],1);
  assert.equal(render.modelLights([row],2,center,4).length,0);
  for(const overrides of [{enabled:false},{intensity:0},{giStrength:0},{color:"#000000"},{targetMode:"selected",targetIds:"9"}]){
   assert.equal(render.modelLights([{...row,item:lights.create(type,{...props,...overrides})}],2,center,1).length,0);
  }
 }
 const rows=Array.from({length:40},(_,i)=>({id:i+1,layer:3,item:lights.create("point",{x:0,y:0,z:0,range:100,giStrength:100})}));
 const a=render.modelLights(rows,99,{x:0,y:0,z:0},1);
 assert.equal(a.filter(l=>!l.giOnly).length,16);assert.equal(a.filter(l=>l.giOnly).length,16);
 assert.ok(read("engine/tokie-model-preview.js").includes("if(entry.giOnly)continue;"));
});

const rgbTotal=bounces=>bounces.reduce((a,b)=>a.map((v,i)=>v+b.color[i]*b.gain),[0,0,0]);
function plane(n,id=1,color=[1,0,0],offset=0){
 const ts=[];
 for(let y=0;y<n;y++)for(let x=0;x<n;x++){
  const x0=-20+40*x/n+offset,x1=-20+40*(x+1)/n+offset,y0=-20+40*y/n,y1=-20+40*(y+1)/n;
  const a=[x0,y0,0],b=[x1,y0,0],c=[x1,y1,0],d=[x0,y1,0];
  ts.push(giTriangle(a,b,c,id,color),giTriangle(a,c,d,id,color));
 }
 return ts;
}
test("area-weighted sampling preserves far-field energy across subdivisions and input order",()=>{
 const center=[0,0,200],coarse=run(plane(1),center),dense=run(plane(16),center),reverse=run(plane(16).reverse(),center);
 const c=rgbTotal(coarse)[0],d=rgbTotal(dense)[0];
 assert.ok(c>0&&d>0);
 assert.ok(Math.abs(d/c-1)<.03);
 assert.ok(Math.abs(rgbTotal(reverse)[0]-d)<1e-12);
 assert.equal(rgbTotal(dense)[1],0);
 assert.ok(dense.length<=8);
});
test("all angular groups share the capped energy rather than discarding the last color",()=>{
 const red=plane(8,1,[1,0,0],-30),blue=plane(8,3,[0,0,1],30);
 const v=estimateGIBounces([...red,...blue],2,[0,0,15],[direct],new Map([[1,[direct]],[3,[direct]]]));
 const rgb=rgbTotal(v);
 assert.ok(rgb[0]>0&&rgb[2]>0);
 assert.ok(Math.abs(rgb[0]/rgb[2]-1)<.05);
 assert.ok(v.reduce((n,l)=>n+l.gain,0)<=1.5000001);
 assert.ok(v.length<=8);
});
test("weighted strata retain total candidate weight within the visibility budget",()=>{
 const candidates=Array.from({length:1000},(_,i)=>({t:{center:[i,0,0]},out:[i%2?1:-1,1,1],peak:i+1,rgb:[i+1,0,0],lightId:1}));
 const groups=giStrata(candidates,32),flat=groups.flat();
 assert.ok(flat.length<=32);assert.equal(groups.length,2);
 assert.ok(Math.abs(flat.reduce((s,v)=>s+v.weight,0)-500500)<1e-7);
 const small=giStrata(candidates.slice(0,10),32).flat();
 assert.equal(small.length,10);assert.ok(small.every(v=>v.weight===v.c.peak));
});
test("BVH matches brute force for bounded/infinite, axis-parallel and excluded-row rays",()=>{
 const ts=[patch(0),patch(1,3,null),patch(5,4,null),...Array.from({length:128},(_,i)=>giTriangle([20+i,0,1],[21+i,0,1],[20+i,1,1],5,null))];
 const tree=buildGIBVH(ts);
 for(const origin of [[0,0,.01],[0,0,2],[10,10,0],[20.1,.1,0],[0,0,6]])for(const dir of [[0,0,1],[0,0,-1],[1,0,0],[.6,0,.8]])for(const distance of [1,3,Infinity])for(const exclude of [null,3,5]){
  assert.equal(giRayBlocked(origin,dir,distance,ts,ts[0],exclude,tree),giRayBlocked(origin,dir,distance,ts,ts[0],exclude));
 }
 const brute={},fast={},miss=[0,10,0];
 assert.equal(giRayBlocked(miss,[0,0,1],Infinity,ts,null,null,null,brute),false);
 assert.equal(giRayBlocked(miss,[0,0,1],Infinity,ts,null,null,tree,fast),false);
 assert.ok((fast.triangles||0)<brute.triangles/8);
});
test("dense area samples still reject blocked and out-of-scope paths",()=>{
 const ts=plane(8),center=[0,0,200];
 const cover=giTriangle([-100,-100,1],[100,-100,1],[0,200,1],3,null);
 assert.equal(run([...ts,cover],center).length,0);
 assert.equal(run(ts,center,direct,{...direct,giId:8}).length,0);
 assert.ok(run(ts,center,point,point).length>0);
 assert.ok(run(ts,center,spot,spot).length>0);
});

test("GI receivers stay isolated from shared opaque depth and transmission",()=>{const P=require("../engine/tokie-model-preview.js");const a={id:1,order:1,opacity:1,opaque:true,depthSafe:true,lights:[{type:"directional",giStrength:1,giId:7}],giModel:true,camera:{projection:"orthographic"}},b={...a,id:2,order:2,giModel:false};const passes=P.sharedModelPasses([a,b]);assert.equal(passes.length,2);assert.equal(P.opaqueDepthGroups(passes).size,0);});

test("fluorescent GI uses all five existing samples for scoped diffuse bounce",()=>{
 const row={id:17,layer:3,item:lights.create("fluorescent",{x:0,y:0,z:10,tubeLength:8,range:100,autoRange:false,intensity:100,color:"#ffffff",giStrength:50})};
 const sources=render.modelLights([row],1,{x:0,y:0,z:0},0);
 const receiver=render.modelLights([row],2,{x:0,y:0,z:3},1);
 assert.equal(sources.length,5);assert.equal(receiver.length,5);
 assert.ok(sources.every(s=>s.giId===17&&s.giStrength===.5));
 const b=estimateGIBounces([patch(0)],2,[0,0,3],receiver,new Map([[1,sources]]));
 assert.ok(b.length>0);assert.ok(b.every(v=>v.color[0]>0&&v.color[1]===0&&v.color[2]===0));
 assert.ok(b.reduce((sum,v)=>sum+v.gain,0)<=1.5000001);
 assert.equal(estimateGIBounces([patch(0)],2,[0,0,3],render.modelLights([row],2,{x:0,y:0,z:3},3),new Map([[1,sources]])).length,0);
 assert.deepEqual(estimateGIBounces([patch(0)],2,[0,0,3],receiver,new Map([[1,sources]])),b);
});
