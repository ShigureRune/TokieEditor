/* Glyph-shaped ground with upright, instanced 3D trees. */
(function(root,factory){const api=factory();if(typeof module==="object"&&module.exports)module.exports=api;else root.TokieCaptionForest=api;})(globalThis,()=>{
 "use strict";
 function random(seed){let s=seed>>>0;return ()=>{s=(Math.imul(s,1664525)+1013904223)>>>0;return s/4294967296;};}
 function create(T,mask,width,height,size,settings={}){
  const terrainEngine=typeof module==="object"&&module.exports?require("./tokie-terrain.js"):globalThis.TokieTerrain;
  const root=new T.Group(), tilt=.95, ground=new T.Group();root.add(ground);root.rotation.x=-tilt;root.position.y=-size*.10;
  const groundHeight=height*1.15, w=mask.width,h=mask.height;
  const input=mask.getContext("2d").getImageData(0,0,w,h).data;
  const paint=document.createElement("canvas");paint.width=w;paint.height=h;
  const ctx=paint.getContext("2d"),pixels=ctx.createImageData(w,h),rnd=random(197);
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
   const i=(y*w+x)*4,patch=Math.sin(x*.047+Math.sin(y*.06)*2)*Math.cos(y*.041),v=patch*12+(rnd()-.5)*13;
   pixels.data[i]=settings.captionTerrain?255:Math.max(0,69+v);pixels.data[i+1]=settings.captionTerrain?255:Math.max(0,112+v);pixels.data[i+2]=settings.captionTerrain?255:Math.max(0,47+v*.6);pixels.data[i+3]=input[i+3];
  }
  ctx.putImageData(pixels,0,0);
  const texture=new T.CanvasTexture(paint);texture.colorSpace=T.SRGBColorSpace;
  function terrainOptions(p){return {seed:p.captionForestSeed??17,terrainSea:p.captionTerrainSea??50,terrainMount:p.captionTerrainMount??60,terrainDetail:p.captionTerrainDetail??50,terrainPlants:p.captionForest?(p.captionForestDensity??60):0};}
  function makeTerrain(p,t){
   const data=terrainEngine.mesh(terrainOptions(p),t,40),g=new T.BufferGeometry();
   for(let i=0;i<data.positions.length;i+=3){data.positions[i]*=width;data.positions[i+1]*=groundHeight;data.positions[i+2]*=width;}
   g.setIndex(data.indices);g.setAttribute("position",new T.Float32BufferAttribute(data.positions,3));
   g.setAttribute("color",new T.Float32BufferAttribute(data.colors,3));g.setAttribute("uv",new T.Float32BufferAttribute(data.uv,2));g.computeVertexNormals();return g;
  }
  let terrainGeometry=settings.captionTerrain?makeTerrain(settings,0):new T.PlaneGeometry(width,groundHeight);
  const terrainMaterial=new T.MeshStandardMaterial({map:texture,alphaTest:.4,vertexColors:!!settings.captionTerrain,side:T.DoubleSide,roughness:1});
  const terrain=new T.Mesh(terrainGeometry,terrainMaterial);ground.add(terrain);
  const trunk=new T.CylinderGeometry(.065,.11,1,6),crown=new T.ConeGeometry(1,1,7),round=new T.IcosahedronGeometry(1,0);
  const mats=[0x704728,0x367333,0x55933c,0x286438].map(color=>new T.MeshStandardMaterial({color,roughness:1,flatShading:true}));
  let batches=[],trees=[],key="",disposed=false;
  function rebuild(p){
   const next=JSON.stringify([p.captionForestSeed??17,p.captionForestDensity??60,p.captionTerrain,p.captionTerrainSea,p.captionTerrainMount,p.captionTerrainDetail,p.captionForest]);if(next===key)return;
   for(const b of batches){ground.remove(b.mesh);b.mesh.dispose();}batches=[];trees=[];
   const rand=random(p.captionForestSeed??17),count=p.captionForest===false?0:Math.round(8+(p.captionForestDensity??60)*.55),parts=new Map();
   if(p.captionTerrain){
    const options=terrainOptions(p);
    for(const plant of terrainEngine.plants(options,(u,v)=>input[(Math.min(h-1,Math.floor((1-v)*h))*w+Math.min(w-1,Math.floor(u*w)))*4+3]>=230)){
     const z=size*plant.size*3,tree={x:(plant.u-.5)*width,y:(plant.v-.5)*groundHeight,z:plant.z*width,phase:rand()*6.28,matrix:new T.Matrix4()};
     trees.push(tree);const leaf=mats[1+Math.floor(rand()*3)];
     part(tree,trunk,mats[0],[0,z*.28,0],[z,z*.56,z]);
     for(let j=0;j<3;j++)part(tree,crown,leaf,[0,z*(.48+j*.18),0],[z*(.30-j*.055),z*.56,z*(.30-j*.055)]);
    }
   }
   function part(tree,geometry,material,position,scale){
    const obj=new T.Object3D();obj.position.set(...position);obj.scale.set(...scale);obj.updateMatrix();
    const k=geometry.uuid+material.uuid;if(!parts.has(k))parts.set(k,{geometry,material,items:[]});
    parts.get(k).items.push({tree,local:obj.matrix.clone()});
   }
   for(let i=0;!p.captionTerrain&&i<count*12&&trees.length<count;i++){
    const u=rand(),v=rand(),ix=Math.min(w-1,Math.floor(u*w)),iy=Math.min(h-1,Math.floor(v*h));
    if(input[(iy*w+ix)*4+3]<230)continue;
    const x=(u-.5)*width,y=(.5-v)*groundHeight;
    if(trees.some(t=>(t.x-x)**2+(t.y-y)**2<(size*.065)**2))continue;
    const tree={x,y,phase:rand()*6.28,matrix:new T.Matrix4()};
    trees.push(tree);
    const z=size*(.07+rand()*.13),leaf=mats[1+Math.floor(rand()*3)];
    // Tree coordinates are Z-up on the glyph's ground plane.
    part(tree,trunk,mats[0],[0,z*.28,0],[z,z*.56,z]);
    if(rand()<.72)for(let j=0;j<3;j++)part(tree,crown,leaf,[0,z*(.48+j*.18),0],[z*(.30-j*.055),z*.56,z*(.30-j*.055)]);
    else part(tree,round,leaf,[0,z*.76,0],[z*.38,z*.44,z*.38]);
   }
   // The primitive geometries use Y as their vertical axis.
   for(const b of parts.values()){
    const mesh=new T.InstancedMesh(b.geometry,b.material,b.items.length);mesh.frustumCulled=false;ground.add(mesh);
    batches.push({...b,mesh});
   }
   key=next;
  }
  const rot=new T.Matrix4().makeRotationX(Math.PI/2),m=new T.Matrix4(),base=new T.Matrix4();
  function updateTime(time,p=settings){
   if(disposed)return;
   if(p.captionTerrain){
    const next=makeTerrain(p,time*(p.captionForestSpeed??1));terrain.geometry.dispose();terrain.geometry=terrainGeometry=next;
   }
   rebuild(p);
   const t=time*(p.captionForestSpeed??1);
   for(const tree of trees){
    base.makeRotationZ(.025*Math.sin(t*1.7+tree.phase));
    tree.matrix.makeTranslation(tree.x,tree.y,tree.z||0).multiply(base).multiply(rot);
   }
   for(const b of batches){b.items.forEach(({tree,local},i)=>{m.multiplyMatrices(tree.matrix,local);b.mesh.setMatrixAt(i,m);});b.mesh.instanceMatrix.needsUpdate=true;}
  }
  updateTime(0,settings);
  function dispose(){if(disposed)return;disposed=true;for(const b of batches)b.mesh.dispose();for(const g of [terrainGeometry,trunk,crown,round])g.dispose();for(const mat of [...mats,terrainMaterial])mat.dispose();texture.dispose();paint.width=paint.height=1;}
  return {model:root,updateTime,dispose};
 }
 return Object.freeze({random,create});
});
