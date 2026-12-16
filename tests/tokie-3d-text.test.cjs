const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path");
const {pathToFileURL}=require("node:url");
const text=require("../engine/tokie-3d-text.js"),materials=require("../engine/tokie-materials.js");

function mask(size,inside){const data=new Uint8Array(size*size);for(let y=0;y<size;y++)for(let x=0;x<size;x++)if(inside(x,y))data[y*size+x]=255;return data;}

test("alpha contours preserve glyph holes and separate islands",()=>{
 const donut=mask(24,(x,y)=>x>=2&&x<=20&&y>=2&&y<=20&&!(x>=7&&x<=15&&y>=7&&y<=15));
 const loops=text.traceAlpha(donut,24,24,{minArea:0}),nested=text.nestLoops(loops);
 assert.equal(loops.length,2);assert.deepEqual(nested.map(row=>row.depth).sort(),[0,1]);
 const islands=mask(24,(x,y)=>x>=2&&x<=6&&y>=2&&y<=6||x>=15&&x<=20&&y>=15&&y<=20);
 assert.equal(text.traceAlpha(islands,24,24,{minArea:0}).length,2);
});

test("contour limits reject oversized masks and malformed tracing options",()=>{
 assert.throws(()=>text.traceAlpha(new Uint8Array(4),5000,2),/上限/);
 assert.throws(()=>text.traceAlpha(new Uint8Array(4),2,2,{tolerance:5}),/不正/);
 assert.throws(()=>text.traceAlpha(new Uint8Array(3),2,2),/画素数/);
});

test("contours become centered Three.js shapes with explicit holes and UVs",()=>{
 class Path{constructor(){this.points=[];}moveTo(x,y){this.points.push([x,y]);}lineTo(x,y){this.points.push([x,y]);}closePath(){this.closed=true;}}
 class Shape extends Path{constructor(){super();this.holes=[];}}
 const T={Shape,Path},loops=text.traceAlpha(mask(24,(x,y)=>x>=2&&x<=20&&y>=2&&y<=20&&!(x>=7&&x<=15&&y>=7&&y<=15)),24,24,{minArea:0});
 const shapes=text.shapesFromLoops(T,loops,24,24,2,3,-4);
 assert.equal(shapes.length,1);assert.equal(shapes[0].holes.length,1);assert.ok(shapes[0].closed);assert.ok(shapes[0].points.every(([x,y])=>Number.isFinite(x)&&Number.isFinite(y)));
 let uv=null;const geometry={getAttribute:()=>({count:2,getX:i=>i?5:-5,getY:i=>i?5:-5}),setAttribute:(name,value)=>{if(name==="uv")uv=value;}};
 text.setUvFromXY({BufferAttribute:class{constructor(array,size){this.array=array;this.itemSize=size;}}},geometry,20,20,2);
 assert.deepEqual([...uv.array],[0,0,1,1]);
 // A noncentral anchor must translate the mesh without shifting its texture.
 const shifted={getAttribute:()=>({count:3,getX:i=>[-2,3,8][i],getY:i=>[-9,-4,1][i]}),setAttribute:(name,value)=>{uv=value;}};
 text.setUvFromXY({BufferAttribute:class{constructor(array,size){this.array=array;this.itemSize=size;}}},shifted,20,20,2,3,-4);
 assert.deepEqual([...uv.array],[0,0,.5,.5,1,1]);
});

test("3D material presets enable bevelled meshes and validate geometry controls",()=>{
 for(const key of ["gold","silver","platinum","chrome","diamond","ruby","sapphire","emerald","amethyst","crystal","rainbowCrystal","glass3d","ice","neon","hologram","opal","pearl"]){
  const preset=materials.preset(key);assert.equal(preset.text3D,true,key);assert.equal(preset.bevelEnabled,true,key);assert.ok(preset.bevelSegments>=1,key);
 }
 assert.equal(materials.normalize({text3D:true,bevelSize:8,bevelSegments:7}).bevelSize,8);
 assert.equal(materials.normalize({opacity:35,textureStyle:"gradient",gradientStart:"#123456",normalMapStrength:40,roughnessMapStrength:60,outline1Width:5,outline2Color:"#abcdef",outerGlowStrength:45,innerGlowStrength:20,innerShadowStrength:25,shadowStrength:20}).opacity,35);
 assert.equal(materials.appearance({opacity:50,transmission:20},[0,0,0]).opacity,.4);
 assert.throws(()=>materials.normalize({opacity:101}));
 assert.throws(()=>materials.normalize({outline1Width:33}));
 assert.throws(()=>materials.normalize({bevelSize:33}));assert.throws(()=>materials.normalize({textureStyle:"noise"}));
 assert.equal(materials.commandValue("bevelSegments","5"),5);
 assert.equal(materials.commandValue("opacity","42"),42);
 const html=fs.readFileSync(path.join(__dirname,"../index.html"),"utf8"),preview=fs.readFileSync(path.join(__dirname,"../engine/tokie-model-preview.js"),"utf8");
 const appVersion=html.match(/<title>時描 v(\d+\.\d+\.\d+) \| Timeline<\/title>/)[1];
 assert.ok(html.includes('engine/tokie-3d-text.js?rev='+appVersion+'-pbrtext-inset1'));
 assert.ok(html.includes('kind:"caption3d"'));
 assert.ok(preview.includes('row.kind==="caption3d"?await loadCaption3D'));
 for(const marker of ["new T.ExtrudeGeometry","bevelSegments","caption3DGeometry",'text3D&&Object.keys(c.workspaceEffects||{}).every(k=>["meshShatter","blink","visualChain","blur","color","shadow","glow","outline","attached","burn","minecraftGlint"].includes(k))'])assert.ok(html.includes(marker)||preview.includes(marker),marker);
});

test("real Three.js extrusion creates rounded bevel geometry and separate material groups",async()=>{
 globalThis.Tokie3DText=text;
 const preview=require("../engine/tokie-model-preview.js");
 const threePath=path.resolve(__dirname,"../engine/vendor/three-r170/build/three.module.min.js");
 const THREE=await import(pathToFileURL(threePath).href);
 const size=32,ring=mask(size,(x,y)=>x>=3&&x<=28&&y>=3&&y<=28&&!(x>=11&&x<=20&&y>=11&&y<=20));
 const loops=text.traceAlpha(ring,size,size,{minArea:0}),shape={offsetX:13,offsetY:-7};
 const options={extrusionDepth:12,bevelEnabled:true,bevelSize:2,bevelThickness:1.5,bevelSegments:4};
 const beveled=preview.caption3DGeometry(THREE,loops,size,size,1,shape,options);
 const flat=preview.caption3DGeometry(THREE,loops,size,size,1,shape,{...options,bevelEnabled:false});
 try{
  const counts=new Map(beveled.groups.map(group=>[group.materialIndex,group.count]));
  assert.ok(beveled.index,"beveled normals should be shared for smooth corner shading");
  for(const g of [beveled,flat]){
   const position=g.getAttribute("position"),uv=g.getAttribute("uv");
   for(let i=0;i<position.count;i++){
    const u=Math.max(0,Math.min(1,(position.getX(i)-shape.offsetX+size/2)/size));
    const v=Math.max(0,Math.min(1,(position.getY(i)-shape.offsetY+size/2)/size));
    assert.ok(Math.abs(uv.getX(i)-u)<1e-6&&Math.abs(uv.getY(i)-v)<1e-6,"UV must follow translated geometry with upright canvas orientation");
   }
  }
  assert.ok((counts.get(0)||0)>0,"front faces have their own material group");
  assert.ok((counts.get(1)||0)>0,"extruded sides have their own material group");
  assert.ok((counts.get(2)||0)>0,"bevel faces have their own material group");
  assert.equal(beveled.groups.reduce((sum,group)=>sum+group.count,0),beveled.index.count);
  assert.ok(beveled.index.count>flat.attributes.position.count,"bevel adds actual mesh surface geometry");
  assert.ok(beveled.boundingBox.max.z-beveled.boundingBox.min.z>=options.extrusionDepth);
  assert.equal(flat.index,null,"unbeveled text stays sharp and does not weld normals");
 }finally{beveled.dispose();flat.dispose();}
});

test("inset bevel preserves the original XY silhouette and protects thin glyphs",async()=>{
 globalThis.Tokie3DText=text;
 const preview=require("../engine/tokie-model-preview.js");
 const THREE=await import(pathToFileURL(path.resolve(__dirname,"../engine/vendor/three-r170/build/three.module.min.js")).href);
 const size=48,opts={extrusionDepth:16,bevelEnabled:true,bevelSize:3,bevelThickness:2,bevelSegments:4};
 for(const inside of [(x,y)=>x>=4&&x<=40&&y>=4&&y<=40&&!(x>=12&&x<=32&&y>=12&&y<=32),(x,y)=>x>=4&&x<=40&&y>=4&&y<=40&&(x<=6||x>=38||y<=6||y>=38),(x,y)=>x>=4&&x<=40&&y>=4&&y<=40&&(x<=6||y<=6||y>=38||x>=38&&y>=24)]){
  const loops=text.traceAlpha(mask(size,inside),size,size,{minArea:0});
  const flat=preview.caption3DGeometry(THREE,loops,size,size,1,{}, {...opts,bevelEnabled:false});
  const beveled=preview.caption3DGeometry(THREE,loops,size,size,1,{},opts);
  try{
   for(const axis of ["x","y"]){
    assert.ok(Math.abs(flat.boundingBox.min[axis]-beveled.boundingBox.min[axis])<1e-4);
    assert.ok(Math.abs(flat.boundingBox.max[axis]-beveled.boundingBox.max[axis])<1e-4);
   }
   assert.ok([...beveled.attributes.position.array].every(Number.isFinite));
   assert.ok([...beveled.attributes.normal.array].every(Number.isFinite));
   assert.ok(beveled.boundingBox.max.z>=opts.extrusionDepth/2);
  }finally{flat.dispose();beveled.dispose();}
 }
});
