/* Browser-font raster outlines converted to editable Three.js extrusion shapes. */
(function(root){
"use strict";
const MAX_WIDTH=4096,MAX_HEIGHT=4096,MAX_PIXELS=4_194_304,MAX_SEGMENTS=180_000;
function validMask(data,width,height){
 if(!data||!Number.isInteger(width)||!Number.isInteger(height)||width<2||height<2||width>MAX_WIDTH||height>MAX_HEIGHT||width*height>MAX_PIXELS)throw Error("3D字幕マスクの寸法が上限を超えています。");
 if(data.length!==width*height&&data.length!==width*height*4)throw Error("3D字幕マスクの画素数が不正です。");
}
function area(points){let total=0;for(let i=0,j=points.length-1;i<points.length;j=i++)total+=points[j].x*points[i].y-points[i].x*points[j].y;return total/2;}
function pointKey(p){return Math.round(p.x*1000)+","+Math.round(p.y*1000);}
function simplify(points,tolerance){
 if(points.length<=4||tolerance<=0)return points;
 let result=points,changed=true,passes=0,tol2=tolerance*tolerance;
 while(changed&&result.length>4&&passes++<8){
  changed=false;const next=[];
  for(let i=0;i<result.length;i++){
   const a=result[(i+result.length-1)%result.length],b=result[i],c=result[(i+1)%result.length];
   const dx=c.x-a.x,dy=c.y-a.y,len=dx*dx+dy*dy;
   const t=len?Math.max(0,Math.min(1,((b.x-a.x)*dx+(b.y-a.y)*dy)/len)):0;
   const ex=b.x-(a.x+t*dx),ey=b.y-(a.y+t*dy);
   if(ex*ex+ey*ey<=tol2){changed=true;continue;}
   next.push(b);
  }
  if(next.length>=3)result=next;else break;
 }
 return result;
}
function traceAlpha(data,width,height,options={}){
 validMask(data,width,height);
 const threshold=options.threshold??96,tolerance=options.tolerance??0.35,minArea=options.minArea??1;
 if(!Number.isFinite(threshold)||threshold<1||threshold>254||!Number.isFinite(tolerance)||tolerance<0||tolerance>4||!Number.isFinite(minArea)||minArea<0)throw Error("3D字幕輪郭の設定が不正です。");
 const rgba=data.length===width*height*4,alpha=(x,y)=>data[rgba?(y*width+x)*4+3:y*width+x];
 const segments=[],p=(x,y)=>({x,y});
 function cross(a,b,x1,y1,x2,y2){
  const den=b-a,t=Math.abs(den)<1e-9?.5:Math.max(0,Math.min(1,(threshold-a)/den));
  return p(x1+(x2-x1)*t,y1+(y2-y1)*t);
 }
 const cases={
  1:[["top","left"]],2:[["top","right"]],3:[["left","right"]],4:[["right","bottom"]],
  5:[["top","left"],["right","bottom"]],6:[["top","bottom"]],7:[["left","bottom"]],8:[["bottom","left"]],
  9:[["top","bottom"]],10:[["top","right"],["bottom","left"]],11:[["right","bottom"]],
  12:[["left","right"]],13:[["top","right"]],14:[["top","left"]]
 };
 for(let y=0;y<height-1;y++)for(let x=0;x<width-1;x++){
  const tl=alpha(x,y),tr=alpha(x+1,y),br=alpha(x+1,y+1),bl=alpha(x,y+1);
  const mask=(tl>=threshold?1:0)|(tr>=threshold?2:0)|(br>=threshold?4:0)|(bl>=threshold?8:0),pairs=cases[mask];if(!pairs)continue;
  const edges={top:()=>cross(tl,tr,x,y,x+1,y),right:()=>cross(tr,br,x+1,y,x+1,y+1),bottom:()=>cross(bl,br,x,y+1,x+1,y+1),left:()=>cross(tl,bl,x,y,x,y+1)};
  for(const [a,b] of pairs){segments.push([edges[a](),edges[b]()]);if(segments.length>MAX_SEGMENTS)throw Error("3D字幕の輪郭点数が上限を超えています。");}
 }
 const adjacency=new Map(),pointByKey=new Map(),used=new Uint8Array(segments.length);
 segments.forEach((seg,i)=>seg.forEach(point=>{const key=pointKey(point);pointByKey.set(key,point);if(!adjacency.has(key))adjacency.set(key,[]);adjacency.get(key).push(i);}));
 const loops=[];
 for(let first=0;first<segments.length;first++){
  if(used[first])continue;
  const [start,end]=segments[first],startKey=pointKey(start);let currentKey=pointKey(end),edge=first,points=[start],closed=false;
  used[edge]=1;
  for(let steps=0;steps<=segments.length;steps++){
   if(currentKey===startKey){closed=true;break;}
   points.push(pointByKey.get(currentKey));
   const next=(adjacency.get(currentKey)||[]).find(i=>!used[i]);if(next===undefined)break;
   used[next]=1;const segment=segments[next],nextKey=pointKey(segment[0])===currentKey?pointKey(segment[1]):pointKey(segment[0]);
   edge=next;currentKey=nextKey;
  }
  if(!closed||points.length<3)continue;
  const clean=simplify(points,tolerance),signed=area(clean);
  if(clean.length>=3&&Math.abs(signed)>=minArea)loops.push({points:clean,area:signed});
 }
 return loops;
}
function pointInPolygon(point,points){
 let inside=false;
 for(let i=0,j=points.length-1;i<points.length;j=i++){
  const a=points[i],b=points[j];if((a.y>point.y)!==(b.y>point.y)&&point.x<(b.x-a.x)*(point.y-a.y)/(b.y-a.y)+a.x)inside=!inside;
 }
 return inside;
}
function interiorPoint(loop){
 const pts=loop.points,a=pts[0],b=pts[1],dx=b.x-a.x,dy=b.y-a.y,len=Math.hypot(dx,dy)||1,sign=Math.sign(loop.area)||1;
 return {x:(a.x+b.x)/2-sign*dy/len*.35,y:(a.y+b.y)/2+sign*dx/len*.35};
}
function nestLoops(loops){
 const rows=loops.map((loop,index)=>({index,points:loop.points,area:loop.area??area(loop.points),abs:Math.abs(loop.area??area(loop.points)),inside:interiorPoint(loop),parent:null,depth:0})).sort((a,b)=>b.abs-a.abs);
 for(let i=0;i<rows.length;i++){
  const row=rows[i];let parent=null;
  for(let j=0;j<i;j++){const candidate=rows[j];if(candidate.abs>row.abs&&pointInPolygon(row.inside,candidate.points)&&(!parent||candidate.abs<parent.abs))parent=candidate;}
  row.parent=parent;row.depth=parent?parent.depth+1:0;
 }
 return rows;
}
function shapesFromLoops(THREE,loops,width,height,scale=1,offsetX=0,offsetY=0){
 if(!THREE?.Shape||!THREE?.Path||!Number.isFinite(scale)||scale<=0)throw Error("3D字幕の形状生成器が不正です。");
 const rows=nestLoops(loops),shapes=[];
 function addPath(path,points){
  points.forEach((v,i)=>{const x=(v.x-width/2)/scale+offsetX,y=(height/2-v.y)/scale+offsetY;if(i===0)path.moveTo(x,y);else path.lineTo(x,y);});path.closePath();
 }
 for(const row of rows){
  if(row.depth%2)continue;
  const shape=new THREE.Shape();addPath(shape,row.points);
  for(const hole of rows)if(hole.parent===row&&hole.depth===row.depth+1){const path=new THREE.Path();addPath(path,hole.points);shape.holes.push(path);}
  shapes.push(shape);
 }
 return shapes;
}
function setUvFromXY(THREE,geometry,width,height,scale=1,offsetX=0,offsetY=0){
 const position=geometry.getAttribute("position"),uv=new Float32Array(position.count*2);
 for(let i=0;i<position.count;i++){
  const x=position.getX(i)-offsetX,y=position.getY(i)-offsetY;
  uv[i*2]=Math.max(0,Math.min(1,(x*scale+width/2)/width));
  // CanvasTexture uses flipY=true; world +Y must sample the top of the canvas.
   uv[i*2+1]=Math.max(0,Math.min(1,(y*scale+height/2)/height));
 }
 geometry.setAttribute("uv",new THREE.BufferAttribute(uv,2));
}
const api=Object.freeze({traceAlpha,area,nestLoops,shapesFromLoops,setUvFromXY,limits:Object.freeze({width:MAX_WIDTH,height:MAX_HEIGHT,pixels:MAX_PIXELS,segments:MAX_SEGMENTS})});
if(typeof module==="object"&&module.exports)module.exports=api;else root.Tokie3DText=api;
})(globalThis);
