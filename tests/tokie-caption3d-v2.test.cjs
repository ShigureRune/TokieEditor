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

test("quadratic outline flattening preserves implied on-curve points",()=>{
 const p=v2.flattenQuadraticRing([{x:0,y:0,on:true},{x:0,y:10,on:false},{x:10,y:10,on:false},{x:10,y:0,on:true}],.1);
 assert.ok(p.length>6);assert.deepEqual(p[0],{x:0,y:0});
 assert.ok(p.some(v=>v.x===5&&v.y===10));assert.ok(p.every(v=>Number.isFinite(v.x)&&Number.isFinite(v.y)));
});
test("minimal TrueType sfnt decodes a simple glyph and rejects missing characters",()=>{
 const sizes={head:54,maxp:6,loca:6,glyf:34,hhea:36,hmtx:8,cmap:44},tags=Object.keys(sizes),buffer=new ArrayBuffer(512),v=new DataView(buffer);
 const offsets={};let pos=12+16*tags.length;v.setUint32(0,0x10000);v.setUint16(4,tags.length);
 tags.forEach((tag,i)=>{const p=12+i*16;[...tag].forEach((c,j)=>v.setUint8(p+j,c.charCodeAt(0)));v.setUint32(p+8,pos);v.setUint32(p+12,sizes[tag]);offsets[tag]=pos;pos+=sizes[tag];});
 v.setUint16(offsets.head+18,1000);v.setUint16(offsets.maxp+4,2);v.setUint16(offsets.loca+4,17);v.setUint16(offsets.hhea+34,2);v.setUint16(offsets.hmtx+4,600);
 let p=offsets.glyf;v.setInt16(p,1);v.setUint16(p+10,3);v.setUint16(p+12,0);for(let i=0;i<4;i++)v.setUint8(p+14+i,1);
 [0,400,0,-400,0,0,500,0].forEach((x,i)=>v.setInt16(p+18+2*i,x));
 p=offsets.cmap;v.setUint16(p+2,1);v.setUint16(p+4,3);v.setUint16(p+6,1);v.setUint32(p+8,12);p+=12;v.setUint16(p,4);v.setUint16(p+2,32);v.setUint16(p+6,4);
 v.setUint16(p+14,65);v.setUint16(p+16,65535);v.setUint16(p+20,65);v.setUint16(p+22,65535);v.setInt16(p+24,-64);v.setInt16(p+26,1);
 const font=v2.parseTrueType(buffer),glyph=font.glyph(65);
 assert.equal(glyph.advance,600);assert.equal(glyph.units,1000);
 assert.deepEqual(glyph.rings[0].map(p=>[p.x,p.y]),[[0,0],[400,0],[400,500],[0,500]]);
 assert.equal(font.glyph(66),null);
 v2.registerFont("phase1-fixture",buffer);
 try{
  const spec={text:"AA",size:100,vectorFont:"phase1-fixture"},layout={height:100,y:50};
  assert.equal(v2.vectorRegions(null,spec,layout,contours,0,0),null);
  let native=null;
  const rows=v2.vectorRegions(null,spec,layout,contours,0,0,{multi:true,measure:s=>s.length*60,capture:r=>{native=r;}});
  assert.equal(rows.length,2);assert.equal(native.length,2);
  assert.equal(Math.min(...rows[1].outer.map(p=>p.x)),0);
  assert.equal(v2.vectorRegions(null,spec,layout,contours,0,0,{multi:true,measure:s=>s.length*59}),null);
  const kerned=v2.vectorRegions(null,spec,layout,contours,0,0,{multi:true,measure:s=>({width:s.length===2?118:60})});
  assert.equal(kerned.length,2);assert.equal(Math.min(...kerned[1].outer.map(p=>p.x)),-1);
  assert.equal(v2.vectorRegions(null,{...spec,text:"AB"},layout,contours,0,0,{multi:true,measure:s=>s.length*60}),null);
  const doc=v2.createOutlineDocument(rows,"truetype-multi",native),graph=v2.describeOutline(doc);
  assert.equal(graph.regions[0].outer.curves.type,"truetype-quadratic-ring");
  assert.equal(graph.regions[0].outer.curves.controlPoints.length,4);
 }finally{v2.unregisterFont("phase1-fixture");}
 assert.throws(()=>v2.parseTrueType(new ArrayBuffer(8)));
});
test("bevel normals remain normalized and caps stay planar",async()=>{
 const T=await three(),g=v2.solidGeometry(T,[{outer:rect(-10,-10,10,10),holes:[]}],16,{bevelEnabled:true,bevelSize:2,bevelThickness:2,bevelSegments:6});
 try{const n=g.attributes.normal,p=g.attributes.position;let tilted=0;
 for(let i=0;i<n.count;i++){const x=n.getX(i),y=n.getY(i),z=n.getZ(i);assert.ok(Math.abs(Math.hypot(x,y,z)-1)<1e-5);if(i<g.groups[0].count)assert.equal(z,Math.sign(p.getZ(i)));else if(Math.abs(z)>.05&&Math.abs(z)<.95)tilted++;}
 assert.ok(tilted>0);
 }finally{g.dispose();}
});

test("V2 material switching leaves the mesh and vertex buffers untouched",async()=>{
 const T=await three(),presets=require("../engine/tokie-materials.js");
 const geometry=v2.solidGeometry(T,[{outer:rect(-10,-10,10,10),holes:[]}],32,{bevelEnabled:true,bevelSize:2,bevelThickness:2,bevelSegments:4});
 const surface=v2.createMaterials(T,presets.preset("gold")),mesh=new T.Mesh(geometry,surface.materials);
 try{
  const position=geometry.attributes.position,normal=geometry.attributes.normal,original=position.array.slice(),map=mesh.material[0].envMap;
  assert.equal(mesh.material.length,3);assert.equal(mesh.material[0].metalness,1);
  assert.equal(mesh.material[0].color.getHexString(),"ffd36a");
  assert.equal(mesh.material[1].color.getHexString(),"8a4d0c");assert.equal(mesh.material[2].color.getHexString(),"fff1b7");
  assert.equal(map.mapping,T.EquirectangularReflectionMapping);
  for(const name of ["silver","platinum","chrome","diamond","ruby","sapphire","emerald","amethyst","crystal","rainbowCrystal","glass3d","ice","neon","hologram","opal","pearl"]){
   const p=presets.preset(name);surface.update(p);
   assert.equal(mesh.geometry,geometry);assert.equal(geometry.attributes.position,position);assert.equal(geometry.attributes.normal,normal);
   for(const m of mesh.material){assert.ok(m.isMeshPhysicalMaterial);assert.equal(m.transmission,p.transmission/100);assert.equal(m.metalness,p.metallic/100);assert.equal(m.alphaTest,0);assert.equal(m.map,null);assert.equal(m.envMap,map);assert.equal(m.side,T.FrontSide);}
  }
  surface.update({...presets.preset("glass3d"),opacity:45});assert.equal(mesh.material[0].opacity,.45);assert.equal(mesh.material[0].transparent,true);assert.equal(mesh.material[0].depthWrite,false);
  surface.update(presets.preset("gold"));assert.equal(mesh.material[0].transparent,false);assert.equal(mesh.material[0].depthWrite,true);
  assert.deepEqual(position.array,original);assert.equal(geometry.boundingBox.max.z-geometry.boundingBox.min.z,32);
 }finally{surface.dispose();geometry.dispose();}
});
test("V2 shared studio texture is disposed only after the final user",async()=>{
 const T=await three(),a=v2.createMaterials(T),b=v2.createMaterials(T),debug=v2.createMaterials(T,{},true);
 const map=a.materials[0].envMap;let disposed=0;map.addEventListener("dispose",()=>disposed++);
 try{assert.equal(b.materials[0].envMap,map);assert.ok(debug.materials.every(m=>m.isMeshBasicMaterial));a.dispose();assert.equal(disposed,0);b.dispose();assert.equal(disposed,1);}
 finally{a.dispose();b.dispose();debug.dispose();}
});

test("V2 decoration UVs follow original XY bounds without modifying geometry",async()=>{
 const T=await three(),regions=[{outer:rect(-10,-8,10,8),holes:[]}],g=v2.solidGeometry(T,regions,16,{bevelEnabled:true,bevelSize:1,bevelThickness:2,bevelSegments:4});
 try{const original=g.attributes.position.array.slice();v2.assignUV(T,g,v2.outlineBounds(regions));const uv=g.attributes.uv,p=g.attributes.position;assert.equal(uv.count,p.count);for(let i=0;i<p.count;i++){assert.ok(Math.abs(uv.getX(i)-(p.getX(i)+10)/20)<1e-6);assert.ok(Math.abs(uv.getY(i)-(p.getY(i)+8)/16)<1e-6);}assert.deepEqual(p.array,original);assert.equal(g.boundingBox.max.z-g.boundingBox.min.z,16);}
 finally{g.dispose();}
});

const preview=require("../engine/tokie-model-preview.js");
test("V6 is the default; V5, V3, V2 and V1 remain explicit diagnostic options",()=>{
 for(const query of ["","?caption3dv2=1","?caption3dsolid=1","?caption3dv2=invalid","?offlineRender=1"])assert.equal(preview.caption3DVersion(query),"v6");
 for(const query of ["?caption3dv5=1","?caption3dv6=0"])assert.equal(preview.caption3DVersion(query),"v5");
 for(const query of ["?caption3dv3=1","?caption3dv5=0"])assert.equal(preview.caption3DVersion(query),"v3");
 assert.equal(preview.caption3DVersion("?caption3dv3=0"),"v2");
 assert.equal(preview.caption3DVersion("?caption3dv2=0"),"v1");
});


test("oversized bevel keeps independent Z depth and refines safe XY width",async()=>{
 const T=await three(),region={outer:rect(-10,-10,10,10),holes:[]};
 const g=v2.solidGeometry(T,[region],16,{bevelEnabled:true,bevelSize:32,bevelThickness:32,bevelSegments:12});
 try{
  const r=g.userData.bevelRegions[0];assert.ok(r.width>8&&r.width<10,r.width);assert.equal(r.depth,7.84);
  assert.equal(g.boundingBox.max.z-g.boundingBox.min.z,16);assert.ok(g.groups.some(r=>r.materialIndex===2));
  const p=g.attributes.position,edges=new Map(),vertex=i=>[p.getX(i),p.getY(i),p.getZ(i)].join(",");
  for(let i=0;i<p.count;i+=3)for(const [a,b] of [[i,i+1],[i+1,i+2],[i+2,i]]){const k=[vertex(a),vertex(b)].sort().join("|");edges.set(k,(edges.get(k)||0)+1);}
  assert.ok([...edges.values()].every(n=>n===2),"closed bevel mesh");
 }finally{g.dispose();}
});
test("raster simplification removes staircase vertices without changing rectangle corners",()=>{
 const points=[];for(let i=0;i<20;i++)points.push({x:i,y:i%2?.2:0});
 points.push({x:20,y:0},{x:20,y:20},{x:0,y:20});
 const simplified=v2.simplifyRasterRing(points);
 assert.equal(simplified.length,4);assert.equal(Math.abs(contours.area(simplified)),400);
});


test("local bevel keeps a closed variable-width mesh on an uneven stroke",async()=>{
 const T=await three(),region={outer:[[0,0],[24,0],[24,4],[10,4],[10,20],[0,20]].map(([x,y])=>({x,y})),holes:[]};
 const g=v2.solidGeometry(T,[region],16,{bevelEnabled:true,bevelSize:6,bevelThickness:3,bevelSegments:5});
 try{
  const r=g.userData.bevelRegions[0];assert.ok(r.width>0);assert.ok(r.maxWidth>r.width+.01,JSON.stringify(r));
  const p=g.attributes.position,edges=new Map(),vertex=i=>[p.getX(i),p.getY(i),p.getZ(i)].join(",");
  for(let i=0;i<p.count;i+=3)for(const [a,b] of [[i,i+1],[i+1,i+2],[i+2,i]]){const k=[vertex(a),vertex(b)].sort().join("|");edges.set(k,(edges.get(k)||0)+1);}
  assert.ok([...edges.values()].every(n=>n===2));assert.equal(g.boundingBox.max.z-g.boundingBox.min.z,16);
  assert.ok([...g.attributes.normal.array].every(Number.isFinite));
 }finally{g.dispose();}
});
test("V2 studio reflection yields to scoped timeline lights without changing materials",async()=>{
 const T=await three(),surface=v2.createMaterials(T,{metallic:100});
 try{const m=surface.materials[0],map=m.envMap;assert.equal(m.envMapIntensity,1.35);surface.setTimelineLighting(true);assert.equal(m.envMapIntensity,.35);surface.update({metallic:90});assert.equal(m.envMapIntensity,.35);surface.setTimelineLighting(false);assert.equal(m.envMapIntensity,1.35);assert.equal(m.envMap,map);}finally{surface.dispose();}
});

test("micro chamfer no longer throttles a wide region and mesh remains closed",async()=>{
 const T=await three(),region={outer:[[0,0],[100,0],[100,99.8],[99.8,100],[0,100]].map(([x,y])=>({x,y})),holes:[]};
 const opts={bevelEnabled:true,bevelSize:3,bevelThickness:2,bevelSegments:4};
 const g=v2.solidGeometry(T,[region],16,opts),flat=v2.solidGeometry(T,[region],16,{...opts,bevelEnabled:false});
 try{
  assert.ok(g.userData.bevelRegions[0].width>2.9,JSON.stringify(g.userData));
  assert.ok(g.userData.bevelDiagnostics[0].removed>=1);
  for(const axis of ["x","y","z"]){assert.equal(g.boundingBox.min[axis],flat.boundingBox.min[axis]);assert.equal(g.boundingBox.max[axis],flat.boundingBox.max[axis]);}
  const p=g.attributes.position,edges=new Map(),v=i=>[p.getX(i),p.getY(i),p.getZ(i)].join(",");
  for(let i=0;i<p.count;i+=3)for(const [a,b] of [[i,i+1],[i+1,i+2],[i+2,i]]){const k=[v(a),v(b)].sort().join("|");edges.set(k,(edges.get(k)||0)+1);}
  assert.ok([...edges.values()].every(n=>n===2));assert.ok([...g.attributes.normal.array].every(Number.isFinite));
 }finally{g.dispose();flat.dispose();}
});

test("short retained chamfer gets an edge-local bevel without throttling the wide strokes",async()=>{
 const T=await three(),region={outer:[[0,0],[100,0],[100,99.55],[99.55,100],[0,100]].map(([x,y])=>({x,y})),holes:[]};
 const g=v2.solidGeometry(T,[region],16,{bevelEnabled:true,bevelSize:3,bevelThickness:2,bevelSegments:4});
 try{
  const r=g.userData.bevelRegions[0],d=g.userData.bevelDiagnostics[0];
  assert.ok((r.maxWidth??r.width)>2.5,JSON.stringify(g.userData));assert.ok(d.meanWidth>1.2,JSON.stringify(d));assert.ok(d.edgeCoverage>.8);
  const p=g.attributes.position,edges=new Map(),v=i=>[p.getX(i),p.getY(i),p.getZ(i)].join(",");
  for(let i=0;i<p.count;i+=3)for(const [a,b] of [[i,i+1],[i+1,i+2],[i+2,i]]){const k=[v(a),v(b)].sort().join("|");edges.set(k,(edges.get(k)||0)+1);}
  assert.ok([...edges.values()].every(n=>n===2));assert.equal(g.boundingBox.max.z-g.boundingBox.min.z,16);
  assert.ok([...g.attributes.normal.array].every(Number.isFinite));
 }finally{g.dispose();}
});

test("source mask comparison rejects a valid but wrong glyph silhouette",()=>{
 const rgba=fn=>{const data=new Uint8Array(16*16*4);for(let y=0;y<16;y++)for(let x=0;x<16;x++)data[(y*16+x)*4+3]=fn(x,y)?255:0;return data;};
 const h=rgba((x,y)=>x>=2&&x<=4&&y>=2&&y<=13||x>=5&&x<=11&&y>=6&&y<=8||x>=10&&x<=12&&y>=9&&y<=13);
 const triangle=rgba((x,y)=>x>=2&&x<=Math.floor(y*.7)&&y>=2&&y<=13);
 assert.equal(v2.maskAgreement(v2.maskBits(h),h),1);
 assert.ok(v2.maskAgreement(v2.maskBits(h),triangle)<.92);
});

test("distance bevel preserves holed concave geometry with a closed surface",async()=>{
 const T=await three(),outer=[[0,0],[40,0],[40,12],[20,12],[20,30],[0,30]].map(([x,y])=>new T.Vector2(x,y)),hole=[[4,4],[4,8],[12,8],[12,4]].map(([x,y])=>new T.Vector2(x,y));
 const faces=T.ShapeUtils.triangulateShape(outer,[hole]),d=v2.distanceBevel(T,[outer,hole],faces,8,4,3);
 assert.ok(d);assert.ok(d.width>2);assert.ok(d.bevelArea>100);assert.ok(d.edgeCoverage>.5);
 const p=[...d.caps,...d.walls,...d.bevels],edges=new Map(),v=i=>p.slice(i*3,i*3+3).join(",");
 for(let i=0;i<p.length/3;i+=3)for(const [a,b] of [[i,i+1],[i+1,i+2],[i+2,i]]){const k=[v(a),v(b)].sort().join("|");edges.set(k,(edges.get(k)||0)+1);}
 assert.ok([...edges.values()].every(n=>n===2),"closed distance-field mesh");
 const zs=p.filter((_,i)=>i%3===2);assert.equal(Math.max(...zs),8);assert.equal(Math.min(...zs),-8);
 assert.ok(Math.abs(d.area-808)<1e-7,d.area);assert.ok(p.every(Number.isFinite));
});

test("V3 centerline estimates independent radii for thick and thin connected strokes",()=>{
 const analyze=require("../engine/tokie-caption3d-centerline.js").analyze;
 const ring=[[0,0],[40,0],[40,16],[20,16],[20,9],[0,9]].map(([x,y])=>({x,y}));
 const a=analyze([ring]);assert.ok(a);assert.ok(a.skeletonCount>0);
 assert.ok(a.sample({x:32,y:8})>a.sample({x:8,y:4.5})+2);
 assert.ok(a.minRadius>0);assert.ok(a.maxRadius>a.minRadius);
});
test("V3 produces a closed original-outline mesh with hole and local stroke radius",async()=>{
 const T=await three(),region={outer:rect(0,0,30,20),holes:[rect(8,5,22,15)]};
 const g=v2.solidGeometry(T,[region],16,{bevelEnabled:true,bevelSize:4,bevelThickness:2,bevelSegments:4,centerlineBevel:true});
 try{
  const d=g.userData.bevelDiagnostics[0];assert.ok(d.centerlineBevel,JSON.stringify(d));assert.ok(d.skeletonCount>0);
  assert.equal(g.boundingBox.min.x,0);assert.equal(g.boundingBox.max.x,30);assert.equal(g.boundingBox.max.z,8);
  const p=g.attributes.position,edges=new Map(),v=i=>[p.getX(i),p.getY(i),p.getZ(i)].join(",");
  for(let i=0;i<p.count;i+=3)for(const [a,b] of [[i,i+1],[i+1,i+2],[i+2,i]]){const k=[v(a),v(b)].sort().join("|");edges.set(k,(edges.get(k)||0)+1);}
  assert.ok([...edges.values()].every(n=>n===2));assert.ok([...g.attributes.normal.array].every(Number.isFinite));
 }finally{g.dispose();}
});

test("V3 adaptive refinement bounds triangle count on a long holed stroke",async()=>{
 const T=await three(),region={outer:rect(0,0,64,50),holes:[rect(10,8,54,42)]};
 const opts={bevelEnabled:true,bevelSize:3,bevelThickness:2,bevelSegments:4,centerlineBevel:true};
 const g=v2.solidGeometry(T,[region],16,opts);
 try{
  const d=g.userData.bevelDiagnostics[0];assert.ok(d.centerlineBevel,JSON.stringify(d));assert.ok(d.triangles<=4000);assert.ok(d.triangles>8);
  const p=g.attributes.position,edges=new Map(),v=i=>[p.getX(i),p.getY(i),p.getZ(i)].join(",");
  for(let i=0;i<p.count;i+=3)for(const [a,b] of [[i,i+1],[i+1,i+2],[i+2,i]]){const k=[v(a),v(b)].sort().join("|");edges.set(k,(edges.get(k)||0)+1);}
  assert.ok([...edges.values()].every(n=>n===2),"no T junctions or open edges");
  assert.equal(g.boundingBox.max.z,8);assert.ok([...g.attributes.normal.array].every(Number.isFinite));
 }finally{g.dispose();}
});

test("V3 caches immutable outline analysis and exact XY plan across depth changes",async()=>{
 const T=await three(),region={outer:rect(0,0,30,20),holes:[rect(8,5,22,15)]};
 const analysisCache=new Map(),opts={bevelEnabled:true,bevelSize:4,bevelThickness:2,bevelSegments:4,centerlineBevel:true};
 const a=v2.solidGeometry(T,[region],16,{...opts,analysisCache});
 const entry=analysisCache.get(region),plan=entry?.plan;
 assert.ok(plan);
 const b=v2.solidGeometry(T,[region],24,{...opts,bevelThickness:3,analysisCache});
 assert.equal(entry.plan,plan,"depth/height change reuses the exact XY plan");
 const fresh=v2.solidGeometry(T,[region],24,{...opts,bevelThickness:3});
 const width=v2.solidGeometry(T,[region],24,{...opts,bevelSize:5,analysisCache});
 const freshWidth=v2.solidGeometry(T,[region],24,{...opts,bevelSize:5});
 try{
  assert.equal(analysisCache.get(region),entry);
  assert.notEqual(entry.plan,plan,"width change invalidates the XY plan");
  assert.equal(entry.plan.requested,5);
  assert.deepEqual(b.attributes.position.array,fresh.attributes.position.array);
  assert.deepEqual(b.attributes.normal.array,fresh.attributes.normal.array);
  assert.deepEqual(width.attributes.position.array,freshWidth.attributes.position.array);
  assert.deepEqual(width.attributes.normal.array,freshWidth.attributes.normal.array);
 }finally{for(const g of [a,b,fresh,width,freshWidth])g.dispose();}
});

test("V3 improves a skinny interior diagonal without changing the boundary",()=>{
 const points=[{x:0,y:0},{x:4,y:0},{x:4,y:1},{x:0,y:4}],faces=[[0,1,3],[1,2,3]];
 const out=v2.improveTriangles(points,faces);
 assert.ok(out.every(face=>face.includes(0)&&face.includes(2)));
 const edges=new Map();
 for(const f of out)for(let i=0;i<3;i++){const key=[f[i],f[(i+1)%3]].sort().join(":");edges.set(key,(edges.get(key)||0)+1);}
 assert.deepEqual([...edges].filter(([,n])=>n===1).map(([k])=>k).sort(),["0:1","0:3","1:2","2:3"]);
});
test("V3 complex holed front has coherent unit normals and no open edges",async()=>{
 const T=await three(),region={outer:[[0,0],[45,0],[45,10],[28,10],[28,34],[17,34],[17,10],[0,10]].map(([x,y])=>({x,y})),holes:[rect(3,2,12,7),rect(32,2,42,7)]};
 const g=v2.solidGeometry(T,[region],20,{bevelEnabled:true,bevelSize:4,bevelThickness:3,centerlineBevel:true});
 try{
  assert.ok(g.userData.bevelDiagnostics[0].centerlineBevel);
  const p=g.attributes.position,n=g.attributes.normal,seen=new Map(),edges=new Map(),v=i=>[p.getX(i),p.getY(i),p.getZ(i)].join(",");
  for(let i=0;i<p.count;i+=3)for(const [a,b] of [[i,i+1],[i+1,i+2],[i+2,i]]){const k=[v(a),v(b)].sort().join("|");edges.set(k,(edges.get(k)||0)+1);}
  assert.ok([...edges.values()].every(x=>x===2));
  for(const group of g.groups.filter(x=>x.materialIndex!==1))for(let i=group.start;i<group.start+group.count;i++){
   const a=[n.getX(i),n.getY(i),n.getZ(i)];assert.ok(Math.abs(Math.hypot(...a)-1)<1e-5);
   const k=v(i);if(seen.has(k))assert.ok(a.every((x,j)=>Math.abs(x-seen.get(k)[j])<1e-5),"shared surface normal");else seen.set(k,a);
  }
  assert.equal(g.boundingBox.min.z,-10);assert.equal(g.boundingBox.max.z,10);
 }finally{g.dispose();}
});

test("V5 independently sweeps closed cross sections through straight, branched and holed outlines",async()=>{
 const T=await three(),sweep=require("../engine/tokie-caption3d-sweep.js");
 const shapes=[
  {outer:rect(0,0,40,10),holes:[]},
  {outer:[[0,0],[45,0],[45,10],[28,10],[28,34],[17,34],[17,10],[0,10]].map(([x,y])=>({x,y})),holes:[rect(3,2,12,7),rect(32,2,42,7)]},
  {outer:rect(0,0,30,30),holes:[rect(9,9,21,21)]}
 ];
 for(const region of shapes){
  const rings=[region.outer,...region.holes.map(h=>h.slice().reverse())];
  const plan=sweep.plan(rings,3,4,8000);assert.ok(plan,"section plan");assert.ok(plan.quads>0&&plan.sections>2);
  const cache=new Map(),o={bevelEnabled:true,bevelSize:3,bevelThickness:2,bevelSegments:4,centerlineBevel:true,sweepBevel:true,analysisCache:cache};
  const g=v2.solidGeometry(T,[region],20,o),next=v2.solidGeometry(T,[region],24,o);
  try{
   const d=g.userData.bevelDiagnostics[0];assert.ok(d.sweepBevel,JSON.stringify(d));
   assert.equal(g.userData.caption3DVersion,5);assert.equal(cache.get(region).centerline,undefined,"no V3 evaluation");
   const p=g.attributes.position,n=g.attributes.normal,edges=new Map(),key=i=>[p.getX(i),p.getY(i),p.getZ(i)].join(",");
   for(let i=0;i<p.count;i+=3)for(const [a,b] of [[i,i+1],[i+1,i+2],[i+2,i]]){const k=[key(a),key(b)].sort().join("|");edges.set(k,(edges.get(k)||0)+1);}
   assert.ok([...edges.values()].every(x=>x===2),"watertight mesh");
   for(let i=0;i<n.count;i++)assert.ok(Math.abs(Math.hypot(n.getX(i),n.getY(i),n.getZ(i))-1)<1e-5);
   assert.equal(g.boundingBox.min.z,-10);assert.equal(g.boundingBox.max.z,10);assert.equal(next.boundingBox.max.z,12);
  }finally{g.dispose();next.dispose();}
 }
});

test("V5 uses joined octagonal prisms before generic sweep for exact T outlines",async()=>{
 const T=await three(),region={outer:[[0,0],[40,0],[40,10],[24,10],[24,32],[14,32],[14,10],[0,10]].map(([x,y])=>({x,y})),holes:[]};
 const cache=new Map(),o={bevelEnabled:true,bevelSize:3,bevelThickness:2,bevelSegments:4,centerlineBevel:true,sweepBevel:true,junctionGrid:false,analysisCache:cache};
 const g=v2.solidGeometry(T,[region],20,o),next=v2.solidGeometry(T,[region],24,o);
 try{
  assert.equal(g.userData.bevelDiagnostics[0].reason,"octagon-t-union-v5");
  assert.ok(g.userData.bevelDiagnostics[0].octagonJunction);
  assert.equal(cache.get(region).sweep,undefined);
  assert.equal(cache.get(region).centerline,undefined);
  const p=g.attributes.position,edges=new Map(),key=i=>[p.getX(i),p.getY(i),p.getZ(i)].join(",");
  for(let i=0;i<p.count;i+=3)for(const [a,b] of [[i,i+1],[i+1,i+2],[i+2,i]]){const k=[key(a),key(b)].sort().join("|");edges.set(k,(edges.get(k)||0)+1);}
  assert.ok([...edges.values()].every(n=>n===2));
  assert.equal(g.boundingBox.min.x,0);assert.equal(g.boundingBox.max.x,40);assert.equal(g.boundingBox.min.y,0);assert.equal(g.boundingBox.max.y,32);
  assert.equal(g.boundingBox.min.z,-10);assert.equal(g.boundingBox.max.z,10);assert.equal(next.boundingBox.max.z,12);
 }finally{g.dispose();next.dispose();}
});

test("V5.1 builds perpendicular local sections on independent horizontal and vertical branches",async()=>{
 const T=await three(),analyze=require("../engine/tokie-caption3d-centerline.js").analyze,local=require("../engine/tokie-caption3d-local-sweep.js");
 const outer=[[0,0],[40,0],[40,10],[25,10],[25,40],[15,40],[15,10],[0,10]].map(([x,y])=>new T.Vector2(x,y));
 const a=analyze([outer],{branches:true});assert.ok(a.paths.length>=3);
 const faces=T.ShapeUtils.triangulateShape(outer,[]),p=local.plan([outer],faces,a.paths,3,4,8000);assert.ok(p,"local plan");assert.ok(p.quads>0);
 assert.ok(Math.abs(p.area-700)<1e-6);
 assert.ok(p.localFrames.some(f=>Math.abs(f.tangent.x)>.95));assert.ok(p.localFrames.some(f=>Math.abs(f.tangent.y)>.95));
 for(const f of p.localFrames){
  const dx=f.end.x-f.start.x,dy=f.end.y-f.start.y;
  assert.ok(Math.abs(dx*f.tangent.x+dy*f.tangent.y)<1e-7);
 }
});
test("V5.1 diagonal stroke uses a local axis and produces a closed caption mesh",async()=>{
 const T=await three(),angle=.6,c=Math.cos(angle),s=Math.sin(angle),outer=rect(0,0,40,10).map(p=>({x:p.x*c-p.y*s,y:p.x*s+p.y*c})),region={outer,holes:[]};
 const cache=new Map(),o={bevelEnabled:true,bevelSize:3,bevelThickness:2,bevelSegments:4,centerlineBevel:true,sweepBevel:true,analysisCache:cache};
 const g=v2.solidGeometry(T,[region],20,o);
 try{
  const d=g.userData.bevelDiagnostics[0];assert.equal(d.reason,"local-tangent-sweep-v5",JSON.stringify(d));assert.ok(d.localSections>2);assert.ok(d.quads>0);
  const plan=cache.get(region).sweep;
  assert.ok(plan.localFrames.some(f=>Math.abs(f.tangent.x*c+f.tangent.y*s)>.98));
  const p=g.attributes.position,edges=new Map(),key=i=>[p.getX(i),p.getY(i),p.getZ(i)].join(",");
  for(let i=0;i<p.count;i+=3)for(const [a,b] of [[i,i+1],[i+1,i+2],[i+2,i]]){const k=[key(a),key(b)].sort().join("|");edges.set(k,(edges.get(k)||0)+1);}
  assert.ok([...edges.values()].every(n=>n===2));assert.equal(g.boundingBox.max.z,10);
 }finally{g.dispose();}
});

test("V5.2 grid junctions keep the outer boundary and close L, T and cross shapes",async()=>{
 const T=await three();
 const cases=[
  [[0,0],[40,0],[40,10],[10,10],[10,40],[0,40]],
  [[0,0],[40,0],[40,10],[25,10],[25,40],[15,40],[15,10],[0,10]],
  [[15,0],[25,0],[25,15],[40,15],[40,25],[25,25],[25,40],[15,40],[15,25],[0,25],[0,15],[15,15]]
 ];
 for(const coords of cases){
  const region={outer:coords.map(([x,y])=>({x,y})),holes:[]},cache=new Map();
  const o={bevelEnabled:true,bevelSize:3,bevelThickness:2,bevelSegments:4,centerlineBevel:true,sweepBevel:true,analysisCache:cache};
  const g=v2.solidGeometry(T,[region],20,o);
  try{
   const d=g.userData.bevelDiagnostics[0];assert.ok(d.gridPatches>0,JSON.stringify(d));assert.ok(d.localSections>0);
   const p=g.attributes.position,n=g.attributes.normal,edges=new Map(),key=i=>[p.getX(i),p.getY(i),p.getZ(i)].join(",");
   for(let i=0;i<p.count;i+=3)for(const [a,b] of [[i,i+1],[i+1,i+2],[i+2,i]]){const k=[key(a),key(b)].sort().join("|");edges.set(k,(edges.get(k)||0)+1);}
   assert.ok([...edges.values()].every(v=>v===2),"closed");
   for(let i=0;i<n.count;i++)assert.ok(Math.abs(Math.hypot(n.getX(i),n.getY(i),n.getZ(i))-1)<1e-5);
   assert.equal(g.boundingBox.min.z,-10);assert.equal(g.boundingBox.max.z,10);
   assert.ok(cache.get(region).sweep.patchVertices.size>0);
  }finally{g.dispose();}
 }
});

test("v0.37.2 section spacing changes frame density and invalidates the cached plan",async()=>{
 const T=await three(),region={outer:rect(0,0,80,12),holes:[]},cache=new Map();
 const opts={bevelEnabled:true,bevelSize:3,bevelThickness:2,bevelSegments:4,centerlineBevel:true,sweepBevel:true,analysisCache:cache};
 const a=v2.solidGeometry(T,[region],20,{...opts,sectionSpacing:1}),plan=cache.get(region).sweep;
 const b=v2.solidGeometry(T,[region],20,{...opts,sectionSpacing:4});
 try{
  const next=cache.get(region).sweep;
  assert.notEqual(next,plan);assert.ok(next.localFrames.length<plan.localFrames.length);
  assert.equal(b.userData.bevelDiagnostics[0].sectionSpacing,4);
  assert.ok(Math.abs(next.area-plan.area)<1e-5);
  assert.equal(b.boundingBox.max.z,10);
 }finally{a.dispose();b.dispose();}
});

 test("caption debug capture is opt-in and does not alter mesh topology",async()=>{
 const T=await three(),region={outer:rect(-30,-8,30,8),holes:[]},opts={bevelEnabled:true,bevelSize:3,bevelThickness:2,bevelSegments:4,centerlineBevel:true,sweepBevel:true};
 const normal=v2.solidGeometry(T,[region],20,opts),debug=v2.solidGeometry(T,[region],20,{...opts,captureDebug:true});
 try{assert.equal(normal.userData.captionDebug,undefined);assert.equal(debug.userData.captionDebug.length,1);assert.ok(debug.userData.captionDebug[0].rings.length);assert.deepEqual(debug.attributes.position.array,normal.attributes.position.array);assert.deepEqual(debug.attributes.normal.array,normal.attributes.normal.array);assert.ok(debug.userData.captionDebug[0].diagnostic);assert.doesNotThrow(()=>JSON.stringify(debug.userData.captionDebug));}finally{normal.dispose();debug.dispose();}
});

test("flat cap optimizer improves a constrained skinny diagonal without adding triangles",()=>{
 const p=[{x:0,y:0},{x:4,y:0},{x:4,y:1},{x:0,y:4}],seed=[[0,1,3],[1,2,3]],plan=v2.optimizeFlatCap([p],seed);
 assert.equal(plan.optimized,true);
 assert.equal(plan.faces.length,seed.length);
 assert.ok(plan.after.minQuality>plan.before.minQuality);
 assert.deepEqual(seed,[[0,1,3],[1,2,3]]);
});
test("flat cap removes redundant collinear points, preserves hole and closed extrusion",async()=>{
 const T=await three(),outer=[[0,0],[5,0],[10,0],[20,0],[20,10],[20,20],[10,20],[0,20],[0,10]].map(([x,y])=>({x,y}));
 const hole=[[4,4],[4,8],[4,12],[12,12],[12,4],[8,4]].map(([x,y])=>({x,y}));
 const g=v2.solidGeometry(T,[{outer,holes:[hole]}],16,{bevelEnabled:false,captureDebug:true});
 try{
  const d=g.userData.bevelDiagnostics[0],p=g.attributes.position,n=g.attributes.normal,edges=new Map(),v=i=>[p.getX(i),p.getY(i),p.getZ(i)].join(",");
  assert.equal(d.reason,"disabled");assert.ok(d.flatCap.collinearRemoved>=6);assert.equal(d.flatCap.optimized,true);
  assert.equal(g.boundingBox.min.z,-8);assert.equal(g.boundingBox.max.z,8);assert.equal(g.groups[1].count,48);
  assert.ok(d.flatCap.after.skinny<=d.flatCap.before.skinny);
  let area=0;
  for(let i=0;i<p.count;i+=3){
   for(const [a,b] of [[i,i+1],[i+1,i+2],[i+2,i]]){const k=[v(a),v(b)].sort().join("|");edges.set(k,(edges.get(k)||0)+1);}
   if(i<g.groups[0].count&&p.getZ(i)===8){area+=Math.abs((p.getX(i+1)-p.getX(i))*(p.getY(i+2)-p.getY(i))-(p.getY(i+1)-p.getY(i))*(p.getX(i+2)-p.getX(i)))/2;assert.equal(n.getZ(i),1);}
  }
  assert.equal(area,400-64);assert.ok([...edges.values()].every(x=>x===2));
  assert.equal(g.userData.captionDebug[0].triangles.length,d.flatCap.after.triangles);
 }finally{g.dispose();}
});

test("sparse flat boundary graph selects corners before triangulation, retaining bounds and holes",async()=>{
 const T=await three(),outer=[{x:0,y:0},...Array.from({length:39},(_,i)=>({x:i+1,y:(i%2?.12:.04)})),{x:40,y:0},{x:40,y:20},{x:0,y:20}],hole=rect(10,6,30,14);
 const region={outer,holes:[hole]},opts={bevelEnabled:false,captureDebug:true};
 const a=v2.solidGeometry(T,[region],16,{...opts,sparseFlat:false}),b=v2.solidGeometry(T,[region],16,opts);
 try{
  const d=b.userData.bevelDiagnostics[0].flatCap;
  assert.ok(d.sparseRemoved>0,JSON.stringify(d));
  assert.ok(b.attributes.position.count<a.attributes.position.count);
  assert.deepEqual(a.boundingBox.min.toArray(),b.boundingBox.min.toArray());
  assert.deepEqual(a.boundingBox.max.toArray(),b.boundingBox.max.toArray());
  const p=b.attributes.position,edges=new Map(),v=i=>[p.getX(i),p.getY(i),p.getZ(i)].join(",");
  for(let i=0;i<p.count;i+=3)for(const [u,w] of [[i,i+1],[i+1,i+2],[i+2,i]]){const k=[v(u),v(w)].sort().join("|");edges.set(k,(edges.get(k)||0)+1);}
  assert.ok([...edges.values()].every(n=>n===2));assert.equal(b.userData.captionDebug[0].rings.length,2);
  assert.equal(d.boundaryPoints,b.userData.captionDebug[0].rings.flat().length);
 }finally{a.dispose();b.dispose();}
});
test("sparse flat graph does not affect bevel-on geometry",async()=>{
 const T=await three(),region={outer:rect(0,0,40,20),holes:[]},opts={bevelEnabled:true,bevelSize:3,bevelThickness:2,bevelSegments:4,sweepBevel:true};
 const a=v2.solidGeometry(T,[region],16,{...opts,sparseFlat:false}),b=v2.solidGeometry(T,[region],16,opts);
 try{assert.deepEqual(a.attributes.position.array,b.attributes.position.array);assert.deepEqual(a.attributes.normal.array,b.attributes.normal.array);assert.equal(b.userData.bevelDiagnostics[0].flatCap,undefined);}finally{a.dispose();b.dispose();}
});

test("phase 1 common outline is immutable, preserves source winding and describes closed edges",()=>{
 const regions=[{outer:rect(0,0,20,20),holes:[rect(5,5,10,10)]}];
 const doc=v2.createOutlineDocument(regions,"canvas-raw-rdp");
 const graph=v2.describeOutline(doc);
 assert.equal(doc.schema,"tokie-caption-outline/1");
 assert.equal(doc.pointCount,8);assert.equal(doc.holeCount,1);
 assert.deepEqual(doc.regions,regions);
 assert.equal(graph.regions[0].outer.curves,null);
 assert.deepEqual(graph.regions[0].outer.segments.at(-1),{from:3,to:0,type:"sample-edge"});
 assert.equal(graph.regions[0].outer.corners.length,4);
 assert.equal(graph.regions[0].holes[0].role,"hole");
 regions[0].outer[0].x=99;assert.equal(doc.regions[0].outer[0].x,0);
 assert.ok(Object.isFrozen(doc.regions[0].outer[0]));
 assert.deepEqual(structuredClone(doc).regions,doc.regions);
});
test("phase 1 outline adapter preserves existing flat and bevel mesh buffers",async()=>{
 const T=await three(),regions=[{outer:rect(0,0,40,20),holes:[rect(8,6,15,14)]}];
 const doc=v2.createOutlineDocument(regions,"canvas");
 for(const opts of [{bevelEnabled:false},{bevelEnabled:true,bevelSize:3,bevelThickness:2,bevelSegments:4,sweepBevel:true}]){
  const a=v2.solidGeometry(T,regions,16,opts),b=v2.solidGeometry(T,doc,16,opts);
  try{assert.deepEqual(a.attributes.position.array,b.attributes.position.array);assert.deepEqual(a.attributes.normal.array,b.attributes.normal.array);assert.deepEqual(a.groups,b.groups);}
  finally{a.dispose();b.dispose();}
 }
});

test("phase 2 restores noisy straight chords with bounded error and preserves extrema",()=>{
 const ring=[{x:0,y:0},...Array.from({length:19},(_,i)=>({x:2*(i+1),y:i%2?.55:.03})),{x:40,y:0},{x:40,y:80},{x:0,y:80}];
 const plan=v2.restoreFlatLines(ring,.6);
 assert.ok(plan.ring.length<ring.length);assert.ok(plan.lines.length>0);
 assert.ok(plan.maxError<=.6+1e-10);
 for(const p of [ring[0],ring.at(-3),ring.at(-2),ring.at(-1)])assert.ok(plan.ring.includes(p));
 assert.ok(plan.lines.every(l=>l.removed>0&&l.maxError<=.6+1e-10));
});
test("phase 2 retains a pronounced notch and never adds vertices",()=>{
 const ring=[[0,0],[20,0],[20,15],[12,15],[12,12],[10,12],[10,15],[0,15]].map(([x,y])=>({x,y}));
 const plan=v2.restoreFlatLines(ring,.6);
 assert.deepEqual(plan.ring,ring);
});
test("phase 2 flat line graph lowers mesh size against phase 1 and retains a closed solid",async()=>{
 const T=await three(),outer=[{x:0,y:0},...Array.from({length:19},(_,i)=>({x:2*(i+1),y:i%2?.55:.03})),{x:40,y:0},{x:40,y:80},{x:0,y:80}],hole=rect(10,10,30,30);
 const region={outer,holes:[hole]},opts={bevelEnabled:false,captureDebug:true};
 const a=v2.solidGeometry(T,[region],16,{...opts,lineFit:false}),b=v2.solidGeometry(T,[region],16,opts);
 try{
  const d=b.userData.bevelDiagnostics[0].flatCap;
  assert.equal(d.lineFit,true,JSON.stringify(d));assert.ok(d.lineFitRemoved>0);
  assert.ok(b.attributes.position.count<a.attributes.position.count);
  assert.deepEqual(a.boundingBox.min.toArray(),b.boundingBox.min.toArray());assert.deepEqual(a.boundingBox.max.toArray(),b.boundingBox.max.toArray());
  const p=b.attributes.position,edges=new Map(),v=i=>[p.getX(i),p.getY(i),p.getZ(i)].join(",");
  for(let i=0;i<p.count;i+=3)for(const [u,w] of [[i,i+1],[i+1,i+2],[i+2,i]]){const k=[v(u),v(w)].sort().join("|");edges.set(k,(edges.get(k)||0)+1);}
  assert.ok([...edges.values()].every(n=>n===2));assert.equal(b.userData.captionDebug[0].rings.length,2);
  assert.ok(b.userData.captionDebug[0].restoredLines.length>0);
 }finally{a.dispose();b.dispose();}
});
test("phase 2 line fitting is disabled on bevel geometry",async()=>{
 const T=await three(),region={outer:rect(0,0,40,20),holes:[]},opts={bevelEnabled:true,bevelSize:3,bevelThickness:2,bevelSegments:4,sweepBevel:true};
 const a=v2.solidGeometry(T,[region],16,{...opts,lineFit:false}),b=v2.solidGeometry(T,[region],16,opts);
 try{assert.deepEqual(a.attributes.position.array,b.attributes.position.array);assert.deepEqual(a.attributes.normal.array,b.attributes.normal.array);}
 finally{a.dispose();b.dispose();}
});

test("phase 3 adaptively samples an ellipse with fewer points than phase 2",()=>{
 const ring=Array.from({length:160},(_,i)=>({x:60*Math.cos(i*2*Math.PI/160),y:15*Math.sin(i*2*Math.PI/160)}));
 const previous=v2.restoreFlatGraph([ring],v2.sparseFlatRings([ring])),next=v2.adaptiveCurveGraph([ring],previous);
 assert.equal(next.adaptiveCurves,true);assert.ok(next.rings[0].length<previous.rings[0].length);
 assert.ok(next.curveMaxError<=next.tolerance+1e-10);
 for(const axis of ["x","y"])for(const cmp of [Math.min,Math.max])assert.equal(cmp(...next.rings[0].map(p=>p[axis])),cmp(...ring.map(p=>p[axis])));
 assert.ok(next.rings[0].every(p=>ring.includes(p)));
 assert.ok(next.curveEdges.every(e=>e.maxError<=next.tolerance/(1+4*e.curvature)+1e-8||e.maxError<=next.tolerance+1e-8));
});
test("phase 3 keeps sharp notches and leaves bevel-on buffers unchanged",async()=>{
 const T=await three(),outer=[[0,0],[20,0],[20,15],[12,15],[12,12],[10,12],[10,15],[0,15]].map(([x,y])=>({x,y}));
 assert.deepEqual(v2.adaptiveFlatCurve(outer,.7).ring,outer);
 const region={outer:rect(0,0,40,20),holes:[]},opts={bevelEnabled:true,bevelSize:3,bevelThickness:2,bevelSegments:4,sweepBevel:true};
 const a=v2.solidGeometry(T,[region],16,{...opts,adaptiveCurves:false}),b=v2.solidGeometry(T,[region],16,opts);
 try{assert.deepEqual(a.attributes.position.array,b.attributes.position.array);assert.deepEqual(a.attributes.normal.array,b.attributes.normal.array);}
 finally{a.dispose();b.dispose();}
});
test("phase 3 flat mesh stays closed with a hole and exact extrusion depth",async()=>{
 const T=await three(),outer=Array.from({length:160},(_,i)=>({x:60*Math.cos(i*2*Math.PI/160),y:15*Math.sin(i*2*Math.PI/160)})),region={outer,holes:[rect(-4,-3,4,3)]};
 const a=v2.solidGeometry(T,[region],16,{bevelEnabled:false,adaptiveCurves:false}),b=v2.solidGeometry(T,[region],16,{bevelEnabled:false,captureDebug:true});
 try{
  assert.ok(b.attributes.position.count<=a.attributes.position.count);assert.equal(b.boundingBox.max.z-b.boundingBox.min.z,16);
  assert.equal(b.userData.captionDebug[0].rings.length,2);
  const p=b.attributes.position,edges=new Map(),v=i=>[p.getX(i),p.getY(i),p.getZ(i)].join(",");
  for(let i=0;i<p.count;i+=3)for(const [u,w] of [[i,i+1],[i+1,i+2],[i+2,i]]){const k=[v(u),v(w)].sort().join("|");edges.set(k,(edges.get(k)||0)+1);}
  assert.ok([...edges.values()].every(n=>n===2));
 }finally{a.dispose();b.dispose();}
});

test("phase 4 measured advances handle spaces, kerning and reject non-pair shaping",()=>{
 const chars=[..."A A"],glyphs=[{advance:600},{advance:250},{advance:600}],scale=.1;
 const measure=s=>({width:[...s].reduce((n,c)=>n+(c===" "?25:60),0)});
 assert.deepEqual(v2.layoutVectorRun(chars,glyphs,scale,measure),{positions:[0,600,850],total:1450});
 const pair=v2.layoutVectorRun([..."AV"],[{advance:600},{advance:600}],scale,s=>s.length===2?116:60);
 assert.deepEqual(pair,{positions:[0,560],total:1160});
 assert.equal(v2.layoutVectorRun([..."AVA"],[{advance:600},{advance:600},{advance:600}],scale,s=>s.length===3?150:s.length===2?116:60),null);
});
test("phase 4 TrueType reads safe XY composites and empty glyph metrics, rejects ambiguous placement",()=>{
 const sizes={head:54,maxp:6,loca:10,glyf:52,hhea:36,hmtx:16,cmap:44},tags=Object.keys(sizes),buffer=new ArrayBuffer(512),v=new DataView(buffer);
 const offsets={};let pos=12+16*tags.length;v.setUint32(0,0x10000);v.setUint16(4,tags.length);
 tags.forEach((tag,i)=>{const p=12+i*16;[...tag].forEach((c,j)=>v.setUint8(p+j,c.charCodeAt(0)));v.setUint32(p+8,pos);v.setUint32(p+12,sizes[tag]);offsets[tag]=pos;pos+=sizes[tag];});
 v.setUint16(offsets.head+18,1000);v.setUint16(offsets.maxp+4,4);v.setUint16(offsets.hhea+34,4);
 [0,0,17,26,26].forEach((q,i)=>v.setUint16(offsets.loca+i*2,q));
 [600,600,700,250].forEach((q,i)=>v.setUint16(offsets.hmtx+i*4,q));
 let p=offsets.glyf;v.setInt16(p,1);v.setUint16(p+10,3);for(let i=0;i<4;i++)v.setUint8(p+14+i,1);
 [0,400,0,-400,0,0,500,0].forEach((x,i)=>v.setInt16(p+18+2*i,x));
 p+=34;v.setInt16(p,-1);v.setUint16(p+10,3);v.setUint16(p+12,1);v.setInt16(p+14,100);v.setInt16(p+16,-50);
 const composite=p;
 p=offsets.cmap;v.setUint16(p+2,1);v.setUint16(p+4,3);v.setUint16(p+6,1);v.setUint32(p+8,12);p+=12;v.setUint16(p,4);v.setUint16(p+2,32);v.setUint16(p+6,4);
 v.setUint16(p+14,67);v.setUint16(p+16,65535);v.setUint16(p+20,65);v.setUint16(p+22,65535);v.setInt16(p+24,-64);v.setInt16(p+26,1);
 const font=v2.parseTrueType(buffer);
 assert.equal(font.glyph(66),null);
 assert.deepEqual(font.glyph(66,{composite:true}).rings[0].map(q=>[q.x,q.y]),[[100,-50],[500,-50],[500,450],[100,450]]);
 assert.equal(font.glyph(67),null);assert.deepEqual(font.glyph(67,{empty:true}),{rings:[],advance:250,units:1000});
 v.setUint16(composite+10,1);assert.equal(font.glyph(66,{composite:true}),null);
 v.setUint16(composite+10,3);v.setUint16(composite+12,2);assert.equal(font.glyph(66,{composite:true}),null);
});
