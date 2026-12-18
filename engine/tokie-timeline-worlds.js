/* Timeline world sections and per-item persistence. Scene evaluation stays unchanged. */
const TokieTimelineWorlds=(()=>{
"use strict";
const MAX_WORLDS=4;
function normalize(starts=[0],count){
 if(!Number.isInteger(count)||count<1||count>512||!Array.isArray(starts)||!starts.length||starts.length>count||starts[0]!==0||starts.some((n,i)=>!Number.isInteger(n)||n<0||n>=count||(i>0&&n<=starts[i-1])))throw Error("次元境界は0から始まる昇順のレイヤー番号で指定してください。");
 if(starts.length>MAX_WORLDS)throw Error("次元は最大4つ（W1〜W4）です。");
 return starts.slice();
}
function defaultLayout(){return {starts:[0,7,14,21],layerCount:28};}
function sections(starts,count){
 const a=normalize(starts,count);return a.map((start,i)=>({world:i+1,start,end:a[i+1]??count}));
}
// Insert tracks at section boundaries; remap every old absolute layer in one pass.
function insertTracks(starts,count,additions){
 const bounds=sections(starts,count),inserts=bounds.map(s=>({at:s.end,n:additions.get(s.world)||0}));
 if(inserts.some(x=>!Number.isInteger(x.n)||x.n<0)||count+inserts.reduce((n,x)=>n+x.n,0)>512)throw Error("レイヤー上限512");
 const remap=n=>n+inserts.reduce((sum,x)=>sum+(n>=x.at?x.n:0),0);
 return {starts:starts.map(remap),layerCount:count+inserts.reduce((n,x)=>n+x.n,0),remap};
}
function reserveTracks(starts,count,items,locked=()=>false){
 const occupied=new Set(items.flatMap(segments).map(p=>p.layer)),additions=new Map();let remaining=512-count;
 for(const s of sections(starts,count)){
  let last=s.start-1;
  for(let n=s.start;n<s.end;n++)if(occupied.has(n)||locked(n))last=n;
  const missing=Math.max(0,2-(s.end-1-last)),add=Math.min(remaining,missing);
  if(add){additions.set(s.world,add);remaining-=add;}
 }
 return insertTracks(starts,count,additions);
}
function sectionFor(starts,count,layer){return sections(starts,count).find(s=>layer>=s.start&&layer<s.end);}
// Layer placement is authoritative until world-aware editing/rendering is introduced.
function itemWorldId(starts,count,layer){
 if(!Number.isInteger(layer)||layer<0||layer>=count)throw Error("アイテムのレイヤー番号が不正です。");
 return sectionFor(starts,count,layer).world;
}
function validateItemWorld(item,starts,count){
 const expected=itemWorldId(starts,count,item.layer);
 if(Object.hasOwn(item,"worldId")&&(!Number.isInteger(item.worldId)||item.worldId<1||item.worldId>MAX_WORLDS||item.worldId!==expected))throw Error("アイテムの次元ID (worldId) がレイヤーの所属次元と一致しません。");
 return expected;
}
// Frame-local membership. A portal transition takes effect at its exact time.
function layerAt(item,at){
 let layer=item.layer;
 for(const m of item.worldMoves||[]){if(at<item.start+m.at)break;layer=m.layer;}
 return layer;
}
function frameIndex(items,starts,count,at,visible=()=>true){
 if(!Number.isFinite(at))throw Error("描画時刻が不正です。");
 const bounds=sections(starts,count),worldById=new Map(),layerById=new Map(),byWorld=new Map(bounds.map(s=>[s.world,[]])),active=new Map(bounds.map(s=>[s.world,[]])),activeById=new Map();
 for(const c of items){
  const layer=layerAt(c,at),section=bounds.find(s=>layer>=s.start&&layer<s.end);
  if(!section)throw Error("描画レイヤーが不正です。");
  const world=section.world;worldById.set(c.id,world);layerById.set(c.id,layer);byWorld.get(world).push(c);
  if(c.start<=at&&at<c.start+c.length&&visible(c,layer)){active.get(world).push(c);activeById.set(c.id,c);}
 }
 for(const rows of active.values())rows.sort((a,b)=>layerById.get(a.id)-layerById.get(b.id)||a.id-b.id);
 return {worldById,layerById,byWorld,active,activeById};
}
// Resolve only requested cameras; repeated worlds are deliberately blocked.
// Cache keys include the ancestry because cycle cutoffs depend on the path.
function screenFeed(index,screen,cameraId,ancestry=[]){
 const camera=index.activeById.get(cameraId);
 if(!camera||camera.kind!=="camera")return {reason:"カメラ未接続・範囲外"};
 const destination=index.worldById.get(screen.id),world=index.worldById.get(cameraId);
 if(world===destination)return {reason:"同一次元参照は未対応"};
 const path=ancestry.length?ancestry:[destination];
 if(path.includes(world))return {reason:"循環参照"};
 if(path.length>=MAX_WORLDS)return {reason:"参照深度上限"};
 return {camera,world,path:[...path,world],key:[...path,world,cameraId].join(":"),items:index.active.get(world)};
}
// Monotonic UV distortion, fixed endpoints and minimum derivative 0.2.
function screenWarpStrength(value=0){
 if(!Number.isInteger(value)||value< -80||value>80)throw Error("スクリーン歪曲は-80〜80の整数です。");
 return value;
}
function screenShape(value="rect"){
 if(value!=="rect"&&value!=="ellipse")throw Error("スクリーン形状はrectまたはellipseです。");
 return value;
}
const SCREEN_CURVE_STEPS=32,SCREEN_SPHERE_ROWS=16;
function screenCurveMode(value="cylinder"){
 if(!["cylinder","sphere","globe","globeInside"].includes(value))throw Error("スクリーン曲面はcylinder、sphere、globe、globeInsideのいずれかです。");
 return value;
}
function screenCurveAngle(value=0){
 if(!Number.isInteger(value)||value< -120||value>120)throw Error("スクリーン湾曲角は-120〜120度の整数です。");
 return value;
}
// Cylindrical surface: width is arc length, centre remains at the item origin.
// Rotate the local 3D point in the same X,Y,Z order as surfacePoint.
function screenCurvePoint(p,u,v,angle){
 const theta=screenCurveAngle(angle)*Math.PI/180,t=u-.5;
 const x=(theta?Math.sin(theta*t)/theta:t)*p.width*p.scale;
 const z=(theta?2*Math.sin(theta*t/2)**2/theta:0)*p.width*p.scale;
 const y=(v-.5)*p.height*p.scale;
 return rotateScreenPoint(p,x,y,z);
}
function rotateScreenPoint(p,x,y,z){
 const rx=(p.rx||0)%360*Math.PI/180,ry=(p.ry||0)%360*Math.PI/180,rz=(p.rz||0)%360*Math.PI/180;
 const y1=y*Math.cos(rx)-z*Math.sin(rx),z1=y*Math.sin(rx)+z*Math.cos(rx);
 const x2=x*Math.cos(ry)+z1*Math.sin(ry),z2=-x*Math.sin(ry)+z1*Math.cos(ry);
 return {x:p.x+x2*Math.cos(rz)-y1*Math.sin(rz),y:p.y+x2*Math.sin(rz)+y1*Math.cos(rz),z:p.z+z2};
}
// Radial exponential map onto a sphere. The diagonal is the full arc
// angle; the origin is tangent to the original plane. The signed radius
// controls concave/convex curvature without changing the UV orientation.
function screenSpherePoint(p,u,v,angle){
 const theta=screenCurveAngle(angle)*Math.PI/180;
 const x=(u-.5)*p.width,y=(v-.5)*p.height,diag=Math.hypot(p.width,p.height),r=Math.hypot(x,y);
 const a=theta*r/diag,s=a?Math.sin(a)/a:1;
 const z=theta?2*Math.sin(a/2)**2*diag/theta:0;
 return rotateScreenPoint(p,x*s*p.scale,y*s*p.scale,z*p.scale);
}
// Full sphere with equirectangular UVs. The smaller dimension is
// the diameter, the item origin is its centre, +Z faces the default camera.
// Snap the seam and poles to the same position exactly.
function screenGlobeRadius(p){return Math.min(p.width,p.height)*Math.abs(p.scale)/2;}
function screenGlobePoint(p,u,v){
 const r=screenGlobeRadius(p),lon=(u===1?0:u)*2*Math.PI-Math.PI,lat=(v-.5)*Math.PI;
 const c=v===0||v===1?0:Math.cos(lat);
 return rotateScreenPoint(p,r*c*Math.sin(lon),r*Math.sin(lat),r*c*Math.cos(lon));
}
function screenGlobeInteriorBasis(p,rig,viewPoint){
 if(rig.projection!=="perspective")throw Error("全球内面は透視カメラ専用です。");
 const radius=screenGlobeRadius(p),center=viewPoint(p,rig),c=[center.x,center.y,center.distance];
 const axes=[[.75,.5],[.5,1],[.5,.5]].map(([u,v])=>{
  const q=viewPoint(screenGlobePoint(p,u,v),rig);
  return [(q.x-c[0])/radius,(q.y-c[1])/radius,(q.distance-c[2])/radius];
 });
 const distance=Math.hypot(...c),margin=radius-distance;
 if(!Number.isFinite(radius)||radius<=0||!Number.isFinite(distance)||margin<=Math.max(radius*1e-8,1e-8))throw Error("全球内面のカメラは球体内部に配置してください。");
 if(axes.some(a=>a.some(x=>!Number.isFinite(x))||Math.abs(Math.hypot(...a)-1)>1e-5))throw Error("全球内面の座標精度上限");
 return {radius,center:c,axes,margin};
}
// Unnormalised camera ray (x,y,1); the intersection parameter is
// camera depth, not radial distance. Use the stable positive root.
function screenGlobeInteriorUV(b,x,y,near,far){
 const [cx,cy,cz]=b.center,A=x*x+y*y+1,B=x*cx+y*cy+cz,K=b.margin*(b.radius+Math.hypot(cx,cy,cz)),D=Math.sqrt(B*B+A*K);
 const t=B>=0?(B+D)/A:K/(D-B);
 if(t<near||t>far||!Number.isFinite(t))return null;
 const X=(t*x-cx)/b.radius,Y=(t*y-cy)/b.radius,Z=(t-cz)/b.radius;
 const ax=b.axes[0],ay=b.axes[1],az=b.axes[2];
 const lx=X*ax[0]+Y*ax[1]+Z*ax[2],ly=X*ay[0]+Y*ay[1]+Z*ay[2],lz=X*az[0]+Y*az[1]+Z*az[2];
 // Same physical UV orientation as the exterior; the inside view is
 // naturally reversed. At the seam the texture wraps horizontally.
 return {u:((Math.atan2(lx,lz)/(2*Math.PI)+.5)%1+1)%1,v:Math.asin(Math.max(-1,Math.min(1,ly)))/Math.PI+.5};
}
function screenGlobeInteriorRasterPlan(pw,ph,tw,th,rig,b,density=1){
 const focal=ph/(2*Math.tan(rig.fov*Math.PI/360))*rig.zoom/100;
 const slope2=(pw*pw+ph*ph)/(4*focal*focal);
 // For visible rays, depth >= margin/sqrt(1+slope2). The projection
 // derivative norm is <= focal*sqrt(1+slope2)/depth. Bound both
 // full angular UV derivatives, including off-centre cameras.
 const factor=focal*Math.max(tw/pw,th/ph)*(1+slope2)*b.radius/b.margin;
 const scale=Math.max(2*Math.PI*factor/pw,Math.PI*factor/ph);
 const width=pw*scale,height=ph*scale;
 return screenRasterPlan(pw,ph,[{x:0,y:0,w:1},{x:width,y:0,w:1},{x:width,y:height,w:1},{x:0,y:height,w:1}],1,4096,16777216,density);
}
function screenGlobeClip(center,radius,near,far){
 if(![center,radius,near,far].every(Number.isFinite)||radius<0||near<=0||far<=near)throw Error("全球スクリーンの投影範囲が不正です。");
 if(center+radius<near||center-radius>far)return "outside";
 if(center-radius<near||center+radius>far)throw Error("全球スクリーンの内部・近遠クリップは未対応です。");
 return "visible";
}
// For a nonplanar quad the renderer uses two planar triangles. In
// homogeneous output coordinates the derivative numerator is affine on
// each triangle, so its norm is bounded by its three vertex values.
function screenSphereRasterPlan(pw,ph,point,minDepth=1,density=1){
 if(![pw,ph,minDepth,density].every(Number.isFinite)||pw<=0||ph<=0||minDepth<=0||density<1)throw Error("球面解像度計算の入力が不正です。");
 const cols=SCREEN_CURVE_STEPS,rows=SCREEN_SPHERE_ROWS;
 const grid=Array.from({length:rows+1},(_,j)=>Array.from({length:cols+1},(_,i)=>point(i/cols,j/rows)));
 if(grid.some(row=>row.some(p=>!p||![p.x,p.y,p.w].every(Number.isFinite))))throw Error("球面投影座標が不正です。");
 let scale=0;
 function tri(vertices,u0,u1,v0,v1){
  const depth=Math.max(minDepth,Math.min(...vertices.map(p=>p.w)));
  const bound=(a,b,step)=>Math.max(...vertices.map(p=>Math.hypot((b.x-a.x)*p.w-p.x*(b.w-a.w),(b.y-a.y)*p.w-p.y*(b.w-a.w))))/depth/depth*step;
  scale=Math.max(scale,bound(u0,u1,cols)/pw,bound(v0,v1,rows)/ph);
 }
 for(let j=0;j<rows;j++)for(let i=0;i<cols;i++){
  const a=grid[j][i],b=grid[j][i+1],c=grid[j+1][i+1],d=grid[j+1][i];
  tri([a,b,c],a,b,b,c);tri([a,c,d],d,c,a,d);
 }
 const width=Math.max(1,pw*scale),height=Math.max(1,ph*scale);
 return screenRasterPlan(pw,ph,[{x:0,y:0,w:1},{x:width,y:0,w:1},{x:width,y:height,w:1},{x:0,y:height,w:1}],1,4096,16777216,density);
}
// Each strip is planar. Bound the projected UV derivative over each strip
// of the SAME tessellation used by the compositor, not the four outer corners.
function screenCurveRasterPlan(pw,ph,point,minDepth=1,density=1){
 let height=1;
 for(let i=0;i<SCREEN_CURVE_STEPS;i++){
  const a=i/SCREEN_CURVE_STEPS,b=(i+1)/SCREEN_CURVE_STEPS;
  const strip=screenRasterPlan(pw/SCREEN_CURVE_STEPS,ph,[point(a,0),point(b,0),point(b,1),point(a,1)],minDepth,4096,16777216,density);
  height=Math.max(height,strip.requiredHeight);
 }
 const width=pw/ph*height;
 return screenRasterPlan(pw,ph,[{x:0,y:0,w:1},{x:width,y:0,w:1},{x:width,y:height,w:1},{x:0,y:height,w:1}]);
}
// Inverse UV map on an inscribed normalized disk; outside it is identity.
function screenRadialMap(fish=0,twist=0){
 const k=screenWarpStrength(fish)/200,a=screenWarpStrength(twist)*Math.PI/180;
 return (u,v)=>{
  const x=2*u-1,y=2*v-1,r=Math.hypot(x,y);
  if(r>=1||r===0||(!k&&!a))return {u,v};
  const fall=(1-r)**2,s=1+k*fall,angle=a*fall,c=Math.cos(angle),d=Math.sin(angle);
  return {u:.5+.5*s*(x*c-y*d),v:.5+.5*s*(x*d+y*c)};
 };
}
// Conservative forward stretch of the inverse map: radial derivative
// >= 1-|k|; twist shear <= |a|/2. Convert normalized UV to pixel aspect.
function screenWarpDensity(v,pw,ph){
 const xy=1+Math.max(Math.abs(v.warpX??0),Math.abs(v.warpY??0))/100;
 const fish=Math.abs(v.fish??0)/200,a=Math.abs(v.twist??0)*Math.PI/180;
 return xy*(fish||a?Math.max(pw/ph,ph/pw)*(1+a/2)/(1-fish):1);
}
// A key carries the strengths; time follows clip source seconds
// (including trim offset). Keys are strictly ordered; no hidden sorting.
function screenKeys(keys=[]){
 if(!Array.isArray(keys)||keys.length>256)throw Error("スクリーンキーは最大256件の配列です。");
 let previous=-1;
 return keys.map(k=>{
  if(!k||typeof k!=="object"||Array.isArray(k)||Object.keys(k).some(s=>!["time","warpX","warpY","curveAngle","fish","twist","ease"].includes(s))||
    !["time","warpX","warpY","curveAngle"].every(s=>Object.hasOwn(k,s))||!Number.isFinite(k.time)||k.time<0||k.time>86400||k.time<=previous||
    !["linear","smooth","hold"].includes(k.ease??"linear")||k.ease===null)throw Error("スクリーンキーの時刻・値・補間が不正です。");
  const time=k.time;previous=time;
  const fish=screenWarpStrength(Object.hasOwn(k,"fish")?k.fish:0),twist=screenWarpStrength(Object.hasOwn(k,"twist")?k.twist:0);
  return {time,warpX:screenWarpStrength(k.warpX),warpY:screenWarpStrength(k.warpY),curveAngle:screenCurveAngle(k.curveAngle),...(fish?{fish}:{}),...(twist?{twist}:{}),ease:k.ease??"linear"};
 });
}
function screenSample(settings,time){
 if(!Number.isFinite(time))throw Error("スクリーン評価時刻が不正です。");
 const {keys=[],...base}=settings;
 if(!keys.length)return base;
 const fields=["warpX","warpY","curveAngle","fish","twist"];
 const initial={time:0,warpX:base.warpX??0,warpY:base.warpY??0,curveAngle:base.curveAngle??0,fish:base.fish??0,twist:base.twist??0,ease:"linear"};
 let a=initial,b=null;
 for(const key of keys){if(key.time<=time)a=key;else{b=key;break;}}
 let ratio=b&&b.time>a.time?Math.max(0,Math.min(1,(time-a.time)/(b.time-a.time))):0;
 if(a.ease==="smooth")ratio=ratio*ratio*(3-2*ratio);
 if(a.ease==="hold")ratio=0;
 const result={...base};
 for(const field of fields){
  const from=a[field]??0,to=b?(b[field]??0):from,value=Math.round(from+(to-from)*ratio)||0;
  if(value)result[field]=value;else delete result[field];
 }
 return result;
}
function screenWarpU(u,strength=0){
 const s=screenWarpStrength(strength)/100;
 if(!Number.isFinite(u)||u<0||u>1)throw Error("スクリーンUVが不正です。");
 return u===0||u===1?u:u-s*Math.sin(2*Math.PI*u)/(2*Math.PI);
}
function screenRasterPlan(projectWidth,projectHeight,corners,minDepth=1,maxEdge=4096,maxPixels=16777216,density=1){
 if(![projectWidth,projectHeight,minDepth,maxEdge,maxPixels,density].every(Number.isFinite)||density<1||projectWidth<=0||projectHeight<=0||minDepth<=0||
    !Number.isSafeInteger(maxEdge)||!Number.isSafeInteger(maxPixels)||maxEdge<1||maxPixels<1||
    !Array.isArray(corners)||corners.length!==4||corners.some(p=>!p||![p.x,p.y,p.w].every(Number.isFinite)))throw Error("スクリーン解像度計算の入力が不正です。");
 // Corners are homogeneous OUTPUT pixel coordinates, ordered TL,TR,BR,BL.
 // For a planar perspective projection, the numerator of each UV derivative
 // is affine in the opposite UV coordinate. Bound its norm at both endpoints,
 // then divide by the smallest visible squared depth. Orthographic uses w=1.
 const depth=Math.max(minDepth,Math.min(...corners.map(p=>p.w))),[a,b,c,d]=corners;
 const edge=(p,q)=>Math.hypot(q.x*p.w-p.x*q.w,q.y*p.w-p.y*q.w)/(depth*depth);
 const du=Math.max(edge(a,b),edge(d,c)),dv=Math.max(edge(a,d),edge(b,c));
 const scale=Math.max(du/projectWidth,dv/projectHeight)*density;
 const requiredWidth=Math.max(1,Math.ceil(projectWidth*scale-1e-8)),requiredHeight=Math.max(1,Math.ceil(projectHeight*scale-1e-8));
 if(!Number.isSafeInteger(requiredWidth)||!Number.isSafeInteger(requiredHeight))throw Error("スクリーンの必要解像度が計算上限を超えました。");
 const edgeLimit=Math.min(maxEdge,maxPixels);
 const ratio=Math.min(1,edgeLimit/requiredWidth,edgeLimit/requiredHeight,Math.sqrt(maxPixels/requiredWidth/requiredHeight));
 let width=Math.max(1,Math.floor(requiredWidth*ratio)),height=Math.max(1,Math.floor(requiredHeight*ratio));
 if(width*height>maxPixels){if(width>=height)width=Math.max(1,Math.floor(maxPixels/height));else height=Math.max(1,Math.floor(maxPixels/width));}
 return {width,height,requiredWidth,requiredHeight,limited:width<requiredWidth||height<requiredHeight};
}
function screenRasterCrop(raster,corners,viewport,maxEdge=4096,maxPixels=16777216,allowCull=false){
 // Only positive, axis-aligned, constant-depth projections are admitted.
 // Preserve uncropped sampling density; pad by two source pixels.
 if(!viewport||![viewport.x,viewport.y,viewport.w,viewport.h].every(Number.isFinite)||viewport.w<=0||viewport.h<=0)return raster;
 if(!Array.isArray(corners)||corners.length!==4||corners.some(p=>!p||![p.x,p.y,p.w].every(Number.isFinite)||p.w<=0))return raster;
 const a=corners[0];
 if(corners.some(p=>Math.abs(p.w-a.w)>Math.abs(a.w)*1e-9))return raster;
 const [tl,tr,br,bl]=corners.map(p=>({x:p.x/p.w,y:p.y/p.w}));
 const dx=tr.x-tl.x,dy=bl.y-tl.y,eps=1e-7*Math.max(1,Math.abs(dx),Math.abs(dy));
 if(dx<=eps||dy<=eps||Math.abs(tr.y-tl.y)>eps||Math.abs(bl.x-tl.x)>eps||Math.abs(br.x-tr.x)>eps||Math.abs(br.y-bl.y)>eps)return raster;
 const left=Math.max(tl.x,viewport.x),top=Math.max(tl.y,viewport.y),right=Math.min(br.x,viewport.x+viewport.w),bottom=Math.min(br.y,viewport.y+viewport.h);
 // Cull only separated rectangles, keeping a two-output-pixel safety margin.
 // The caller opts in only when projection and effects cannot extend the plane.
 if(right<=left||bottom<=top){
  if(allowCull&&(br.x<viewport.x-2||tl.x>viewport.x+viewport.w+2||br.y<viewport.y-2||tl.y>viewport.y+viewport.h+2))return {...raster,width:1,height:1,limited:false,outside:true};
  return raster;
 }
 const fw=raster.requiredWidth,fh=raster.requiredHeight;
 const x=Math.max(0,Math.floor((left-tl.x)/dx*fw)-2),y=Math.max(0,Math.floor((top-tl.y)/dy*fh)-2);
 const x1=Math.min(fw,Math.ceil((right-tl.x)/dx*fw)+2),y1=Math.min(fh,Math.ceil((bottom-tl.y)/dy*fh)+2);
 const width=x1-x,height=y1-y;
 if(width===fw&&height===fh||width<1||height<1||width>maxEdge||height>maxEdge||width*height>maxPixels)return raster;
 return {...raster,width,height,limited:false,crop:{x,y,width,height,fullWidth:fw,fullHeight:fh}};
}
// Portal placement events reference the original item, never duplicate it.
function segments(item){
 const out=[];let at=0,layer=item.layer;
 for(const m of item.worldMoves||[]){out.push({id:item.id,start:item.start+at,length:m.at-at,layer});at=m.at;layer=m.layer;}
 out.push({id:item.id,start:item.start+at,length:item.length-at,layer});return out;
}
function validateMoves(item,starts,count){
 if(item.worldMoves===undefined)return [];
 const moves=item.worldMoves;if(!Array.isArray(moves)||!moves.length||moves.length>128||item.groupPath?.length)throw Error("次元分割情報が不正です。");
 let at=0,world=itemWorldId(starts,count,item.layer);
 return moves.map(m=>{
  if(!m||typeof m!=="object"||Array.isArray(m)||Object.keys(m).sort().join(",")!=="at,layer,worldId"||typeof m.at!=="number"||!Number.isFinite(m.at)||m.at<=at+1e-8||m.at>=item.length-1e-8)throw Error("次元分割時刻が不正です。");
  const next=itemWorldId(starts,count,m.layer);
  if(m.worldId!==next||next===world)throw Error("次元分割の移動先が不正です。");
  at=m.at;world=next;return {at:m.at,layer:m.layer,worldId:next};
 });
}
function overlap(a,b){return a.layer===b.layer&&Math.min(a.start+a.length,b.start+b.length)-Math.max(a.start,b.start)>1e-7;}
function validateProjectMoves(items,starts,count){
 const tracks=new Map();
 for(const c of items){validateMoves(c,starts,count);for(const p of segments(c)){if(!tracks.has(p.layer))tracks.set(p.layer,[]);tracks.get(p.layer).push({...p,portal:!!c.worldMoves?.length});}}
 for(const track of tracks.values()){let end=-Infinity,portalEnd=-Infinity;track.sort((a,b)=>a.start-b.start);for(const p of track){if((p.portal?end:portalEnd)>p.start+1e-7)throw Error("次元分割区間が他のアイテムと重なっています。");end=Math.max(end,p.start+p.length);if(p.portal)portalEnd=Math.max(portalEnd,p.start+p.length);}}
}
// Discrete W editing relocates the entire unsplit item without altering its time or transform.
function planWorldAssignment(items,item,starts,count,targetWorld,locked=()=>false){
 const target=sections(starts,count).find(s=>s.world===targetWorld);
 if(!target||!Number.isInteger(targetWorld)||item.worldMoves?.length||item.groupPath?.length||locked(item.layer))throw Error("このアイテムのWは変更できません。");
 if(itemWorldId(starts,count,item.layer)===targetWorld)return {layer:item.layer,insert:null};
 const others=items.filter(c=>c.id!==item.id).flatMap(segments);
 for(let layer=target.start;layer<target.end;layer++){
  if(!locked(layer)&&!others.some(b=>overlap({...item,layer},b)))return {layer,insert:null};
 }
 if(count>=512)throw Error("移動先次元に空きレイヤーがありません（最大512）。");
 return {layer:target.end,insert:insertTracks(starts,count,new Map([[targetWorld,1]]))};
}
function planMove(items,item,starts,count,time,targetWorld,locked=()=>false){
 const bounds=sections(starts,count),target=bounds.find(s=>s.world===targetWorld),moves=validateMoves(item,starts,count),last=moves.at(-1),at=time-item.start;
 if(!target||target.world===(last?.worldId??itemWorldId(starts,count,item.layer)))throw Error("別の既存次元を選択してください。");
 if(!Number.isFinite(at)||at<=(last?.at??0)+1e-8||at>=item.length-1e-8||moves.length>=128)throw Error("最後の次元区間の内部で分割してください。");
 const others=items.filter(c=>c.id!==item.id).flatMap(segments),end=item.start+item.length;let layer=target.start;
 for(;layer<target.end;layer++){if(!locked(layer)&&!others.some(b=>overlap({layer,start:time,length:end-time},b)))break;}
 let nextCount=count;if(layer===target.end){if(target.end!==count||count>=512)throw Error("移動先次元に空きレイヤーがありません。時間は変更しません。");nextCount++;}
 const next=[...moves,{at,layer,worldId:targetWorld}];
 validateMoves({...item,worldMoves:next},starts,nextCount);validateProjectMoves(items.map(c=>c.id===item.id?{...c,worldMoves:next}:c),starts,nextCount);
 return {worldMoves:next,layer,layerCount:nextCount,time};
}
function append(starts,count,tracks){
 if(!Number.isInteger(tracks)||tracks<1||count+tracks>512)throw Error("追加後のレイヤー数は512以下にしてください。");
 const current=normalize(starts,count);
 if(current.length>=MAX_WORLDS)throw Error("次元は最大4つ（W1〜W4）です。");
 return {starts:[...current,count],layerCount:count+tracks};
}
function command(value,count){
 if(!value||typeof value!=="object"||Array.isArray(value)||Object.keys(value).some(k=>!["starts","layerCount"].includes(k))||!Object.hasOwn(value,"starts"))throw Error("次元設定が不正です。");
 const next=value.layerCount===undefined?count:value.layerCount;
 if(!Number.isInteger(next)||next<count||next>512)throw Error("既存のレイヤー数は減らせません（最大512）。");
 return {starts:normalize(value.starts,next),layerCount:next};
}
// Timeline-only light effects. Distance u=0 is the transition, u=1 is the far end.
function portalGlow(u){const tail=Math.exp(-4.8);return (Math.exp(-4.8*Math.max(0,Math.min(1,u)))-tail)/(1-tail);}
const PORTAL_PARTICLE_COUNT=12;
function portalParticle(seconds,index,seed=0,direction=1){
 const lifetime=1.15+(index%5)*.14;
 const phase=((seconds/lifetime+index*.61803398875+seed*.137)%1+1)%1;
 // Blue traverses the very same path in reverse, from the boundary into its clip.
 const pathPhase=direction<0?1-phase:phase;
 const distance=Math.pow(1-pathPhase,1.25);
 // Fixed, evenly spaced vertical lanes; each sine stays inside its own lane.
 const lane=(index+.5)/PORTAL_PARTICLE_COUNT;
 const wave=Math.sin(pathPhase*Math.PI*(3+index%3)+index*2.399963+seed)*(.38/PORTAL_PARTICLE_COUNT);
 const alpha=Math.min(1,phase*8,(1-phase)*10)*(.48+.52*(1-distance));
 return {distance,lane,wave,alpha,radius:.65+(index%4)*.23};
}
function portalColor(direction){
 return direction<0?{glow:[94,220,255],particle:[224,250,255]}:{glow:[255,106,142],particle:[255,224,232]};
}
function portalLightSpan(width,height){return Math.max(0,Math.min(width,96,Math.max(36,height*2)));}
function paintPortalLights(ctx,width,height,entries,seconds){
 ctx.clearRect(0,0,width,height);
 for(const {x,y,w,h,direction,seed} of entries){
  const span=portalLightSpan(w,h);if(span<=0||h<=0)continue;
  const edge=direction<0?x:x+w,sign=direction<0?1:-1,palette=portalColor(direction);
  const rgba=(rgb,a)=>"rgba("+rgb.join(",")+","+a+")";
  ctx.save();ctx.beginPath();ctx.rect(x,y,w,h);ctx.clip();
  const grad=ctx.createLinearGradient(edge,y,edge+sign*span,y);
  for(let i=0;i<=16;i++){const u=i/16;grad.addColorStop(u,rgba(palette.glow,.66*portalGlow(u)));}
  ctx.fillStyle=grad;ctx.fillRect(Math.min(edge,edge+sign*span),y,span,h);
  // Pink is absorbed; cyan is emitted. All particles keep their own vertical lane.
  // Each lifetime wraps with zero alpha at both ends; never draw outside the clip.
  for(let i=0;i<PORTAL_PARTICLE_COUNT;i++){
   const p=portalParticle(seconds,i,seed,direction),px=edge+sign*span*p.distance,py=y+h*(p.lane+p.wave),r=p.radius;
   const halo=ctx.createRadialGradient(px,py,0,px,py,r*3.2);
   halo.addColorStop(0,rgba(palette.glow,.75*p.alpha));halo.addColorStop(.35,rgba(palette.glow,.32*p.alpha));halo.addColorStop(1,rgba(palette.glow,0));
   ctx.fillStyle=halo;ctx.fillRect(px-r*3.2,py-r*3.2,r*6.4,r*6.4);
   ctx.fillStyle=rgba(palette.particle,p.alpha);ctx.beginPath();ctx.arc(px,py,r,0,Math.PI*2);ctx.fill();
  }
  ctx.restore();
 }
}
function closestLayer(rows,origin,delta){
 const start=rows.find(r=>r.layer===origin);
 if(!start||!Number.isFinite(delta))return origin;
 const target=start.center+delta;
 return rows.reduce((best,r)=>Math.abs(r.center-target)<Math.abs(best.center-target)?r:best,start).layer;
}
return Object.freeze({MAX_WORLDS,defaultLayout,insertTracks,reserveTracks,normalize,sections,sectionFor,itemWorldId,validateItemWorld,layerAt,frameIndex,screenFeed,screenWarpStrength,screenShape,SCREEN_CURVE_STEPS,SCREEN_SPHERE_ROWS,screenCurveMode,screenCurveAngle,screenCurvePoint,screenSpherePoint,screenGlobeRadius,screenGlobePoint,screenGlobeInteriorBasis,screenGlobeInteriorUV,screenGlobeInteriorRasterPlan,screenGlobeClip,screenCurveRasterPlan,screenSphereRasterPlan,screenKeys,screenSample,screenRadialMap,screenWarpDensity,screenWarpU,screenRasterPlan,screenRasterCrop,segments,validateMoves,validateProjectMoves,planWorldAssignment,planMove,append,command,portalGlow,portalParticle,portalColor,portalLightSpan,paintPortalLights,closestLayer});
})();
if(typeof module!=="undefined"&&module.exports)module.exports=TokieTimelineWorlds;
