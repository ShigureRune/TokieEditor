const test=require("node:test"),assert=require("node:assert/strict"),path=require("node:path");
const {pathToFileURL}=require("node:url");
const v2=require("../engine/tokie-caption3d-v2.js"),contours=require("../engine/tokie-3d-text.js");
const three=()=>import(pathToFileURL(path.resolve(__dirname,"../engine/vendor/three-r170/build/three.module.min.js")).href);
const rect=(a,b,c,d)=>[{x:a,y:b},{x:c,y:b},{x:c,y:d},{x:a,y:d}];

test("V2 explicitly closes caps and side walls, keeps holes, and preserves exact Z depth",async()=>{
 const T=await three(),region={outer:rect(-10,-8,10,8),holes:[rect(-3,-3,3,3)]};
 for(const depth of [1,16,100,256]){
  const g=v2.solidGeometry(T,[region],depth);
  try{
   assert.equal(g.boundingBox.min.z,-depth/2);assert.equal(g.boundingBox.max.z,depth/2);
   assert.equal(g.boundingBox.min.x,-10);assert.equal(g.boundingBox.max.x,10);
   assert.equal(g.groups.length,2);assert.equal(g.groups[1].count,48);
   const p=g.attributes.position,n=g.attributes.normal,edges=new Map();let area=0;
   const vertex=i=>[p.getX(i),p.getY(i),p.getZ(i)];
   for(let i=0;i<p.count;i+=3){
    const a=vertex(i),b=vertex(i+1),c=vertex(i+2);
    for(const [u,v] of [[a,b],[b,c],[c,a]]){const k=[u.join(","),v.join(",")].sort().join("|");edges.set(k,(edges.get(k)||0)+1);}
    if(i<g.groups[0].count){
     assert.ok(Math.abs(n.getZ(i)-Math.sign(a[2]))<1e-6);
     if(a[2]>0)area+=Math.abs((b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]))/2;
    }else{assert.ok(Math.abs(n.getZ(i))<1e-6);assert.ok(Math.hypot(n.getX(i),n.getY(i))>.99);}
   }
   assert.equal(area,20*16-6*6);assert.ok([...edges.values()].every(n=>n===2),"all geometric edges have two incident triangles");
  }finally{g.dispose();}
 }
});
test("V2 mask regions retain disconnected islands and holes, with anchor and raster scale",async()=>{
 const size=40,data=new Uint8Array(size*size);for(let y=0;y<size;y++)for(let x=0;x<size;x++)if(x>=2&&x<=23&&y>=2&&y<=30&&!(x>=8&&x<=17&&y>=8&&y<=23)||x>=29&&x<=35&&y>=9&&y<=16)data[y*size+x]=255;
 const loops=contours.traceAlpha(data,size,size,{minArea:0,tolerance:.25}),regions=v2.regionsFromMask(contours,loops,size,size,2,4,-3);
 assert.equal(regions.length,2);assert.equal(regions.reduce((sum,r)=>sum+r.holes.length,0),1);
 const T=await three(),g=v2.solidGeometry(T,regions,32);
 try{assert.equal(g.boundingBox.max.z-g.boundingBox.min.z,32);assert.ok([...g.attributes.position.array].every(Number.isFinite));assert.ok([...g.attributes.normal.array].every(Number.isFinite));}
 finally{g.dispose();}
 assert.throws(()=>v2.solidGeometry(T,regions,0),/深さ/);
});

test("V2 inset bevel preserves exact depth, silhouette, holes and closed mesh",async()=>{
 const T=await three(),region={outer:rect(-10,-8,10,8),holes:[rect(-3,-3,3,3)]};
 const g=v2.solidGeometry(T,[region],16,{bevelEnabled:true,bevelSize:1,bevelThickness:2,bevelSegments:4});
 try{
  assert.deepEqual(g.userData.bevelRegions,[{width:1,depth:2}]);
  assert.equal(g.boundingBox.min.z,-8);assert.equal(g.boundingBox.max.z,8);
  assert.equal(g.boundingBox.min.x,-10);assert.equal(g.boundingBox.max.x,10);
  assert.equal(g.boundingBox.min.y,-8);assert.equal(g.boundingBox.max.y,8);
  assert.ok(g.groups.find(r=>r.materialIndex===2)?.count>0);
  const p=g.attributes.position,edges=new Map(),vertex=i=>[p.getX(i),p.getY(i),p.getZ(i)];let area=0;
  for(let i=0;i<p.count;i+=3){
   const a=vertex(i),b=vertex(i+1),c=vertex(i+2);
   for(const [u,v] of [[a,b],[b,c],[c,a]]){const k=[u.join(","),v.join(",")].sort().join("|");edges.set(k,(edges.get(k)||0)+1);}
   if(i<g.groups[0].count&&a[2]===8)area+=Math.abs((b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]))/2;
  }
  assert.equal(area,18*14-8*8);assert.ok([...edges.values()].every(n=>n===2));
  assert.ok([...g.attributes.normal.array].every(Number.isFinite));
 }finally{g.dispose();}
});
test("V2 bevel shrinks before collapsing a thin stroke and keeps independent components",async()=>{
 const T=await three(),regions=[{outer:rect(-10,-10,10,10),holes:[rect(-9,-9,9,9)]},{outer:rect(20,0,30,10),holes:[]}];
 const g=v2.solidGeometry(T,regions,2,{bevelEnabled:true,bevelSize:8,bevelThickness:10,bevelSegments:5});
 try{
  const [thin,wide]=g.userData.bevelRegions;
  assert.ok(thin.width<.5,"one-unit wall must not collapse");
  assert.ok(wide.width>thin.width,"each disconnected component may use its own safe inset");
  assert.ok(thin.depth<1&&wide.depth<1);
  assert.equal(g.boundingBox.min.z,-1);assert.equal(g.boundingBox.max.z,1);
  assert.equal(g.boundingBox.min.x,-10);assert.equal(g.boundingBox.max.x,30);
  assert.ok([...g.attributes.position.array].every(Number.isFinite));
 }finally{g.dispose();}
});
test("V2 concave glyph bevel never expands the outer silhouette",async()=>{
 const T=await three(),region={outer:[[0,0],[12,0],[12,2],[3,2],[3,12],[0,12]].map(([x,y])=>({x,y})),holes:[]};
 const g=v2.solidGeometry(T,[region],8,{bevelEnabled:true,bevelSize:4,bevelThickness:3,bevelSegments:4});
 try{
  assert.ok(g.userData.bevelRegions[0].width<1);
  assert.equal(g.boundingBox.min.x,0);assert.equal(g.boundingBox.min.y,0);
  assert.equal(g.boundingBox.max.x,12);assert.equal(g.boundingBox.max.y,12);
  assert.equal(g.boundingBox.max.z-g.boundingBox.min.z,8);
  assert.ok([...g.attributes.normal.array].every(Number.isFinite));
 }finally{g.dispose();}
});
