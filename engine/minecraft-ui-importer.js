/* Local, bounded ZIP reader. Never executes JAR code or extracts to disk. */
const TokieMinecraftUI=(()=>{
"use strict";
const MAX_ARCHIVE=128*1024*1024,MAX_PNG=8*1024*1024;
const pngPath=/^assets\/[a-z0-9_.-]+\/textures\/gui\/(?:[a-z0-9_.-]+\/)*[a-z0-9_.-]+\.png$/;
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
  if(!pngPath.test(path)||path.split("/").some(x=>x==="."||x===".."))continue;
  if(seen.has(path))fail();seen.add(path);
  if(flags&0x2041||![0,8].includes(method)||raw<33||raw>MAX_PNG||packed>MAX_PNG||offset+30>start)continue;
  if(rows.length>=10000)throw Error("GUI素材数上限10000");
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
 const signature=[137,80,78,71,13,10,26,10];
 if(!signature.every((x,i)=>bytes[i]===x)||ascii(bytes.subarray(12,16))!=="IHDR")fail();
 const p=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength),w=p.getUint32(16),h=p.getUint32(20);
 if(p.getUint32(8)!==13||!w||!h||w>4096||h>4096||w*h>16777216)throw Error("PNG画像サイズ上限を超えています。");
 return bytes;
}
function open({blocked,insert}){
 const dialog=document.createElement("dialog");dialog.className="codeDialog";dialog.setAttribute("aria-label","Minecraft UI Importer");
 const head=document.createElement("div");head.className="codeHead";
 const title=document.createElement("strong");title.textContent="Minecraft UI Importer";
 const close=document.createElement("button");close.textContent="閉じる";head.append(title,close);
 const body=document.createElement("div");body.className="codeBody";
 const file=document.createElement("input");file.type="file";file.accept=".jar,.zip";file.setAttribute("aria-label","Minecraft JAR / ZIP");
 const search=document.createElement("input");search.type="search";search.placeholder="GUI素材を検索";search.setAttribute("aria-label","GUI素材検索");
 const select=document.createElement("select");select.size=8;select.style.width="100%";select.setAttribute("aria-label","GUI素材");
 const preview=document.createElement("img");preview.alt="選択素材のプレビュー";preview.style.cssText="display:block;max-width:100%;max-height:25vh;object-fit:contain;image-rendering:pixelated";
 const status=document.createElement("p");status.setAttribute("role","status");status.setAttribute("aria-live","polite");
 const button=document.createElement("button");button.textContent="選択素材をタイムラインに追加";button.disabled=true;
 body.append(file,search,select,preview,button,status);dialog.append(head,body);document.body.append(dialog);
 let buffer=null,rows=[],archiveToken=0,previewToken=0,url=null,chosen=null,adding=false,closed=false;
 function clear(){previewToken++;chosen=null;button.disabled=true;preview.removeAttribute("src");if(url){URL.revokeObjectURL(url);url=null;}}
 function fill(){clear();select.replaceChildren();const q=search.value.toLowerCase();for(const row of rows.filter(r=>r.path.includes(q))){const opt=new Option(row.path.replace(/^assets\/[^/]+\/textures\/gui\//,""),row.path);select.append(opt);}select.selectedIndex=-1;status.textContent=select.options.length+" 件のGUI素材";}
 file.onchange=async()=>{const token=++archiveToken;clear();buffer=null;rows=[];select.replaceChildren();const f=file.files?.[0];if(!f)return;try{if(f.size>MAX_ARCHIVE)throw Error("JAR/ZIPの上限は128MiBです。");status.textContent="読み込み中…";const data=await f.arrayBuffer();if(closed||token!==archiveToken)return;rows=index(data);buffer=data;fill();}catch(e){if(!closed&&token===archiveToken)status.textContent=e.message;}};
 search.oninput=fill;
 select.onchange=async()=>{clear();const token=previewToken,row=rows.find(r=>r.path===select.value);if(!buffer||!row)return;try{const bytes=await extract(buffer,row);if(closed||token!==previewToken)return;chosen=new File([bytes],row.path.replace(/^assets\//,"").replaceAll("/","__"),{type:"image/png"});url=URL.createObjectURL(chosen);preview.src=url;button.disabled=false;status.textContent=row.path;}catch(e){if(!closed&&token===previewToken)status.textContent=e.message;}};
 button.onclick=async()=>{if(adding||!chosen)return;try{if(blocked())throw Error("現在の編集状態では追加できません。");adding=true;button.disabled=true;file.disabled=search.disabled=select.disabled=true;await insert(chosen);if(!closed)dialog.close();}catch(e){if(!closed)status.textContent=e.message;}finally{adding=false;if(!closed){button.disabled=!chosen;file.disabled=search.disabled=select.disabled=false;}}};
 close.onclick=()=>dialog.close();dialog.addEventListener("cancel",e=>{if(adding)e.preventDefault();});dialog.addEventListener("close",()=>{closed=true;archiveToken++;clear();buffer=null;rows=[];dialog.remove();},{once:true});
 dialog.showModal();
}
return Object.freeze({index,extract,crc32,open});
})();
if(typeof module!=="undefined"&&module.exports)module.exports=TokieMinecraftUI;
