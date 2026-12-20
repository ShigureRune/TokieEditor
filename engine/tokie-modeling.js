/* Primitive modeling workspace. Model data is independent of the timeline. */
(function(root){
"use strict";
const shapes=Object.freeze(["cube","sphere","cylinder","cone","plane","torus","glassBlock"]);
const axes=["x","y","z"],limit=128;
function number(v,min,max,name){if(typeof v!=="number"||!Number.isFinite(v)||v<min||v>max)throw Error(name+" の値が範囲外です。");return v;}
function normalize(row){
 if(!row||![...shapes,"glb","light"].includes(row.shape)||!Number.isSafeInteger(row.id)||row.id<1)throw Error("形状またはIDが不正です。");
 if(typeof row.name!=="string"||!row.name.trim()||row.name.length>80||!/^#[0-9a-f]{6}$/i.test(row.color))throw Error("名前または色が不正です。");
 const out={id:row.id,shape:row.shape,name:row.name.trim(),color:row.color.toLowerCase()};
 if(row.shape==="glb"){
  if(typeof row.source!=="string"||row.source.length>45*1024*1024||!/^[-A-Za-z0-9+/]+={0,2}$/.test(row.source)||row.source.length%4)throw Error("GLBデータが不正です。");
  out.source=row.source;
 }
 if(row.shape==="light"){
  if(!["point","spot","directional"].includes(row.lightType))throw Error("光源の種類が不正です。");
  out.lightType=row.lightType;out.intensity=number(row.intensity,0,1000,"強度");
  out.range=number(row.range,0,100000,"範囲");out.angle=number(row.angle,1,90,"照射角");
 }
 for(const [key,min,max] of [["position",-100,100],["rotation",-3600,3600],["scale",.01,100]]){
  if(!Array.isArray(row[key])||row[key].length!==3)throw Error(key+" が不正です。");
  out[key]=row[key].map(v=>number(v,min,max,key));
 }
 out.roughness=number(row.roughness,0,1,"粗さ");out.metalness=number(row.metalness,0,1,"金属感");out.emission=number(row.emission,0,2,"発光");
 return out;
}
function decode(data){
 if(!data||data.schema!=="tokie-model/1"||!Array.isArray(data.objects)||data.objects.length>limit)throw Error("モデリングデータが不正です。");
 const rows=data.objects.map(normalize);if(new Set(rows.map(r=>r.id)).size!==rows.length)throw Error("IDが重複しています。");return rows;
}
function fresh(shape,id){const glass=shape==="glassBlock";return normalize({id,shape,name:(glass?"ガラスブロック ":shape+" ")+id,color:glass?"#c8ecff":"#b5b9c2",position:[0,0,0],rotation:[0,0,0],scale:[1,1,1],roughness:glass ? .04 : .65,metalness:0,emission:0});}
function geometry(T,shape){
 switch(shape){
 case "cube":return new T.BoxGeometry(1,1,1);
 case "sphere":return new T.SphereGeometry(.5,32,16);
 case "cylinder":return new T.CylinderGeometry(.5,.5,1,32);
 case "cone":return new T.ConeGeometry(.5,1,32);
 case "plane":return new T.PlaneGeometry(1,1);
 case "torus":return new T.TorusGeometry(.35,.15,16,32);
 case "glassBlock":return new T.BoxGeometry(1,1,1);
 default:throw Error("未対応の形状");
 }
}
function mount(){
 const doc=document,dialog=doc.createElement("dialog"),openers=[];
 dialog.id="modelingDialog";dialog.className="codeDialog";dialog.setAttribute("aria-labelledby","modelingTitle");
 const node=(tag,attrs={},text="")=>{const e=doc.createElement(tag);for(const [k,v] of Object.entries(attrs))if(k==="className")e.className=v;else if(k==="textContent")e.textContent=v;else e.setAttribute(k,v);if(text)e.textContent=text;return e;};
 const button=(id,label)=>node("button",{id,type:"button"},label),field=(label,id,type="number")=>{const l=node("label",{},label),i=node("input",{id,type});l.append(i);return l;};
 const head=node("div",{className:"codeHead"}),title=node("strong",{id:"modelingTitle"},"3Dモデル編集室"),close=button("modelingClose","閉じる");head.append(title,close);
 const body=node("div",{className:"codeBody"});body.append(node("p",{},"GLB・基本形状・光源を配置し、GLB保存や透過PNG追加ができます。"));
 const layout=node("div",{style:"display:flex;gap:8px;flex-wrap:wrap;align-items:flex-start"}),preview=node("div",{style:"flex:1 1 240px;min-width:0"}),host=node("div",{id:"modelingHost",style:"width:100%;max-width:420px;aspect-ratio:1;background:#30343b;overflow:hidden"});preview.append(host,node("p",{},"ドラッグで回転・ホイール/ピンチで拡縮"));
 const importLabel=node("label",{},"GLBを読み込む "),importFile=node("input",{id:"modelingImportGLB",type:"file",accept:".glb"});importLabel.append(importFile);
 const lightAdd=button("modelingAddLight","光源を追加");
 const controls=node("div",{style:"flex:1 1 230px;min-width:0"}),shape=node("select",{id:"modelingShape"});for(const [v,n] of [["cube","立方体"],["sphere","球体"],["cylinder","円柱"],["cone","円錐"],["plane","平面"],["torus","トーラス"],["glassBlock","デバッグ用ガラスブロック"]])shape.add(new Option(n,v));
 const shapeLabel=node("label",{},"形状 ");shapeLabel.append(shape);const list=node("select",{id:"modelingObjects",size:"5"}),listLabel=node("label",{className:"ipField"},"オブジェクト");listLabel.append(list);
 const fields=node("fieldset",{id:"modelingFields"});fields.append(node("legend",{},"選択オブジェクト"),field("名前","modeling-name","text"));
 for(const [key,label] of [["position","位置"],["rotation","回転（度）"],["scale","拡縮"]]){const group=node("fieldset"),grid=node("div",{className:"ipGrid"});group.append(node("legend",{},label));for(const a of axes)grid.append(field(a.toUpperCase(),`modeling-${key}-${a}`));group.append(grid);fields.append(group);}
 const props=node("div",{className:"ipGrid"});props.append(field("色","modeling-color","color"),field("粗さ","modeling-roughness"),field("金属感","modeling-metalness"),field("発光","modeling-emission"));fields.append(props);
 const lightFields=node("details",{id:"modelingLightFields"});lightFields.append(node("summary",{},"光源設定"));
 const lightType=node("select",{id:"modeling-lightType"});for(const t of ["point","spot","directional"])lightType.add(new Option(t,t));
 lightFields.append(lightType,field("強度","modeling-intensity"),field("範囲","modeling-range"),field("照射角（度）","modeling-angle"));
 fields.append(lightFields,button("modelingApply","変更を適用"));
 const modelSection=node("details",{open:""}),lightSection=node("details",{open:""});
 modelSection.append(node("summary",{},"3Dモデル"),importLabel,shapeLabel,button("modelingAdd","召喚"));
 lightSection.append(node("summary",{},"光源"),lightAdd);
 for(const b of [modelSection,lightSection,listLabel,button("modelingCopy","複製"),button("modelingRemove","削除"),fields])controls.append(b);
 layout.append(preview,controls);body.append(layout,node("p",{id:"modelingStatus",role:"status"},"3Dエンジン起動前"));
 const actions=node("div",{style:"display:flex;gap:6px;flex-wrap:wrap"});for(const [id,label] of [["modelingGLB","GLB保存"],["modelingTimeline","3Dモデルとして追加"],["modelingPNG","透過PNGを追加"],["modelingSave","編集データ保存"],["modelingReset","全消去"]])actions.append(button(id,label));const loadLabel=node("label",{},"編集データ読み込み"),load=node("input",{id:"modelingLoad",type:"file",accept:".json,application/json"});loadLabel.append(load);actions.append(loadLabel);body.append(actions);dialog.append(head,body);doc.body.append(dialog);
  const addButton=(parent,id)=>{if(!parent)return;const b=button(id,"3Dモデル編集室");parent.append(b);openers.push(b);};
  addButton(doc.querySelector('.wsMenu[data-access="t"] .wsMenuItems'),"modelingOpen");
  const mobileBody=doc.querySelector("#mobMoreDialog .mobMoreBody"),mobileAdd=[...(mobileBody?.querySelectorAll("section")||[])].find(section=>section.querySelector("h3")?.textContent==="追加・素材");
  addButton(mobileAdd?.querySelector(".wsMobileAddGrid"),"modelingOpenMobile");
  addButton(doc.querySelector("#wsMobileAddDialog .wsMobileAddGrid"),"modelingOpenAdd");
  return {dialog,open:openers,close,host,status:dialog.querySelector("#modelingStatus")};
}
function glassMaterial(T,r){return new T.MeshPhysicalMaterial({color:r.color,roughness:Math.max(.04,r.roughness),metalness:r.metalness,transmission:1,ior:1.5,thickness:.65,clearcoat:1,clearcoatRoughness:.04,emissive:r.color,emissiveIntensity:r.emission});}
function meshForRow(T,r){
 if(r.shape==="light"){
  const color=new T.Color(r.color),light=r.lightType==="point"?new T.PointLight(color,r.intensity,r.range):r.lightType==="spot"?new T.SpotLight(color,r.intensity,r.range,r.angle*Math.PI/180):new T.DirectionalLight(color,r.intensity);
  const group=new T.Group();group.name=r.name;group.add(light);
  if(light.target){light.target.position.set(0,0,-1);group.add(light.target);}
  group.position.fromArray(r.position);group.rotation.set(...r.rotation.map(T.MathUtils.degToRad));group.scale.fromArray(r.scale);return group;
 }
 if(r.shape==="glb")throw Error("GLBは読み込み済みのモデルを使用してください。");
 const material=r.shape==="glassBlock"?glassMaterial(T,r):new T.MeshStandardMaterial({color:r.color,roughness:r.roughness,metalness:r.metalness,emissive:r.emission>0?r.color:0x000000,emissiveIntensity:r.emission,side:r.shape==="plane"?T.DoubleSide:T.FrontSide});
 const mesh=new T.Mesh(geometry(T,r.shape),material);mesh.name=r.name;mesh.position.fromArray(r.position);mesh.rotation.set(...r.rotation.map(T.MathUtils.degToRad));mesh.scale.fromArray(r.scale);return mesh;
}
function cloneImported(model){
 const copy=model.clone(true),originals=[],copies=[];
 model.traverse(o=>originals.push(o));copy.traverse(o=>copies.push(o));
 const mapping=new Map(originals.map((o,i)=>[o,copies[i]]));
 for(let i=0;i<originals.length;i++){
  const src=originals[i],dst=copies[i];if(!src.isSkinnedMesh)continue;
  dst.skeleton=src.skeleton.clone();
  dst.skeleton.bones=src.skeleton.bones.map(b=>mapping.get(b)||b);
  dst.bind(dst.skeleton,src.bindMatrix);
 }
 return copy;
}
async function exportModelFile(data,name){
 const rows=decode(data);if(!rows.length)throw Error("3D図形がありません。");
 const [T,{GLTFExporter}]=await Promise.all([import("three"),import("three/addons/exporters/GLTFExporter.js")]);
 const group=new T.Group(),imports=[];
 try{
  for(const row of rows){
   if(row.shape==="glb"){
    const bytes=Uint8Array.from(atob(row.source),c=>c.charCodeAt(0));
    const asset=await root.TokieModelPreview.loadModel(new File([bytes],"import.glb"));imports.push(asset);
    const wrapper=new T.Group();wrapper.name=row.name;wrapper.add(asset.model);
    wrapper.position.fromArray(row.position);wrapper.rotation.set(...row.rotation.map(T.MathUtils.degToRad));wrapper.scale.fromArray(row.scale);group.add(wrapper);
   }else group.add(meshForRow(T,row));
  }
  group.updateMatrixWorld(true);
  const bytes=await new GLTFExporter().parseAsync(group,{binary:true,onlyVisible:true});
  return new File([bytes],name,{type:"model/gltf-binary"});
 }finally{for(const mesh of group.children){mesh.geometry?.dispose();mesh.material?.dispose();}for(const asset of imports)asset.dispose();}
}
function setup({dialog,open,close,host,status,canOpen,onCapture,onAddModel}){
 const q=id=>dialog.querySelector("#"+id),list=q("modelingObjects"),shape=q("modelingShape"),fields=q("modelingFields");
 const importFile=q("modelingImportGLB"),lightAdd=q("modelingAddLight");
 const add=q("modelingAdd"),copy=q("modelingCopy"),remove=q("modelingRemove"),apply=q("modelingApply"),reset=q("modelingReset"),save=q("modelingSave"),load=q("modelingLoad"),glb=q("modelingGLB"),png=q("modelingPNG"),timeline=q("modelingTimeline");
 if(![...shape.options].some(o=>o.value==="glassBlock"))shape.add(new Option("デバッグ用ガラスブロック","glassBlock"));
 let rows=[],selected=null,next=1,s=null,epoch=0,busy=false;
 const msg=t=>status.textContent=t,current=()=>rows.find(r=>r.id===selected);
 function setButtons(){const ready=!!s&&!busy,has=!!current();for(const b of [copy,remove,apply])b.disabled=!ready||!has;add.disabled=!ready||rows.length>=limit;for(const b of [save,glb,png,timeline])b.disabled=!ready||!rows.length;load.disabled=!ready;importFile.disabled=!ready||rows.length>=limit;lightAdd.disabled=!ready||rows.length>=limit;reset.disabled=!ready;fields.disabled=!ready||!has;list.disabled=!ready;}
 function fill(){list.replaceChildren(...rows.map(r=>new Option(r.name,String(r.id))));list.value=selected===null?"":String(selected);const r=current();q("modelingLightFields").hidden=r?.shape!=="light";if(r?.shape==="light")for(const k of ["lightType","intensity","range","angle"])q("modeling-"+k).value=r[k];
 for(const k of ["color","roughness","metalness","emission"])q("modeling-"+k).disabled=r?.shape==="glb";
 if(r){for(const k of ["name","color","roughness","metalness","emission"])q("modeling-"+k).value=r[k];for(const k of ["position","rotation","scale"])axes.forEach((a,i)=>q("modeling-"+k+"-"+a).value=r[k][i]);}setButtons();}
 function disposeMeshes(group){for(const o of [...group.children]){group.remove(o);if(!o.userData.sharedImport){o.geometry?.dispose();o.material?.dispose();}}}
 function rebuild(){if(!s)return;const {T,group,box}=s;box.visible=false;disposeMeshes(group);
  for(const r of rows){let mesh;
   if(r.shape==="glb"){
    const asset=s.imports.get(r.source);if(!asset)throw Error("GLBを読み込めませんでした。");
    mesh=new T.Group();mesh.userData.sharedImport=true;mesh.add(s.cloneModel(asset.model));
    mesh.name=r.name;mesh.position.fromArray(r.position);mesh.rotation.set(...r.rotation.map(T.MathUtils.degToRad));mesh.scale.fromArray(r.scale);
   }else mesh=meshForRow(T,r);
   group.add(mesh);if(r.id===selected){box.setFromObject(mesh);box.visible=true;}}
  fill();
 }
 function release(){epoch++;busy=false;if(s){for(const a of s.imports.values())a.dispose();s.renderer.setAnimationLoop(null);s.controls.dispose();disposeMeshes(s.group);s.box.geometry.dispose();s.box.material.dispose();s.grid.geometry.dispose();s.grid.material.dispose();s.renderer.dispose();s.renderer.forceContextLoss();s=null;}host.replaceChildren();setButtons();}
 async function start(){
  const token=++epoch;busy=true;setButtons();msg("3Dエンジン読み込み中…");
  let renderer=null,controls=null;
  try{const [T,{OrbitControls},{GLTFExporter}]=await Promise.all([import("three"),import("three/addons/controls/OrbitControls.js"),import("three/addons/exporters/GLTFExporter.js")]);if(token!==epoch)return;
   const scene=new T.Scene(),group=new T.Group();scene.add(group);
   const grid=new T.GridHelper(20,20,0x909090,0x505050);grid.position.y=-.51;scene.add(grid);
   const box=new T.BoxHelper(new T.Object3D(),0xffc44c);box.visible=false;scene.add(box);
   const camera=new T.PerspectiveCamera(45,1,.01,1000);camera.position.set(4,3,5);
   renderer=new T.WebGLRenderer({alpha:true,antialias:true,preserveDrawingBuffer:true});renderer.setPixelRatio(1);renderer.setSize(768,768,false);renderer.setClearColor(0,0);renderer.domElement.style.cssText="display:block;width:100%;height:100%;object-fit:contain;touch-action:none";
   controls=new OrbitControls(camera,renderer.domElement);controls.enableDamping=true;controls.minDistance=.15;controls.maxDistance=300;controls.update();
   scene.add(new T.HemisphereLight(0xffffff,0x777788,2));const light=new T.DirectionalLight(0xffffff,3);light.position.set(3,5,4);scene.add(light);
   s={T,GLTFExporter,scene,group,grid,box,camera,renderer,controls,imports:new Map(),cloneModel:cloneImported};host.replaceChildren(renderer.domElement);renderer=null;controls=null;
   rebuild();s.renderer.setAnimationLoop(()=>{if(s){s.controls.update();s.renderer.render(s.scene,s.camera);}});msg("形状を召喚して編集できます。");
  }catch(e){if(token===epoch){release();msg("3Dエンジン起動失敗: "+e.message);}}
  finally{controls?.dispose();if(renderer){renderer.dispose();renderer.forceContextLoss();}if(token===epoch){busy=false;setButtons();}}
 }
 function edit(fn){if(!s||busy)return;try{fn();rebuild();msg(rows.length+" 個の形状");}catch(e){msg(e.message);}}
 function values(r){const out={...r};for(const k of ["name","color"])out[k]=q("modeling-"+k).value;for(const k of ["roughness","metalness","emission"])out[k]=q("modeling-"+k).valueAsNumber;for(const k of ["position","rotation","scale"])out[k]=axes.map(a=>q("modeling-"+k+"-"+a).valueAsNumber);if(r.shape==="light")for(const k of ["lightType","intensity","range","angle"])out[k]=k==="lightType"?q("modeling-"+k).value:q("modeling-"+k).valueAsNumber;
 return normalize(out);}
 function download(blob,name){const url=URL.createObjectURL(blob),a=document.createElement("a");a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),10000);}
 for(const opener of (Array.isArray(open)?open:[open]))opener.addEventListener("click",()=>{if(!canOpen()){msg("通常の編集可能なプロジェクトで利用してください。");return;}if(!dialog.open){const parent=opener.closest("dialog");if(parent?.open)parent.close();dialog.showModal();void start();}});
 close.onclick=()=>dialog.close();dialog.addEventListener("close",release);
 list.onchange=()=>edit(()=>{selected=Number(list.value)||null;});
 async function importSource(source,local){
  if(local.imports.has(source))return;
  const binary=atob(source),bytes=Uint8Array.from(binary,c=>c.charCodeAt(0));
  const asset=await root.TokieModelPreview.loadModel(new File([bytes],"import.glb",{type:"model/gltf-binary"}));
  if(s!==local){asset.dispose();throw Error("編集室が閉じられました。");}
  local.imports.set(source,asset);
 }
 importFile.onchange=async()=>{
  const file=importFile.files[0];importFile.value="";if(!file||!s||busy)return;
  const local=s;busy=true;setButtons();try{
   if(file.size>32*1024*1024)throw Error("GLBは32MiB以下にしてください。");
   const bytes=new Uint8Array(await file.arrayBuffer());let binary="";
   for(let i=0;i<bytes.length;i+=8192)binary+=String.fromCharCode(...bytes.subarray(i,i+8192));
   const source=btoa(binary);await importSource(source,local);if(s!==local)return;
   const r=normalize({...fresh("cube",next++),shape:"glb",source,name:file.name.slice(0,80)});
   rows.push(r);selected=r.id;rebuild();msg("GLBを読み込みました。");
  }catch(e){msg(e.message);}finally{if(s===local){busy=false;setButtons();}}
 };
 lightAdd.onclick=()=>edit(()=>{if(rows.length>=limit)throw Error("上限です。");
  const r=normalize({...fresh("cube",next++),shape:"light",name:"光源 "+(next-1),lightType:"spot",intensity:10,range:0,angle:45});
  rows.push(r);selected=r.id;
 });
 add.onclick=()=>edit(()=>{if(rows.length>=limit)throw Error("形状は最大128個です。");const r=fresh(shape.value,next++);rows.push(r);selected=r.id;});
 copy.onclick=()=>edit(()=>{const r=current();if(!r||rows.length>=limit)throw Error("複製できません。");const d=normalize({...r,id:next++,name:r.name.slice(0,75)+" copy",position:[Math.min(100,r.position[0]+.25),...r.position.slice(1)]});rows.push(d);selected=d.id;});
 remove.onclick=()=>edit(()=>{rows=rows.filter(r=>r.id!==selected);selected=rows[0]?.id??null;});
 apply.onclick=()=>edit(()=>{const r=current();if(r)rows[rows.indexOf(r)]=values(r);});
 reset.onclick=()=>edit(()=>{if(rows.length&&!confirm("すべての形状を削除しますか？"))return;rows=[];selected=null;next=1;});
 save.onclick=()=>{if(s&&!busy&&rows.length)download(new Blob([JSON.stringify({schema:"tokie-model/1",objects:rows},null,2)],{type:"application/json"}),"model.tkiemodel.json");};
 load.onchange=async()=>{const f=load.files[0];load.value="";if(!f||!s||busy)return;const token=epoch;busy=true;setButtons();try{if(f.size>64*1024*1024)throw Error("モデルデータは64MiB以下です。");const result=decode(JSON.parse(await f.text()));if(token!==epoch)return;if(rows.length&&!confirm("現在のモデルを置き換えますか？"))return;for(const r of result)if(r.shape==="glb")await importSource(r.source,s);if(token!==epoch)return;rows=result;next=Math.max(0,...rows.map(r=>r.id))+1;if(!Number.isSafeInteger(next)||next>=Number.MAX_SAFE_INTEGER){rows=rows.map((r,i)=>({...r,id:i+1}));next=rows.length+1;}selected=rows[0]?.id??null;rebuild();msg("モデルデータを読み込みました。");}catch(e){if(token===epoch)msg(e.message);}finally{if(token===epoch){busy=false;setButtons();}}};
 async function output(kind){if(!s||busy||!rows.length)return;const local=s,token=epoch;busy=true;setButtons();try{
  if(kind==="timeline"){const bytes=await new local.GLTFExporter().parseAsync(local.group,{binary:true,onlyVisible:true});if(token!==epoch)return;if(!canOpen())throw Error("タイムラインに追加できません。");await onAddModel(new File([bytes],"tokie-model.glb",{type:"model/gltf-binary"}));if(token===epoch){msg("3Dモデルをタイムラインに追加しました。");dialog.close();}}else if(kind==="glb"){const bytes=await new local.GLTFExporter().parseAsync(local.group,{binary:true,onlyVisible:true});if(token!==epoch)return;download(new Blob([bytes],{type:"model/gltf-binary"}),"tokie-model.glb");msg("GLBを保存しました。");}
  else{if(!canOpen())throw Error("タイムラインに追加できません。");local.grid.visible=false;local.box.visible=false;local.renderer.render(local.scene,local.camera);let blob;try{blob=await new Promise((res,rej)=>local.renderer.domElement.toBlob(b=>b?res(b):rej(Error("PNG生成失敗")),"image/png"));}finally{local.grid.visible=true;local.box.visible=!!current();}if(token!==epoch)return;if(!canOpen())throw Error("タイムラインに追加できません。");await onCapture(new File([blob],"tokie-model.png",{type:"image/png"}));if(token===epoch)msg("透過PNGをタイムラインに追加しました。");}
 }catch(e){if(token===epoch)msg(e.message);}finally{if(token===epoch){busy=false;setButtons();}}}
 glb.onclick=()=>void output("glb");timeline.onclick=()=>void output("timeline");png.onclick=()=>void output("png");fill();
}
const api={shapes,normalize,decode,fresh,geometry,glassMaterial,meshForRow,exportModelFile,mount,setup};if(typeof module==="object"&&module.exports)module.exports=api;else root.TokieModeling=api;
})(globalThis);
