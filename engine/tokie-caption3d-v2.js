/* Caption3D V2 phase 1: explicit solid mesh, no texture-dependent silhouette. */
(function(root){
"use strict";
function signedArea(ring){
 let a=0;for(let i=0,j=ring.length-1;i<ring.length;j=i++)a+=ring[j].x*ring[i].y-ring[i].x*ring[j].y;return a/2;
}
function solidGeometry(T,regions,depth){
 if(!T?.ShapeUtils||!T?.BufferGeometry||!Number.isFinite(depth)||depth<=0||depth>256)throw Error("3D字幕V2: 不正な押し出し深さ");
 if(!Array.isArray(regions)||!regions.length)throw Error("3D字幕V2: 輪郭がありません");
 const caps=[],walls=[],z=depth/2;
 function ringOf(points,ccw){
  if(!Array.isArray(points)||points.length<3)throw Error("3D字幕V2: 不正な輪郭");
  const ring=[];
  for(const p of points){
   if(!Number.isFinite(p.x)||!Number.isFinite(p.y))throw Error("3D字幕V2: 不正な座標");
   const prev=ring.at(-1);if(!prev||prev.x!==p.x||prev.y!==p.y)ring.push(new T.Vector2(p.x,p.y));
  }
  if(ring.length>1&&ring[0].equals(ring.at(-1)))ring.pop();
  const a=signedArea(ring);if(ring.length<3||Math.abs(a)<1e-9)throw Error("3D字幕V2: 退化した輪郭");
  if((a>0)!==ccw)ring.reverse();return ring;
 }
 const put=(out,p,h)=>out.push(p.x,p.y,h);
 for(const region of regions){
  const outer=ringOf(region.outer,true),holes=(region.holes||[]).map(h=>ringOf(h,false)),rings=[outer,...holes],points=rings.flat();
  const expected=rings.reduce((sum,r)=>sum+signedArea(r),0);if(expected<=0)throw Error("3D字幕V2: 穴の面積が不正です");
  let actual=0;
  for(const face of T.ShapeUtils.triangulateShape(outer,holes)){
   let [a,b,c]=face.map(i=>points[i]);const cross=(b.x-a.x)*(c.y-a.y)-(b.y-a.y)*(c.x-a.x);
   if(Math.abs(cross)<1e-12)continue;actual+=Math.abs(cross)/2;
   if(cross<0)[b,c]=[c,b];
   put(caps,a,z);put(caps,b,z);put(caps,c,z);
   put(caps,c,-z);put(caps,b,-z);put(caps,a,-z);
  }
  if(Math.abs(actual-expected)>Math.max(1e-6,expected*1e-5))throw Error("3D字幕V2: 面の三角形分割に失敗");
  for(const ring of rings)for(let i=0;i<ring.length;i++){
   const a=ring[i],b=ring[(i+1)%ring.length];
   // With material on the left, the right-hand normal is outward, including hole walls.
   put(walls,a,-z);put(walls,b,-z);put(walls,b,z);
   put(walls,a,-z);put(walls,b,z);put(walls,a,z);
  }
 }
 const g=new T.BufferGeometry(),positions=new Float32Array(caps.length+walls.length);positions.set(caps);positions.set(walls,caps.length);
 g.setAttribute("position",new T.BufferAttribute(positions,3));g.addGroup(0,caps.length/3,0);g.addGroup(caps.length/3,walls.length/3,1);
 g.computeVertexNormals();g.computeBoundingBox();g.computeBoundingSphere();
 g.userData.caption3DVersion=2;g.userData.extrusionDepth=depth;
 return g;
}
function regionsFromMask(contours,loops,width,height,scale,offsetX=0,offsetY=0){
 if(!Number.isFinite(scale)||scale<=0)throw Error("3D字幕V2: 不正な輪郭スケール");
 const rows=contours.nestLoops(loops);
 const points=row=>row.points.map(p=>({x:(p.x-width/2)/scale+offsetX,y:(height/2-p.y)/scale+offsetY}));
 return rows.filter(row=>row.depth%2===0).map(row=>({outer:points(row),holes:rows.filter(h=>h.parent===row&&h.depth===row.depth+1).map(points)}));
}
async function load(T,spec,options,layout,contours){
 const canvas=document.createElement("canvas"),ctx=canvas.getContext("2d",{willReadFrequently:true});
 if(!ctx)throw Error("3D字幕V2: Canvasを作成できません");
 const scale=Math.min(3,4096/Math.max(layout.width,layout.height),Math.sqrt(3500000/(layout.width*layout.height)));
 canvas.width=Math.max(2,Math.floor(layout.width*scale));canvas.height=Math.max(2,Math.floor(layout.height*scale));
 const s=Math.min(canvas.width/layout.width,canvas.height/layout.height),anchor=spec.anchor||[50,50],offsetX=(.5-anchor[0]/100)*layout.width,offsetY=(anchor[1]/100-.5)*layout.height;
 ctx.setTransform(s,0,0,s,(canvas.width-layout.width*s)/2,(canvas.height-layout.height*s)/2);
 ctx.font=spec.font;ctx.textAlign="center";ctx.textBaseline="alphabetic";ctx.fillStyle="#fff";ctx.fillText(spec.text,layout.x,layout.y);
 const loops=contours.traceAlpha(ctx.getImageData(0,0,canvas.width,canvas.height).data,canvas.width,canvas.height,{threshold:96,tolerance:.25,minArea:.5});
 const regions=regionsFromMask(contours,loops,canvas.width,canvas.height,s,offsetX,offsetY);
 canvas.width=canvas.height=1;
 const make=depth=>solidGeometry(T,regions,depth);
 const geometry=make(options.extrusionDepth);
 const materials=[new T.MeshBasicMaterial({color:0xffffff,side:T.FrontSide,toneMapped:false}),new T.MeshBasicMaterial({color:0x9ba3af,side:T.FrontSide,toneMapped:false})];
 const model=new T.Mesh(geometry,materials);model.frustumCulled=false;
 return {T,model,projectSized3D:true,contourCount:loops.length,holeCount:regions.reduce((sum,r)=>sum+r.holes.length,0),
  updatePBR(){},updateTime(){},updateGeometry(next){if(next.extrusionDepth===model.geometry.userData.extrusionDepth)return;const replacement=make(next.extrusionDepth),old=model.geometry;model.geometry=replacement;old.dispose();},
  dispose(){model.geometry.dispose();for(const m of materials)m.dispose();}
 };
}
const api=Object.freeze({solidGeometry,regionsFromMask,load});
if(typeof module==="object"&&module.exports)module.exports=api;else root.TokieCaption3DV2=api;
})(globalThis);
