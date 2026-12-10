/* Local, bounded ZIP reader. Never executes JAR code or extracts to disk. */
const TokieMinecraftUI=(()=>{
"use strict";
const MAX_ARCHIVE=128*1024*1024,MAX_PNG=8*1024*1024,MAX_AUDIO=64*1024*1024,MAX_INDEX=16*1024*1024;
const pngPath=/^assets\/[a-z0-9_.-]+\/textures\/gui\/(?:[a-z0-9_.-]+\/)*[a-z0-9_.-]+\.png$/;
const particlePath=/^assets\/[a-z0-9_.-]+\/textures\/particle\/(?:[a-z0-9_.-]+\/)*[a-z0-9_.-]+\.png$/;
const oggPath=/^assets\/[a-z0-9_.-]+\/sounds\/(?:[a-z0-9_.-]+\/)*[a-z0-9_.-]+\.ogg$/;
const logicalAudio=/^[a-z0-9_.-]+\/sounds\/(?:[a-z0-9_.-]+\/)*[a-z0-9_.-]+\.ogg$/;
const safePath=p=>!p.split("/").some(x=>x==="."||x==="..");
const fail=()=>{throw Error("ZIP/JAR形式が不正、または未対応です。");};
function ascii(bytes){return Array.from(bytes,b=>String.fromCharCode(b)).join("");}
function index(buffer){
 const b=new Uint8Array(buffer),v=new DataView(buffer),n=b.length;
 if(n<22||n>MAX_ARCHIVE)fail();
 let e=-1;
 for(let i=n-22;i>=Math.max(0,n-65557);i--)if(v.getUint32(i,true)===0x06054b50&&i+22+v.getUint16(i+20,true)===n){e=i;break;}
 if(e<0)fail();
 const count=v.getUint16(e+10,true),size=v.getUint32(e+12,true),start=v.getUint32(e+16,true);
 if(v.getUint16(e+4,true)||v.getUint16(e+6,true)||count!==v.getUint16(e+8,true)||count===65535||start+size!==e)fail();
 let at=start;const rows=[],seen=new Set();
 for(let i=0;i<count;i++){
  if(at+46>e||v.getUint32(at,true)!==0x02014b50)fail();
  const flags=v.getUint16(at+8,true),method=v.getUint16(at+10,true),crc=v.getUint32(at+16,true),packed=v.getUint32(at+20,true),raw=v.getUint32(at+24,true),nl=v.getUint16(at+28,true),xl=v.getUint16(at+30,true),cl=v.getUint16(at+32,true),disk=v.getUint16(at+34,true),offset=v.getUint32(at+42,true),next=at+46+nl+xl+cl;
  if(next>e||disk)fail();
  const path=ascii(b.subarray(at+46,at+46+nl));at=next;
  const audio=oggPath.test(path),max=audio?MAX_AUDIO:MAX_PNG;
  if((!audio&&!pngPath.test(path)&&!particlePath.test(path))||!safePath(path))continue;
  if(seen.has(path))fail();seen.add(path);
  if(flags&0x2041||![0,8].includes(method)||raw<(audio?27:33)||raw>max||packed>max||offset+30>start)continue;
  if(rows.length>=10000)throw Error("素材数上限10000");
  rows.push({path,flags,method,crc,packed,raw,offset,start});
 }
 if(at!==e)fail();
 return rows.sort((a,b)=>a.path.localeCompare(b.path));
}
function crc32(bytes){
 let c=0xffffffff;
 for(const x of bytes){c^=x;for(let i=0;i<8;i++)c=(c>>>1)^((c&1)?0xedb88320:0);}
 return (c^0xffffffff)>>>0;
}
async function extract(buffer,row){
 const v=new DataView(buffer),b=new Uint8Array(buffer),o=row.offset;
 if(o<0||o+30>row.start||v.getUint32(o,true)!==0x04034b50||v.getUint16(o+6,true)!==row.flags||v.getUint16(o+8,true)!==row.method)fail();
 const nl=v.getUint16(o+26,true),xl=v.getUint16(o+28,true),start=o+30+nl+xl;
 if(start+row.packed>row.start||ascii(b.subarray(o+30,o+30+nl))!==row.path)fail();
 let bytes=b.subarray(start,start+row.packed);
 if(row.method===8){
  if(typeof DecompressionStream!=="function")throw Error("このブラウザはZIP展開に未対応です。");
  const stream=new Blob([bytes]).stream().pipeThrough(new DecompressionStream("deflate-raw")),reader=stream.getReader();
  const out=new Uint8Array(row.raw);let length=0;
  try{while(true){const {done,value}=await reader.read();if(done)break;if(length+value.length>out.length){await reader.cancel();fail();}out.set(value,length);length+=value.length;}}finally{reader.releaseLock();}
  if(length!==out.length)fail();bytes=out;
 }
 if(bytes.length!==row.raw||crc32(bytes)!==row.crc)fail();
 if(oggPath.test(row.path)){validateOgg(bytes);return bytes;}
 const signature=[137,80,78,71,13,10,26,10];
 if(!signature.every((x,i)=>bytes[i]===x)||ascii(bytes.subarray(12,16))!=="IHDR")fail();
 const p=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength),w=p.getUint32(16),h=p.getUint32(20);
 if(p.getUint32(8)!==13||!w||!h||w>4096||h>4096||w*h>16777216)throw Error("PNG画像サイズ上限を超えています。");
 return bytes;
}
function validateOgg(bytes){
 if(bytes.length<27||bytes.length>MAX_AUDIO||ascii(bytes.subarray(0,4))!=="OggS"||bytes[4]!==0||27+bytes[26]>bytes.length)throw Error("OGG形式が不正です。");
}
function assetFolder(files){
 const indexes=new Map(),objects=new Map();let root=null;
 for(const f of files){
  const path=f.webkitRelativePath||"";
  const i=path.match(/^([^/]+)\/indexes\/([a-zA-Z0-9_.-]+\.json)$/),o=path.match(/^([^/]+)\/objects\/([a-f0-9]{2})\/([a-f0-9]{40})$/);
  if(!i&&!o)continue;
  const r=(i||o)[1];if(root!==null&&root!==r)throw Error("単一のassetsフォルダを選択してください。");root=r;
  if(i&&f.size<=MAX_INDEX)indexes.set(i[2],f);
  if(o&&o[2]===o[3].slice(0,2))objects.set(o[3],f);
 }
 if(!indexes.size)throw Error("assets/indexes に対応するJSONがありません。");
 return {indexes,objects};
}
function assetIndex(data,objects){
 if(!data||typeof data!=="object"||!data.objects||typeof data.objects!=="object"||Array.isArray(data.objects))throw Error("アセットインデックスの形式が不正です。");
 const rows=[];let missing=0;
 for(const [path,entry] of Object.entries(data.objects)){
  if(!logicalAudio.test(path)||!safePath(path))continue;
  if(!entry||typeof entry.hash!=="string"||!/^[a-f0-9]{40}$/.test(entry.hash)||!Number.isSafeInteger(entry.size)||entry.size<27||entry.size>MAX_AUDIO)continue;
  const f=objects.get(entry.hash);
  if(!f||f.size!==entry.size){missing++;continue;}
  if(rows.length>=10000)throw Error("音源数上限10000");
  rows.push({path:"assets/"+path,hash:entry.hash,file:f});
 }
 return {rows:rows.sort((a,b)=>a.path.localeCompare(b.path)),missing};
}
async function extractAsset(row){
 const bytes=new Uint8Array(await row.file.arrayBuffer());validateOgg(bytes);
 if(globalThis.crypto?.subtle){
  const hash=Array.from(new Uint8Array(await globalThis.crypto.subtle.digest("SHA-1",bytes)),v=>v.toString(16).padStart(2,"0")).join("");
  if(hash!==row.hash)throw Error("音源のハッシュが一致しません。");
 }
 return bytes;
}
async function spriteFromFile(file){
 const url=URL.createObjectURL(file);
 try{
  const img=new Image();await new Promise((resolve,reject)=>{img.onload=resolve;img.onerror=()=>reject(Error("粒子画像を読み込めません。"));img.src=url;});
  if(img.naturalWidth>64||img.naturalHeight>64||!img.naturalWidth||!img.naturalHeight)throw Error("粒子画像は64×64以内の単体スプライトを選択してください。");
  const c=document.createElement("canvas");c.width=img.naturalWidth;c.height=img.naturalHeight;const ctx=c.getContext("2d");ctx.drawImage(img,0,0);
  return c.width+"x"+c.height+":"+Array.from(ctx.getImageData(0,0,c.width,c.height).data,x=>x.toString(16).padStart(2,"0")).join("");
 }finally{URL.revokeObjectURL(url);}
}
function open({blocked,insert,insertParticle,allowed}){
 if(!allowed?.("ui"))throw Error("Minecraftプラグインを有効にしてください。");
 const available=row=>allowed("ui")&&(oggPath.test(row.path)?allowed("audio"):particlePath.test(row.path)?allowed("particle"):true);
 const dialog=document.createElement("dialog");dialog.className="codeDialog";dialog.setAttribute("aria-label","Minecraft UI Importer");
 const head=document.createElement("div");head.className="codeHead";
 const title=document.createElement("strong");title.textContent="Minecraft UI / Audio / Particle Importer";
 const close=document.createElement("button");close.textContent="閉じる";head.append(title,close);
 const body=document.createElement("div");body.className="codeBody";
 const file=document.createElement("input");file.type="file";file.accept=".jar,.zip";file.setAttribute("aria-label","Minecraft JAR / ZIP");
 const folder=document.createElement("input");folder.type="file";folder.setAttribute("webkitdirectory","");folder.multiple=true;folder.setAttribute("aria-label","Minecraft assetsフォルダ");
 const folderLabel=document.createElement("label");folderLabel.textContent="Minecraft assetsフォルダ（音源） ";folderLabel.append(folder);folderLabel.hidden=!allowed("audio");
 const indexes=document.createElement("select");indexes.setAttribute("aria-label","アセットインデックス");indexes.hidden=true;
 const filter=document.createElement("select");filter.setAttribute("aria-label","素材種類");for(const [v,t] of [["all","すべて"],["image","GUI画像"],["audio","音源（SE・BGM）"],["particle","3Dパーティクル"]])if(v!=="audio"&&v!=="particle"||allowed(v))filter.append(new Option(t,v));
 const search=document.createElement("input");search.type="search";search.placeholder="素材名で検索";search.setAttribute("aria-label","素材検索");
 const select=document.createElement("select");select.size=8;select.style.width="100%";select.setAttribute("aria-label","Minecraft素材");
 const preview=document.createElement("img");preview.alt="選択素材のプレビュー";preview.style.cssText="display:block;max-width:100%;max-height:25vh;object-fit:contain;image-rendering:pixelated";
 const audio=document.createElement("audio");audio.controls=true;audio.preload="metadata";audio.hidden=true;audio.style.width="100%";
 const status=document.createElement("p");status.setAttribute("role","status");status.setAttribute("aria-live","polite");
 const button=document.createElement("button");button.textContent="選択素材をタイムラインに追加";button.disabled=true;
 body.append(file,folderLabel,indexes,filter,search,select,preview,audio,button,status);dialog.append(head,body);document.body.append(dialog);
 let buffer=null,rows=[],archiveToken=0,previewToken=0,url=null,chosen=null,chosenParticle=false,adding=false,closed=false,local=null,missing=0;
 function clear(){previewToken++;chosen=null;chosenParticle=false;button.textContent="選択素材をタイムラインに追加";button.disabled=true;preview.removeAttribute("src");preview.hidden=true;audio.onloadedmetadata=audio.onerror=null;audio.pause();audio.removeAttribute("src");audio.load();audio.hidden=true;if(url){URL.revokeObjectURL(url);url=null;}}
 function fill(){clear();select.replaceChildren();const q=search.value.toLowerCase();for(const row of rows.filter(r=>available(r)&&r.path.includes(q)&&(filter.value==="all"||filter.value==="audio"&&oggPath.test(r.path)||filter.value==="particle"&&particlePath.test(r.path)||filter.value==="image"&&pngPath.test(r.path)))){const opt=new Option(row.path.replace(/^assets\/[^/]+\/(?:textures\/gui|textures\/particle|sounds)\//,""),row.path);select.append(opt);}select.selectedIndex=-1;status.textContent=select.options.length+" 件の素材"+(missing?" / 未ダウンロード・不一致 "+missing+" 件":"");}
 function reset(){const token=++archiveToken;clear();buffer=null;rows=[];missing=0;select.replaceChildren();return token;}
 file.onchange=async()=>{const token=reset();local=null;folder.value="";indexes.hidden=true;indexes.replaceChildren();const f=file.files?.[0];if(!f)return;try{if(f.size>MAX_ARCHIVE)throw Error("JAR/ZIPの上限は128MiBです。");status.textContent="読み込み中…";const data=await f.arrayBuffer();if(closed||token!==archiveToken)return;rows=index(data);buffer=data;fill();}catch(e){if(!closed&&token===archiveToken)status.textContent=e.message;}};
 async function loadIndex(){const token=reset(),f=local?.indexes.get(indexes.value);if(!f)return;try{status.textContent="音源一覧を読み込み中…";const data=JSON.parse(await f.text());if(closed||token!==archiveToken)return;const result=assetIndex(data,local.objects);rows=result.rows;missing=result.missing;fill();}catch(e){if(!closed&&token===archiveToken)status.textContent=e.message;}}
 folder.onchange=()=>{if(!allowed("audio"))return;reset();file.value="";local=null;indexes.hidden=true;indexes.replaceChildren();try{local=assetFolder(folder.files||[]);for(const name of [...local.indexes.keys()].sort((a,b)=>b.localeCompare(a,undefined,{numeric:true})))indexes.append(new Option(name,name));indexes.hidden=false;filter.value="audio";void loadIndex();}catch(e){status.textContent=e.message;}};
 indexes.onchange=loadIndex;search.oninput=filter.onchange=fill;
 select.onchange=async()=>{clear();const token=previewToken,row=rows.find(r=>r.path===select.value);if(!row||!available(row))return;try{const bytes=row.file?await extractAsset(row):await extract(buffer,row);if(closed||token!==previewToken||!available(row))return;const sound=oggPath.test(row.path);chosenParticle=particlePath.test(row.path);if(chosenParticle)button.textContent="3Dパーティクルとして追加";chosen=new File([bytes],row.path.replace(/^assets\//,"").replaceAll("/","__"),{type:sound?"audio/ogg":"image/png"});url=URL.createObjectURL(chosen);status.textContent=row.path;if(sound){audio.hidden=false;audio.onloadedmetadata=()=>{if(!closed&&token===previewToken){if(Number.isFinite(audio.duration)&&audio.duration>0){button.disabled=false;status.textContent=row.path+" / "+audio.duration.toFixed(2)+" 秒";}else status.textContent="音源の長さを取得できません。";}};audio.onerror=()=>{if(!closed&&token===previewToken){button.disabled=true;status.textContent="この環境ではOGG音源を再生できません。";}};audio.src=url;}else{preview.hidden=false;preview.src=url;button.disabled=false;}}catch(e){if(!closed&&token===previewToken)status.textContent=e.message;}};
 button.onclick=async()=>{if(adding||!chosen||button.disabled)return;try{if(blocked())throw Error("現在の編集状態では追加できません。");adding=true;button.disabled=true;close.disabled=file.disabled=folder.disabled=indexes.disabled=filter.disabled=search.disabled=select.disabled=true;audio.pause();if(chosenParticle){if(!insertParticle)throw Error("本体のパーティクル対応が必要です。");const sprite=await spriteFromFile(chosen);if(blocked())throw Error("編集状態が変わりました。");await insertParticle(sprite,chosen.name);}else await insert(chosen);if(!closed)dialog.close();}catch(e){if(!closed)status.textContent=e.message;}finally{adding=false;if(!closed){button.disabled=!chosen;close.disabled=file.disabled=folder.disabled=indexes.disabled=filter.disabled=search.disabled=select.disabled=false;}}};
 close.onclick=()=>{if(!adding)dialog.close();};dialog.addEventListener("cancel",e=>{if(adding)e.preventDefault();});dialog.addEventListener("close",()=>{closed=true;archiveToken++;clear();buffer=null;rows=[];local=null;dialog.remove();},{once:true});
 preview.hidden=true;
 dialog.showModal();
}
return Object.freeze({index,extract,crc32,validateOgg,assetFolder,assetIndex,extractAsset,open});
})();
if(typeof module!=="undefined"&&module.exports)module.exports=TokieMinecraftUI;
