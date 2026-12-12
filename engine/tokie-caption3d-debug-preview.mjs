import * as T from 'three';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';

export function mount(host,onClose){
 const shadow=host.attachShadow({mode:'open'});
 shadow.innerHTML='<style>:host{display:block;color:#edf3fb;font:12px system-ui;background:#10151e}*{box-sizing:border-box}#root{display:flex;flex-direction:column;height:100%;min-height:0}#tools{display:flex;flex-wrap:wrap;gap:5px;align-items:center;padding:5px;background:#18202d}button,select{font:inherit;color:inherit;background:#263244;border:1px solid #536178;border-radius:4px;padding:5px;cursor:pointer}label{display:inline-flex;align-items:center;gap:3px}#legend,#move{display:flex;flex-wrap:wrap;gap:6px}#move button{touch-action:none;user-select:none}#stage{flex:1;min-height:0;outline:none;overflow:hidden}#stage canvas{display:block;width:100%;height:100%;touch-action:none}#stage:focus-visible{outline:2px solid #55c8ff;outline-offset:-2px}#info{white-space:pre-wrap;overflow:auto;max-height:25%;padding:5px;color:#c5d5e7}</style><div id="root"><div id="tools"><button id="close">通常プレビュー</button><button id="fit">全体</button><button id="front">正面</button><button id="back">裏面</button><button id="side">側面</button><button id="save" disabled>JSON</button><select id="frame" aria-label="断面"><option value="all">全断面</option></select><div id="legend"></div><div id="move"></div></div><div id="stage" tabindex="0" aria-label="自由視点3D字幕"></div><div id="info" role="status"></div></div>';
 const $=id=>shadow.getElementById(id),stage=$('stage'),info=$('info');
 const scene=new T.Scene();scene.background=new T.Color(0x10151e);
 const camera=new T.PerspectiveCamera(45,1,.01,100000);camera.position.set(0,0,150);
 const renderer=new T.WebGLRenderer({antialias:true});renderer.setPixelRatio(Math.min(2,devicePixelRatio||1));stage.append(renderer.domElement);
 const orbit=new OrbitControls(camera,renderer.domElement);orbit.screenSpacePanning=true;
 const colors={solid:0xb9c5d8,wire:0x57bfff,edges:0xffca65,outline:0xe9eef7,paths:0xf5c851,frames:0x28e2e8,points:0xffffff,boundary:0x7dff9a,restored:0xd8a8ff,curveLow:0x5ce6ae,curveHigh:0xffa555,patch:0xff536f,connections:0x7dff9a,regionColors:0xc4a8ff,regionCenters:0xffe56b,captionCenter:0xff77ce,capOutline:0xc4a8ff,bevelConnections:0xffb66d};
 const names={solid:'面',wire:'ワイヤー',edges:'形状エッジ',outline:'輪郭',paths:'中心線',frames:'断面',points:'制御点',boundary:'輪郭頂点',restored:'復元直線',curveLow:'緩い曲線',curveHigh:'急な曲線',patch:'接合パッチ',connections:'対応点接続',regionColors:'領域色分け',regionCenters:'領域中心',captionCenter:'全体中心',capOutline:'フタ輪郭',bevelConnections:'ベベル接続'};
 const checks=new Map(),layers=new Map();let loaded=null,report=null,currentKey=null,requestId=0,disposed=false,span=100,raf=0,last=0,frames=[],planeZ=0,outlineBox=null;
 const keys=new Set();let v6Defaults=false;
 for(const [id,name] of Object.entries(names)){if((['connections','regionColors','regionCenters','captionCenter','capOutline','bevelConnections'].includes(id))&&globalThis.TokieModelPreview.caption3DVersion()!=='v6')continue;const label=document.createElement('label'),input=document.createElement('input');input.type='checkbox';input.checked=id!=='capOutline'&&id!=='bevelConnections'&&id!=='captionCenter'&&id!=='connections'&&id!=='solid'&&id!=='points'&&id!=='edges'&&id!=='boundary'&&id!=='restored'&&id!=='curveLow'&&id!=='curveHigh';label.style.color='#'+colors[id].toString(16).padStart(6,'0');label.append(input,document.createTextNode(name));$('legend').append(label);checks.set(id,input);input.onchange=visibility;}
 function render(){if(!disposed)renderer.render(scene,camera);}
 function resize(){if(disposed)return;const b=stage.getBoundingClientRect();if(b.width<1||b.height<1)return;renderer.setSize(b.width,b.height,false);camera.aspect=b.width/b.height;camera.updateProjectionMatrix();render();}
 const observer=new ResizeObserver(resize);observer.observe(stage);orbit.addEventListener('change',render);
 function remove(id){const o=layers.get(id);if(!o)return;layers.delete(id);scene.remove(o);if(o!==loaded?.model)o.traverse(x=>{x.geometry?.dispose();for(const m of Array.isArray(x.material)?x.material:[x.material])m?.dispose();});}
 function clear(){for(const id of [...layers.keys()])remove(id);loaded?.dispose();loaded=null;report=null;frames=[];outlineBox=null;$('frame').replaceChildren(new Option('全断面','all'));$('save').disabled=true;}
 function add(id,o){layers.set(id,o);scene.add(o);}
 function visibility(){for(const [id,o] of layers)o.visible=checks.get(id).checked;const mesh=loaded?.model;if(mesh?.geometry.userData.v6?.regions&&mesh.geometry.getAttribute('color')){const enabled=checks.get('regionColors').checked;for(const m of mesh.material){if(m.vertexColors!==enabled){m.vertexColors=enabled;m.needsUpdate=true;}}}render();}
 function fit(dir='angle'){if(!loaded&&!outlineBox)return;const b=loaded?loaded.model.geometry.boundingBox:outlineBox,center=b.getCenter(new T.Vector3());span=Math.max(1,b.getSize(new T.Vector3()).length());const angle=Math.min(camera.fov*Math.PI/360,Math.atan(Math.tan(camera.fov*Math.PI/360)*Math.max(.1,camera.aspect)));const distance=span/(2*Math.sin(angle))*1.25;const v=dir==='front'?[0,0,1]:dir==='back'?[0,0,-1]:dir==='side'?[1,0,0]:[.38,.22,1];orbit.target.copy(center);camera.position.copy(center).add(new T.Vector3(...v).normalize().multiplyScalar(distance));camera.near=Math.max(.001,span/10000);camera.far=Math.max(10000,distance*100);camera.updateProjectionMatrix();orbit.update();render();}
 function line(a,p,q,z=planeZ){if(p&&q)a.push(p.x,p.y,z,q.x,q.y,z);}
 function poly(a,ps,closed=false){for(let i=1;i<ps.length;i++)line(a,ps[i-1],ps[i]);if(closed&&ps.length>2)line(a,ps.at(-1),ps[0]);}
 function overlay(id,vertices,points=false){remove(id);if(!vertices.length)return;const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(vertices,3));const material=points?new T.PointsMaterial({color:colors[id],size:id==='regionCenters'||id==='captionCenter'?9:4,sizeAttenuation:false,depthTest:false,depthWrite:false}):new T.LineBasicMaterial({color:colors[id],depthTest:false,depthWrite:false,toneMapped:false});const o=points?new T.Points(g,material):new T.LineSegments(g,material);o.renderOrder=points?10:8;add(id,o);}
 function frameOverlay(){const a=[],p=[],selection=$('frame').value,list=selection==='all'?frames:[frames[Number(selection)]].filter(Boolean);for(const f of list){line(a,f.start,f.end);for(const q of f.controls)p.push(q.x,q.y,planeZ);}overlay('frames',a);overlay('points',p,true);visibility();}
 function install(next,row,elapsed){clear();loaded=next;const g=next.model.geometry,ud=g.userData,debug=ud.captionDebug||[];add('solid',next.model);
  add('wire',new T.LineSegments(new T.WireframeGeometry(g),new T.LineBasicMaterial({color:colors.wire,transparent:true,opacity:.65,depthTest:true,toneMapped:false})));
  add('edges',new T.LineSegments(new T.EdgesGeometry(g,1),new T.LineBasicMaterial({color:colors.edges,depthTest:true,toneMapped:false})));
  planeZ=g.boundingBox.max.z+Math.max(.005,(g.boundingBox.max.z-g.boundingBox.min.z)*.004);
  const o=[],p=[],j=[],bp=[],rl=[],cl=[],ch=[];for(const [ri,r] of debug.entries()){
   for(const edge of r.restoredLines||[])line(rl,edge.from,edge.to);
   for(const edge of r.adaptiveEdges||[])line(edge.curvature>=.12?ch:cl,edge.from,edge.to);
   for(const ring of r.rings){poly(o,ring,true);for(const q of ring)bp.push(q.x,q.y,planeZ);}for(const path of r.paths)poly(p,path.points,path.closed);
   const pv=new Set(r.patchVertices);for(const tri of r.triangles)if(tri.some(i=>pv.has(i)))poly(j,tri.map(i=>r.points[i]),true);
   for(const [fi,f] of r.frames.entries()){$('frame').add(new Option('領域'+(ri+1)+'・断面'+(fi+1),String(frames.length)));frames.push(f);}
  }
  overlay('outline',o);overlay('boundary',bp,true);overlay('restored',rl);overlay('curveLow',cl);overlay('curveHigh',ch);overlay('paths',p);overlay('patch',j);frameOverlay();
  const count=g.getAttribute('position').count;
  report={schema:'tokie-caption-debug/2',engineVersion:globalThis.TokieModelPreview.caption3DVersion(),id:row.id,caption:row.caption,geometry:row.geometry,triangles:(g.index?.count||count)/3,vertexEntries:count,elapsedMs:Math.round(elapsed),outlineIoU:ud.outlineIoU,outlineSource:ud.outlineSource,outlineGraph:ud.outlineGraph,outlineAttempts:ud.outlineAttempts,regions:debug};
  $('save').disabled=false;info.textContent=row.caption.text+' | '+report.triangles+' 三角形 / '+frames.length+' 断面 / '+report.elapsedMs+' ms\n'+debug.map((r,i)=>(i+1)+': '+(r.diagnostic?.reason||'不明')).join(' / ')+'\nドラッグ回転・右ドラッグ移動・ホイールズーム・WASD/QE（画面をクリック）';
  for(const [i,r] of debug.entries()){const f=r.diagnostic?.flatCap;if(f)info.textContent+='\n平面 '+(i+1)+': 細長い面 '+f.before.skinny+' → '+f.after.skinny+' / 直線点削減 '+f.collinearRemoved+' / 疎輪郭削減 '+(f.sparseRemoved||0)+' / 輪郭点 '+f.boundaryPoints+' / '+f.method+(f.lineFit?' / 直線復元 -'+f.lineFitRemoved+'点 / 最大誤差 '+f.lineFitMaxError.toFixed(3)+'px':'')+(f.adaptiveCurves?' / 曲率適応 -'+f.curveRemoved+'点 / 最大誤差 '+f.curveMaxError.toFixed(3)+'px':'');}
  if(ud.outlineSummary)info.textContent+='\n共通輪郭: '+ud.outlineSource+' / 元頂点 '+ud.outlineSummary.pointCount+' / '+(ud.outlineSummary.hasNativeCurves?'TrueType制御点あり':'サンプル輪郭');
  if(ud.outlineAttempts?.some(a=>a.source==='truetype-multi'))info.textContent+='\n複数文字ベクター: Canvas等へ退避';
  if(ud.outlineSource==='truetype-multi')info.textContent+='\n複数文字ベクター: 有効 / IoU '+(ud.outlineIoU*100).toFixed(2)+'%';
  if(!frames.length)info.textContent+=debug.length&&debug.every(r=>r.diagnostic?.reason==='disabled')?'\nベベルOFF：局所断面なし。':'\n局所断面なし（フォールバック等）。';fit();visibility();
 }
 async function update(row){if(disposed)return;const version=globalThis.TokieModelPreview.caption3DVersion();const key=row?JSON.stringify([version,row.id,row.captionKey,row.geometryKey]):null;if(key===currentKey)return;currentKey=key;const token=++requestId;if(!row){clear();info.textContent='再生位置に3D字幕を表示して選択してください。';render();return;}if(version==='v6'){
  clear();
  if(!globalThis.TokieCaption3DV6){info.textContent='V6エンジン読み込み失敗';render();return;}
  let next=null;
  try{
   const start=performance.now();
   next=await globalThis.TokieCaption3DV6.load(row.caption,row.geometry,row.pbr,true);
   if(disposed||token!==requestId){next?.dispose();return;}
   if(!next)throw Error('V6 メッシュなし');
   const doc=next.debugOutline,g=next.model.geometry,ud=g.userData;
   // Use exactly the same geometry and layout as the timeline, but unlit diagnostic materials.
   install(next,row,performance.now()-start);next=null;
   const lines=[],pts=[],controls=[],connections=[],front=g.boundingBox.max.z,back=g.boundingBox.min.z;
   const bevelLines=[],capLines=[];
   for(const [ri,region] of doc.regions.entries())for(const [ki,ring] of [region.outer,...region.holes].entries()){
    const clip=ud.v6.regions[ri].clip,topology=clip?.mode==='topology-band',cap=topology?null:clip?.cap?.[ki],shoulder=clip?.width>0?clip.shoulder:front;
    for(const z of [shoulder,-shoulder]){
     for(let i=0;i<ring.points.length;i++){
      const q=ring.points[i],r=ring.points[(i+1)%ring.points.length];
      line(lines,q,r,z);pts.push(q.x,q.y,z);
     }
    }
    for(const [i,q] of ring.points.entries()){
     connections.push(q.x,q.y,-shoulder,q.x,q.y,shoulder);
     if(cap&&clip.mode!=='clipped-band'){const a=cap[i];for(const sign of [-1,1])bevelLines.push(q.x,q.y,sign*shoulder,a.x,a.y,sign*front);}
    }
    if(cap)for(let i=0;i<cap.length;i++)for(const sign of [-1,1]){const a=cap[i],b=cap[(i+1)%cap.length];line(capLines,a,b,sign*front);pts.push(a.x,a.y,sign*front);}
    for(const q of ring.nativeControls||[])controls.push(q.x,q.y,front);
   }
   for(const region of ud.v6.regions)if(region.clip?.mode==='topology-band')for(const cap of region.clip.cap)for(let i=0;i<cap.length;i++)for(const sign of [-1,1]){const a=cap[i],b=cap[(i+1)%cap.length];line(capLines,a,b,sign*front);pts.push(a.x,a.y,sign*front);}
   overlay('outline',lines);overlay('boundary',pts,true);overlay('points',controls,true);overlay('connections',connections);overlay('capOutline',capLines);overlay('bevelConnections',bevelLines);
   const palette=new Float32Array(g.attributes.position.count*3);
   const shades=[0xa48bfa,0x77c6e8,0x65d9a0,0xffb66d,0xef86b3,0xe6df72];
   const components=ud.v6.regions.map(r=>{
    const color=new T.Color(shades[r.id%shades.length]);
    if(r.id>=shades.length)color.setHSL((r.id*.61803398875)%1,.65,.62);
    for(let i=r.vertexStart;i<r.vertexStart+r.vertexCount;i++)color.toArray(palette,i*3);
    return {...r,color:'#'+color.getHexString()};
   });
   g.setAttribute('color',new T.BufferAttribute(palette,3));
   const centerPoints=components.flatMap(r=>[r.center.x,r.center.y,front]);
   overlay('regionCenters',centerPoints,true);
   overlay('captionCenter',[ud.v6.captionCenter.x,ud.v6.captionCenter.y,front],true);
   Object.assign(report,{centerRule:'original-outer-bounds-center',captionCenter:ud.v6.captionCenter,engineState:globalThis.TokieCaption3DV6.describe(),outline:doc,v6:ud.v6,components});
   info.textContent=row.caption.text+' | V6 | '+report.triangles+' 三角形 / '+report.vertexEntries+' メッシュ頂点 / '+report.elapsedMs+' ms\n表裏 '+ud.v6.capTriangles+' 三角形 / 側面 '+ud.v6.sideTriangles+' 三角形 / 四角形 '+ud.v6.wallQuads+'\n独立領域 '+ud.v6.regions.length+' / 輪郭 '+doc.ringCount+' / 穴 '+doc.holeCount+' / IoU '+(doc.validation.iou*100).toFixed(2)+'% / '+doc.source+'\n固定中心 '+components.length+' 個（外側輪郭の外接矩形中心） / '+(ud.v6.bevelApplied?'1分割ベベル '+(ud.v6.bevelTriangles||0)+' 三角形 / 適用 '+components.filter(r=>r.clip?.width>0).length+'/'+components.length:'ベベルなし')+' / オフセット衝突判定 '+(ud.v6.collisionCheck?'ON':'OFF（実験）')+' / V5への退避なし。\n'+components.map(r=>r.clip?'領域 '+(r.id+1)+': 幅 '+r.clip.width.toFixed(3)+' / 深さ '+r.clip.depth.toFixed(3)+' / '+(r.clip.mode==='topology-band'?'分裂対応フタ '+r.clip.capRegions+'領域 / ':r.clip.mode==='clipped-band'?'フタ微小頂点整理 '+r.clip.removed+'個 / ':'')+r.clip.reason:'').filter(Boolean).join('\n');
   if(!v6Defaults){checks.get('solid').checked=true;checks.get('wire').checked=false;checks.get('outline').checked=false;checks.get('edges').checked=true;v6Defaults=true;}
   fit();visibility();
  }catch(e){if(next&&next!==loaded)next.dispose();if(!disposed&&token===requestId){clear();currentKey=null;info.textContent='V6 デバッグ生成失敗: '+e.message;render();}}
  return;
 }
 info.textContent='デバッグ用メッシュを生成中…';let next=null;try{
  const c=document.createElement('canvas').getContext('2d');c.font=row.caption.font;c.textAlign='center';c.textBaseline='alphabetic';const layout=globalThis.TokieModelPreview.captionPlaneLayout(c.measureText(row.caption.text),row.caption.size,row.caption.lineHeight,4,true);if(!layout)throw Error('字幕寸法が不正');
  if(version==='v1')throw Error('V1は内部診断に未対応');
  const start=performance.now();next=await globalThis.TokieCaption3DV2.load(T,row.caption,{...row.geometry,captureDebug:true,sweepBevel:version==='v5',centerlineBevel:version==='v5'||version==='v3'},layout,globalThis.Tokie3DText,row.pbr,true);
  if(disposed||token!==requestId){next.dispose();return;}install(next,row,performance.now()-start);next=null;
 }catch(e){if(next&&next!==loaded)next.dispose();if(!disposed&&token===requestId){clear();currentKey=null;info.textContent='デバッグ生成失敗: '+e.message;render();}}}
 const accepted=new Set(['KeyW','KeyA','KeyS','KeyD','KeyQ','KeyE','ShiftLeft','ShiftRight']);
 function startKey(code){keys.add(code);if(!raf){last=performance.now();raf=requestAnimationFrame(move);}}
 function releaseKeys(){keys.clear();if(raf)cancelAnimationFrame(raf);raf=0;}
 stage.addEventListener('pointerdown',()=>stage.focus({preventScroll:true}));
 stage.addEventListener('keydown',e=>{if(e.code==='Escape'){e.preventDefault();e.stopPropagation();onClose();return;}if(!accepted.has(e.code)||e.ctrlKey||e.metaKey||e.altKey)return;e.preventDefault();e.stopPropagation();startKey(e.code);});
 stage.addEventListener('keyup',e=>{if(accepted.has(e.code)){e.preventDefault();e.stopPropagation();keys.delete(e.code);}});
 stage.addEventListener('blur',releaseKeys);window.addEventListener('blur',releaseKeys);
 for(const [code,label] of [['KeyW','前'],['KeyA','左'],['KeyS','後'],['KeyD','右'],['KeyQ','下'],['KeyE','上']]){const b=document.createElement('button');b.textContent=label;$('move').append(b);b.addEventListener('pointerdown',e=>{e.preventDefault();stage.focus({preventScroll:true});b.setPointerCapture(e.pointerId);startKey(code);});for(const ev of ['pointerup','pointercancel','lostpointercapture'])b.addEventListener(ev,()=>keys.delete(code));}
 function move(now){raf=0;if(disposed||!keys.size)return;const dt=Math.min(.05,(now-last)/1000);last=now;const v=new T.Vector3(Number(keys.has('KeyD'))-Number(keys.has('KeyA')),Number(keys.has('KeyE'))-Number(keys.has('KeyQ')),Number(keys.has('KeyS'))-Number(keys.has('KeyW')));if(v.lengthSq()){v.normalize().applyQuaternion(camera.quaternion).multiplyScalar(span*dt*(keys.has('ShiftLeft')||keys.has('ShiftRight')?2:.6));camera.position.add(v);orbit.target.add(v);orbit.update();render();}raf=requestAnimationFrame(move);}
 $('close').onclick=onClose;$('fit').onclick=()=>fit();$('front').onclick=()=>fit('front');$('back').onclick=()=>fit('back');$('side').onclick=()=>fit('side');$('frame').onchange=frameOverlay;
 $('save').onclick=()=>{if(!report)return;const url=URL.createObjectURL(new Blob([JSON.stringify(report,null,2)],{type:'application/json'})),a=document.createElement('a');a.href=url;a.download='tokie-caption-debug.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);};
 info.textContent='再生位置に3D字幕を表示して選択してください。';resize();return {update,dispose(){if(disposed)return;disposed=true;requestId++;releaseKeys();window.removeEventListener('blur',releaseKeys);observer.disconnect();orbit.dispose();clear();renderer.dispose();renderer.forceContextLoss();shadow.replaceChildren();}};
}
