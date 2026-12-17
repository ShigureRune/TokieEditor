/* Timeline world sections and per-item persistence. Scene evaluation stays unchanged. */
const TokieTimelineWorlds=(()=>{
"use strict";
const MAX_WORLDS=4;
function normalize(starts=[0],count){
 if(!Number.isInteger(count)||count<1||count>512||!Array.isArray(starts)||!starts.length||starts.length>count||starts[0]!==0||starts.some((n,i)=>!Number.isInteger(n)||n<0||n>=count||(i>0&&n<=starts[i-1])))throw Error("次元境界は0から始まる昇順のレイヤー番号で指定してください。");
 if(starts.length>MAX_WORLDS)throw Error("次元は最大4つ（W1〜W4）です。");
 return starts.slice();
}
function sections(starts,count){return normalize(starts,count).map((start,i,a)=>({world:i+1,start,end:a[i+1]??count}));}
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
// Zero-thickness semicircle in the YZ plane. Every vertex has the same X.
function portalMesh(x,y,r){
 if(![x,y,r].every(Number.isFinite)||r<=0)throw Error("ポータル形状の設定が不正です。");
 const center=[x,y,0],arc=Array.from({length:49},(_,i)=>{
  if(i===0)return [x,y-r,0];if(i===48)return [x,y+r,0];
  const a=Math.PI*i/48;return [x,y-r*Math.cos(a),r*Math.sin(a)];
 });
 const face=[],rim=[];
 const inner=arc.map(([a,b,z])=>[a,y+(b-y)*Math.max(0,1-1.25/r),z*Math.max(0,1-1.25/r)]);
 for(let i=0;i<48;i++){face.push(center,arc[i],arc[i+1]);rim.push(arc[i],arc[i+1],inner[i],inner[i],arc[i+1],inner[i+1]);}
 const particles=[[-.45,.35],[.22,.72],[.55,.31],[-.05,.85]].map(([v,z])=>[x,y+v*r,z*r]);
 return {arc,face,rim,diameter:[arc[0],arc[48]],particles};
}
// CPU counterpart of the GPU homogeneous projection, solely for the invisible hit region/tests.
function projectPortalPoint([x,y,z],width,height,distance){
 const k=1-z/distance;
 return [width/2+(x-width/2)/k,height/2+(y-height/2)/k];
}
function portalColor(direction){
 return direction<0?{face:[94,220,255],edge:[184,241,255],glow:[59,184,255],particle:[224,250,255]}:{face:[255,106,142],edge:[255,179,196],glow:[255,79,122],particle:[255,224,232]};
}
// One WebGL context and batched draw calls for all visible portal planes.
function createPortalRenderer(canvas){
 const gl=canvas.getContext("webgl",{alpha:true,antialias:true,depth:false,stencil:false,premultipliedAlpha:true});
 if(!gl)return null;
 let vs,fs,program,buffer;
 const compile=(kind,src)=>{const shader=gl.createShader(kind);gl.shaderSource(shader,src);gl.compileShader(shader);if(!gl.getShaderParameter(shader,gl.COMPILE_STATUS)){const err=gl.getShaderInfoLog(shader);gl.deleteShader(shader);throw Error(err);}return shader;};
 try{
  vs=compile(gl.VERTEX_SHADER,"attribute vec3 aPosition;attribute vec4 aColor;uniform vec2 uViewport;uniform float uDistance;uniform float uPointSize;varying vec4 vColor;void main(){vec2 ndc=vec2(2.0*aPosition.x/uViewport.x-1.0,1.0-2.0*aPosition.y/uViewport.y);gl_Position=vec4(ndc,0.0,1.0-aPosition.z/uDistance);gl_PointSize=uPointSize;vColor=aColor;}");
  fs=compile(gl.FRAGMENT_SHADER,"precision mediump float;varying vec4 vColor;uniform float uPoints;void main(){float a=vColor.a;if(uPoints>0.5){a*=1.0-smoothstep(0.30,0.50,length(gl_PointCoord-vec2(0.5)));}gl_FragColor=vec4(vColor.rgb,a);}");
  program=gl.createProgram();gl.attachShader(program,vs);gl.attachShader(program,fs);gl.linkProgram(program);
  if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(program));
  buffer=gl.createBuffer();
 }catch(e){if(program)gl.deleteProgram(program);if(buffer)gl.deleteBuffer(buffer);return null;}
 finally{if(vs)gl.deleteShader(vs);if(fs)gl.deleteShader(fs);}
 const pos=gl.getAttribLocation(program,"aPosition"),color=gl.getAttribLocation(program,"aColor"),viewport=gl.getUniformLocation(program,"uViewport"),distance=gl.getUniformLocation(program,"uDistance"),pointSize=gl.getUniformLocation(program,"uPointSize"),points=gl.getUniformLocation(program,"uPoints");
 function draw(width,height,dpr,d,entries){
  if(gl.isContextLost())return false;
  const w=Math.max(1,Math.round(width*dpr)),h=Math.max(1,Math.round(height*dpr));
  if(canvas.width!==w)canvas.width=w;if(canvas.height!==h)canvas.height=h;
  gl.viewport(0,0,w,h);gl.clearColor(0,0,0,0);gl.clear(gl.COLOR_BUFFER_BIT);
  gl.useProgram(program);gl.bindBuffer(gl.ARRAY_BUFFER,buffer);
  gl.enableVertexAttribArray(pos);gl.vertexAttribPointer(pos,3,gl.FLOAT,false,28,0);
  gl.enableVertexAttribArray(color);gl.vertexAttribPointer(color,4,gl.FLOAT,false,28,12);
  gl.disable(gl.CULL_FACE);gl.disable(gl.DEPTH_TEST);gl.enable(gl.BLEND);
  gl.blendFuncSeparate(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA,gl.ONE,gl.ONE_MINUS_SRC_ALPHA);
  gl.uniform2f(viewport,width,height);gl.uniform1f(distance,d);gl.uniform1f(pointSize,Math.max(2,2.5*dpr));
  const triangles=[],lines=[],dots=[];
  const add=(out,vertices,rgb,alpha)=>{for(const p of vertices)out.push(...p,rgb[0]/255,rgb[1]/255,rgb[2]/255,alpha);};
  for(const {x,y,r,direction} of entries){
   const mesh=portalMesh(x,y,r),palette=portalColor(direction);
   add(triangles,mesh.face,palette.face,.24);add(triangles,mesh.rim,palette.glow,.42);
   for(let i=0;i<mesh.arc.length-1;i++)add(lines,[mesh.arc[i],mesh.arc[i+1]],palette.edge,.94);
   add(lines,mesh.diameter,palette.edge,.96);add(dots,mesh.particles,palette.particle,.82);
  }
  const batch=(data,mode,isPoints)=>{if(!data.length)return;gl.uniform1f(points,isPoints?1:0);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(data),gl.DYNAMIC_DRAW);gl.drawArrays(mode,0,data.length/7);};
  batch(triangles,gl.TRIANGLES,false);batch(lines,gl.LINES,false);batch(dots,gl.POINTS,true);
  return true;
 }
 return {draw};
}
function closestLayer(rows,origin,delta){
 const start=rows.find(r=>r.layer===origin);
 if(!start||!Number.isFinite(delta))return origin;
 const target=start.center+delta;
 return rows.reduce((best,r)=>Math.abs(r.center-target)<Math.abs(best.center-target)?r:best,start).layer;
}
return Object.freeze({MAX_WORLDS,normalize,sections,sectionFor,itemWorldId,validateItemWorld,segments,validateMoves,validateProjectMoves,planMove,append,command,portalMesh,projectPortalPoint,portalColor,createPortalRenderer,closestLayer});
})();
if(typeof module!=="undefined"&&module.exports)module.exports=TokieTimelineWorlds;
