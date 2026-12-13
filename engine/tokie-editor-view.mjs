import * as T from 'three';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';

export function transformedPose(original,mode,axis,dx,dy,units,right,up){
 const p={...original},axes=['x','y','z'];
 if(mode==='g'){
  if(axis){p[axis]+=dx*units;}
  else for(let i=0;i<3;i++)p[axes[i]]+=(dx*right[i]-dy*up[i])*units;
 }else if(mode==='r'){p['r'+(axis||'z')]+=dx*.5;}
 else if(mode==='s')p.scale=Math.max(.01,Math.min(10,original.scale*Math.exp(dx*.006)));
 return p;
}
export function mount(host,{onClose,onSelect,onTransform}){
 const shadow=host.attachShadow({mode:'open'});
 shadow.innerHTML='<style>:host{display:block;font:12px system-ui;color:#edf3fb}*{box-sizing:border-box}#root{display:flex;flex-direction:column;height:100%;min-height:0;background:#20252d}#tools{display:flex;flex-wrap:wrap;gap:4px;align-items:center;padding:5px;background:#303640}button{font:inherit;color:inherit;background:#414b59;border:1px solid #687382;border-radius:3px;padding:5px;cursor:pointer}button[aria-pressed=true]{background:#345f88}#stage{position:relative;flex:1;min-height:0;outline:none;overflow:hidden}canvas{display:block;width:100%;height:100%;touch-action:none}#status{padding:5px;min-height:22px;color:#d5deea}#stage:focus-visible{outline:2px solid #77b8f4;outline-offset:-2px}</style><div id="root"><div id="tools"><button id="close">通常プレビュー</button><button id="fit">全体</button><button id="front">正面</button><button id="side">側面</button><button id="top">上面</button><button id="projection">平行投影</button><button id="g">G 移動</button><button id="r">R 回転</button><button id="s">S 拡縮</button><button id="x">X</button><button id="y">Y</button><button id="z">Z</button><button id="cancel">取消</button></div><div id="stage" tabindex="0" aria-label="独立3Dエディタビュー"></div><div id="status" role="status"></div></div>';
 const $=id=>shadow.getElementById(id),stage=$('stage'),status=$('status');
 const scene=new T.Scene();scene.background=new T.Color(0x242a33);
 const renderer=new T.WebGLRenderer({antialias:true});renderer.setPixelRatio(Math.min(1.5,globalThis.devicePixelRatio||1));stage.append(renderer.domElement);
 const canvas=renderer.domElement,grid=new T.GridHelper(4000,40,0x747d8a,0x424a55),axes=new T.AxesHelper(140);
 scene.add(grid,axes,new T.HemisphereLight(0xffffff,0x6d7484,2));
 const sun=new T.DirectionalLight(0xffffff,2.5);sun.position.set(400,700,1000);scene.add(sun);
 const objects=new Map(),selectedIds=new Set();let primary=null,disposed=false,orthographic=false,orbit=null,camera=null,gesture=null,lastPointer=null,down=null,firstFit=true,queue=0;
 const target=new T.Vector3(),ray=new T.Raycaster(),rad=Math.PI/180;
 const render=()=>{if(!disposed)renderer.render(scene,camera);};
 const msg=s=>status.textContent=s;
 function attachCamera(position=new T.Vector3(600,400,1300),center=target,scale=1600){
  const old=orbit;old?.dispose();const ratio=Math.max(.05,stage.clientWidth/Math.max(1,stage.clientHeight));
  camera=orthographic?new T.OrthographicCamera(-scale*ratio/2,scale*ratio/2,scale/2,-scale/2,.1,100000):new T.PerspectiveCamera(45,ratio,.1,100000);
  camera.position.copy(position);orbit=new OrbitControls(camera,canvas);orbit.target.copy(center);orbit.screenSpacePanning=true;
  orbit.mouseButtons.LEFT=-1;orbit.mouseButtons.MIDDLE=T.MOUSE.ROTATE;orbit.mouseButtons.RIGHT=-1;
  orbit.minDistance=5;orbit.maxDistance=50000;orbit.minZoom=.03;orbit.maxZoom=100;orbit.addEventListener('change',render);orbit.update();
 }
 attachCamera();
 function resize(){if(disposed)return;const w=stage.clientWidth,h=stage.clientHeight;if(w<1||h<1)return;renderer.setSize(w,h,false);if(camera.isPerspectiveCamera)camera.aspect=w/h;else{const half=(camera.top-camera.bottom)/2;camera.left=-half*w/h;camera.right=half*w/h;}camera.updateProjectionMatrix();render();}
 const observer=new ResizeObserver(resize);observer.observe(stage);
 function poseOf(n,p){n.root.position.set(p.x,p.y,p.z);n.root.rotation.set((p.rx%360)*rad,(p.ry%360)*rad,(p.rz%360)*rad,'ZYX');n.root.scale.setScalar(p.scale);n.root.updateMatrixWorld(true);}
 function disposeOwned(obj){obj?.traverse(o=>{o.geometry?.dispose();for(const m of Array.isArray(o.material)?o.material:[o.material])m?.dispose();});}
 function remove(id){const n=objects.get(id);if(!n)return;objects.delete(id);scene.remove(n.root,n.box);n.box.geometry.dispose();n.box.material.dispose();if(n.loaded)n.loaded.dispose();else disposeOwned(n.visual);}
 function proxy(row){
  let geometry,color=0x78869a;
  if(row.sourceKind==='light'){geometry=new T.SphereGeometry(35,12,8);color=0xffd174;}
  else if(row.sourceKind==='camera'){geometry=new T.ConeGeometry(50,95,4);color=0xad90ee;}
  else if(row.kind==='model'||row.kind==='caption3d'){geometry=new T.BoxGeometry(180,100,70);color=0x8ba8bd;}
  else if(row.sourceKind==='particle'){geometry=new T.SphereGeometry(65,12,8);color=0x82d7c0;}
  else geometry=new T.BoxGeometry(240,135,2);
  return new T.Mesh(geometry,new T.MeshBasicMaterial({color,wireframe:row.sourceKind==='light'||row.sourceKind==='camera',side:T.DoubleSide}));
 }
 function key(row){return row.kind==='caption3d'?JSON.stringify([row.captionKey,row.geometryKey,row.pbr]):row.kind;}
 function create(row){
  const root=new T.Group(),visual=proxy(row);root.add(visual);root.userData.editorId=row.id;scene.add(root);
  const box=new T.BoxHelper(root,0xffb04c);box.visible=false;scene.add(box);
  const n={root,visual,box,row,key:key(row),file:row.file,loaded:null,pending:false,failed:false};objects.set(row.id,n);poseOf(n,row.pose);return n;
 }
 function showSelection(){
  for(const [id,n] of objects){n.box.visible=selectedIds.has(id);if(n.box.visible)n.box.setFromObject(n.root);}
  const n=objects.get(primary);axes.visible=!!n;if(n){axes.position.copy(n.root.position);axes.scale.setScalar(Math.max(.2,orbit.target.distanceTo(camera.position)/1400));}
  render();
 }
 async function load(n){
  if(n.pending||n.loaded||n.failed||n.row.kind==='proxy'||queue>=2)return;
  n.pending=true;queue++;let loaded=null;
  try{
   const row=n.row,api=globalThis.TokieModelPreview;
   loaded=row.kind==='caption3d'?await api.loadCaption3D(row.caption,row.geometry,row.pbr):await api.loadModel(row.file);
   if(disposed||objects.get(row.id)!==n)return;
   if(!loaded)throw Error('メッシュなし');
   const centered=new T.Group();if(!loaded.projectSized3D){const f=api.modelFit(loaded.min,loaded.max,256);centered.scale.setScalar(f.scale);centered.position.set(...f.offset);}
   centered.add(loaded.model);n.root.remove(n.visual);disposeOwned(n.visual);n.root.add(centered);n.visual=centered;n.loaded=loaded;loaded=null;showSelection();
  }catch(e){n.failed=true;if(!disposed&&objects.get(n.row.id)===n)msg(n.row.label+'：簡易表示 ('+e.message+')');}
  finally{loaded?.dispose();n.pending=false;queue--;if(!disposed)pump();}
 }
 function pump(){let count=0;for(const n of objects.values()){if(n.row.kind==='proxy')continue;if(++count>8)break;if(queue<2&&!n.loaded&&!n.pending&&!n.failed)void load(n);}}
 function update(rows){
  if(disposed)return;
  const byId=new Map(rows.map(r=>[r.id,r]));
  if(gesture){const row=byId.get(gesture.id);if(!row||Object.keys(gesture.original).some(k=>Math.abs(row.pose[k]-gesture.original[k])>1e-5))cancel();}
  for(const [id,n] of objects){const r=byId.get(id);if(!r||key(r)!==n.key||r.file!==n.file)remove(id);}
  for(const row of rows){if(!row.pose)continue;const n=objects.get(row.id)||create(row);n.row=row;if(gesture?.id!==row.id)poseOf(n,row.pose);}
  if(firstFit&&objects.size){firstFit=false;fit();}
  pump();showSelection();
 }
 function selection(ids,id){const before=primary;selectedIds.clear();for(const v of ids)selectedIds.add(v);primary=id;if(gesture&&(before!==primary||ids.length!==1))cancel();showSelection();if(!gesture){const n=objects.get(primary);msg(n?n.row.label+' | '+(n.row.editable&&ids.length===1?'G/R/Sで変形':'設定欄で編集'):'中ボタン: 回転 / Shift+中ボタン: パン / ホイール: 拡縮');}}
 function fit(dir){
  cancel();const box=new T.Box3();for(const n of objects.values())box.expandByObject(n.root);
  const center=box.isEmpty()?new T.Vector3():box.getCenter(new T.Vector3()),span=box.isEmpty()?1000:Math.max(150,box.getSize(new T.Vector3()).length());
  const v=dir==='front'?new T.Vector3(0,0,1):dir==='side'?new T.Vector3(1,0,0):dir==='top'?new T.Vector3(0,1,.0001):new T.Vector3(.5,.32,1);
  const ratio=Math.max(.1,stage.clientWidth/Math.max(1,stage.clientHeight)),d=span*1.5/Math.min(1,ratio);
  attachCamera(center.clone().add(v.normalize().multiplyScalar(d)),center,span*1.25/Math.min(1,ratio));resize();
 }
 function toggleProjection(){cancel();const center=orbit.target.clone(),p=camera.position.clone(),scale=camera.isOrthographicCamera?(camera.top-camera.bottom)/camera.zoom:2*p.distanceTo(center)*Math.tan(camera.fov*rad/2);orthographic=!orthographic;const distance=scale/(2*Math.tan(45*rad/2));p.sub(center).normalize().multiplyScalar(distance).add(center);attachCamera(p,center,scale);$('projection').textContent=orthographic?'透視投影':'平行投影';resize();}
 function toolState(){for(const k of ['g','r','s','x','y','z'])$(k).setAttribute('aria-pressed',String(gesture?.mode===k||gesture?.axis===k));}
 function begin(mode){
  cancel();const n=objects.get(primary);if(!n||selectedIds.size!==1||!n.row.editable){msg('変形できない選択です。既存設定欄を使用してください。');return;}
  gesture={id:primary,mode,axis:null,original:{...n.row.pose},next:{...n.row.pose},start:lastPointer?{...lastPointer}:null};
  orbit.enabled=false;stage.focus({preventScroll:true});toolState();msg(mode.toUpperCase()+'：マウス移動 / X Y Z 軸指定 / 左クリック・Enter 確定 / Esc 取消');
 }
 function updateGesture(p){if(!gesture)return;const n=objects.get(gesture.id);if(!n)return cancel();if(!gesture.start){gesture.start={...p};return;}
  const dx=p.x-gesture.start.x,dy=p.y-gesture.start.y,units=(camera.isOrthographicCamera?(camera.top-camera.bottom)/camera.zoom:2*camera.position.distanceTo(orbit.target)*Math.tan(camera.fov*rad/2))/Math.max(1,stage.clientHeight);
  const right=new T.Vector3(1,0,0).applyQuaternion(camera.quaternion).toArray(),up=new T.Vector3(0,1,0).applyQuaternion(camera.quaternion).toArray();
  gesture.next=transformedPose(gesture.original,gesture.mode,gesture.axis,dx,dy,units,right,up);poseOf(n,gesture.next);showSelection();
 }
 function axis(k){if(!gesture)return;if(gesture.mode==='s'){msg('拡縮は既存プロジェクトの均一スケールのみ対応');return;}gesture.axis=gesture.axis===k?null:k;toolState();if(lastPointer)updateGesture(lastPointer);}
 function cancel(){if(!gesture)return;const n=objects.get(gesture.id),old=gesture.original;gesture=null;orbit.enabled=true;if(n)poseOf(n,old);toolState();showSelection();}
 function commit(){if(!gesture)return;const g=gesture;cancel();try{onTransform(g.id,g.next,g.original);msg('変形を確定しました');}catch(e){msg(e.message);}}
 function pick(e){
  const r=canvas.getBoundingClientRect();if(!r.width||!r.height)return;
  ray.setFromCamera(new T.Vector2((e.clientX-r.left)/r.width*2-1,1-(e.clientY-r.top)/r.height*2),camera);
  const hits=ray.intersectObjects([...objects.values()].map(n=>n.root),true);
  for(const hit of hits){let o=hit.object;if(o.userData?.captionDecoration)continue;while(o&&o.userData.editorId===undefined)o=o.parent;if(o){onSelect(o.userData.editorId,e.shiftKey);return;}}
 }
 canvas.addEventListener('pointerdown',e=>{stage.focus({preventScroll:true});if(gesture){if(e.button===0||e.button===2){e.preventDefault();e.stopImmediatePropagation();if(e.button===0)commit();else cancel();}return;}if(e.button===0)down={x:e.clientX,y:e.clientY,id:e.pointerId};},true);
 canvas.addEventListener('pointermove',e=>{lastPointer={x:e.clientX,y:e.clientY};if(gesture){e.preventDefault();e.stopImmediatePropagation();updateGesture(lastPointer);}},true);
 canvas.addEventListener('pointerup',e=>{const d=down;down=null;if(!gesture&&e.button===0&&d?.id===e.pointerId&&Math.hypot(e.clientX-d.x,e.clientY-d.y)<5)pick(e);});
 canvas.addEventListener('pointercancel',()=>{down=null;cancel();});canvas.addEventListener('contextmenu',e=>e.preventDefault());
 stage.addEventListener('keydown',e=>{
  if(e.ctrlKey||e.metaKey||e.altKey)return;const key=e.key.toLowerCase(),code=e.code;let action=null;
  if(['g','r','s'].includes(key))action=()=>begin(key);
  else if(['x','y','z'].includes(key)&&gesture)action=()=>axis(key);
  else if(key==='escape')action=()=>gesture?cancel():onClose();
  else if(key==='enter'&&gesture)action=commit;
  else if(code==='Numpad1')action=()=>fit('front');else if(code==='Numpad3')action=()=>fit('side');else if(code==='Numpad7')action=()=>fit('top');else if(code==='Numpad5')action=toggleProjection;else if(key==='home')action=()=>fit();
  if(action){e.preventDefault();e.stopPropagation();if(!e.repeat)action();}
 });
 const blur=()=>{down=null;cancel();};window.addEventListener('blur',blur);
 $('close').onclick=onClose;$('fit').onclick=()=>fit();$('front').onclick=()=>fit('front');$('side').onclick=()=>fit('side');$('top').onclick=()=>fit('top');$('projection').onclick=toggleProjection;$('cancel').onclick=cancel;
 for(const k of ['g','r','s'])$(k).onclick=()=>begin(k);for(const k of ['x','y','z'])$(k).onclick=()=>axis(k);
 msg('中ボタン: 回転 / Shift+中ボタン: パン / ホイール: 拡縮');resize();
 return {update,selection,dispose(){if(disposed)return;disposed=true;gesture=null;window.removeEventListener('blur',blur);observer.disconnect();orbit.dispose();for(const id of [...objects.keys()])remove(id);disposeOwned(grid);disposeOwned(axes);renderer.dispose();renderer.forceContextLoss();shadow.replaceChildren();}};
}
