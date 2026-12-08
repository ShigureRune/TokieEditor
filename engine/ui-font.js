/* UI fonts only: never register names in the subtitle font registry. */
const TokieUIFont=(()=>{
"use strict";
const MAX_BYTES=32*1024*1024,DB="tokie-ui-font",STORE="settings",KEY="active";
function fontName(value){
 const name=String(value??"").trim();
 if(!name||name.length>200||/[\u0000-\u001f\u007f]/.test(name))throw Error("フォント名を確認してください。");
 return name;
}
function quoted(name){return '"'+fontName(name).replace(/\\/g,"\\\\").replace(/"/g,'\\"')+'"';}
function fontStack(name,fallback){return quoted(name)+", "+fallback;}
function validateFile(file){
 if(!file||!file.size||file.size>MAX_BYTES||!/\.(ttf|otf|woff2?)$/i.test(file.name))throw Error("TTF・OTF・WOFF・WOFF2（32 MiB以下）を選んでください。");
 return file;
}
function openDB(){return new Promise((resolve,reject)=>{
 const r=indexedDB.open(DB,1);
 r.onupgradeneeded=()=>{if(!r.result.objectStoreNames.contains(STORE))r.result.createObjectStore(STORE);};
 r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);r.onblocked=()=>reject(Error("フォント設定の保存領域を開けません。"));
});}
async function access(mode,fn){
 const db=await openDB();try{return await new Promise((resolve,reject)=>{
 const tx=db.transaction(STORE,mode),req=fn(tx.objectStore(STORE));
 tx.oncomplete=()=>resolve(req.result);tx.onerror=()=>reject(tx.error||req.error);tx.onabort=()=>reject(tx.error||Error("保存が中断されました。"));
 });}finally{db.close();}
}
function setup(){
 const root=document.documentElement,open=document.getElementById("wsUIFontOpen");if(!open)return;
 const fallback=getComputedStyle(root).getPropertyValue("--ws-ui-font").trim()||'system-ui, sans-serif';
 const dlg=document.createElement("dialog");dlg.id="wsUIFontDialog";dlg.className="codeDialog";dlg.setAttribute("aria-labelledby","wsUIFontTitle");
 dlg.innerHTML='<div class="codeHead"><strong id="wsUIFontTitle">UIフォント設定</strong><button type="button" id="wsUIFontClose">閉じる</button></div><div class="codeBody"><p>メニューや設定画面だけに適用します。動画内の字幕・プロジェクトのフォントは変わりません。</p><label class="ipField">フォント名<input id="wsUIFontName" list="wsUIFontNames" maxlength="200" placeholder="例：Noto Sans JP"></label><datalist id="wsUIFontNames"></datalist><button type="button" id="wsUIFontDetect">端末のフォント一覧を取得</button><button type="button" id="wsUIFontUseName">指定した名前を適用</button><label class="ipField">フォントファイル（TTF / OTF / WOFF / WOFF2）<input type="file" id="wsUIFontFile" accept=".ttf,.otf,.woff,.woff2"></label><button type="button" id="wsUIFontUseFile">ファイルを適用</button><p id="wsUIFontCurrent"></p><div id="wsUIFontSample">時描 TokieEditor — ファイル 編集 表示 0123456789</div><p id="wsUIFontStatus" role="status"></p></div><div class="codeActions"><button type="button" id="wsUIFontReset">標準フォントに戻す</button></div>';
 document.body.append(dlg);const by=id=>document.getElementById(id),name=by("wsUIFontName"),file=by("wsUIFontFile"),status=by("wsUIFontStatus"),current=by("wsUIFontCurrent");
 let active=null,face=null,busy=false,serial=0;
 function choices(values){const list=by("wsUIFontNames");list.replaceChildren();for(const n of [...new Set(values)].sort((a,b)=>a.localeCompare(b,"ja")))list.append(new Option(n,n));}
 const defaults=["Noto Sans JP","BIZ UDPGothic","Meiryo","Yu Gothic UI","Hiragino Sans","Segoe UI","M PLUS 1","Arial"];
 choices(defaults);
 function lock(v){busy=v;for(const id of ["wsUIFontUseName","wsUIFontUseFile","wsUIFontDetect","wsUIFontReset","wsUIFontName","wsUIFontFile"])by(id).disabled=v;}
 function describe(){current.textContent="現在："+(active?.kind==="file"?active.name+"（登録ファイル）":active?.kind==="name"?active.name:"標準フォント");}
 async function prepare(record){
  if(record?.kind==="file"){
   const blob=validateFile(record.file),alias="TokieUIOnly_"+(++serial);
   const next=new FontFace(alias,await blob.arrayBuffer());await next.load();return {face:next,stack:fontStack(alias,fallback)};
  }
  if(record?.kind==="name")return {face:null,stack:fontStack(record.name,fallback)};
  return {face:null,stack:null};
 }
 function install(record,prepared){
  if(prepared.face)document.fonts.add(prepared.face);
  if(prepared.stack)root.style.setProperty("--ws-ui-font",prepared.stack);else root.style.removeProperty("--ws-ui-font");
  if(face)document.fonts.delete(face);face=prepared.face;active=record;describe();
 }
 async function save(record){
  if(busy)return;lock(true);status.textContent="適用中…";
  try{
   const prepared=await prepare(record);
   let stored=true;try{await access("readwrite",store=>record?store.put(record,KEY):store.delete(KEY));}catch{stored=false;}
   install(record,prepared);
   status.textContent=stored?(record?.kind==="name"?"設定を保存しました。端末にない書体・文字は標準フォントで表示します。":"設定を保存しました。"):"保存できなかったため今回の表示だけに適用しました。再起動時に以前の設定へ戻る場合があります。";
  }catch(e){status.textContent="適用できませんでした："+(e.message||"フォント形式を確認してください。");}finally{lock(false);}
 }
 open.onclick=()=>{name.value=active?.kind==="name"?active.name:"";describe();if(!dlg.open)dlg.showModal();};
 by("wsUIFontClose").onclick=()=>dlg.close();
 by("wsUIFontUseName").onclick=()=>{try{save({kind:"name",name:fontName(name.value)});}catch(e){status.textContent=e.message;}};
 by("wsUIFontUseFile").onclick=()=>{try{const chosen=validateFile(file.files[0]);save({kind:"file",name:chosen.name,file:chosen});}catch(e){status.textContent=e.message;}};
 by("wsUIFontReset").onclick=()=>save(null);
 by("wsUIFontDetect").onclick=async()=>{
  if(busy)return;if(typeof window.queryLocalFonts!=="function"){status.textContent="このブラウザは一覧取得に未対応です。名前の入力かファイル登録を利用してください。";return;}
  lock(true);try{const rows=await window.queryLocalFonts();choices([...defaults,...rows.map(r=>r.family).filter(Boolean)]);status.textContent="候補一覧を更新しました。";}catch{status.textContent="フォント一覧を取得できませんでした。手動入力・ファイル登録は利用できます。";}finally{lock(false);}
 };
 describe();lock(true);
 access("readonly",store=>store.get(KEY)).then(async record=>{if(record)install(record,await prepare(record));}).catch(()=>{status.textContent="保存済みフォントを読み込めませんでした。標準フォントで表示しています。";}).finally(()=>lock(false));
}
return Object.freeze({fontName,quoted,fontStack,validateFile,setup});
})();
if(typeof module!=="undefined"&&module.exports)module.exports=TokieUIFont;
if(typeof document!=="undefined")TokieUIFont.setup();
