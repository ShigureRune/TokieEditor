/* Check deployed files on the current origin, not unpublished commits. */
const WorkspaceUpdates=(()=>{
"use strict";
const interval=300000,resumeDelay=10000;
function changed(before,after){
 if(!before||!after)return false;
 return Object.keys(before).length!==Object.keys(after).length||Object.keys(before).some(k=>!Object.hasOwn(after,k)||before[k]!==after[k]);
}
function signature(doc){
 return JSON.stringify([...doc.querySelectorAll("script:not([src]),style")].map(el=>[el.tagName,el.getAttribute("type")||"",el.textContent.replace(/\r\n/g,"\n")]));
}
function paths(doc,base){
 const index=new URL("index.html",base),result=new Set([index.href]);
 for(const el of doc.querySelectorAll("script[src],link[rel=stylesheet][href]")){
  const url=new URL(el.getAttribute(el.tagName==="SCRIPT"?"src":"href"),base);
  if(url.origin===index.origin&&/^https?:$/.test(url.protocol)){url.hash="";result.add(url.href);}
 }
 return [...result];
}
function freshUrl(url,token){return token===undefined?url:url+(url.includes("?")?"&":"?")+"tokie-check="+encodeURIComponent(token);}
async function readSnapshot(urls,fetcher,signal,token){
 const pairs=await Promise.all(urls.map(async url=>{
  const response=await fetcher(freshUrl(url,token),{cache:"no-store",credentials:"same-origin",signal});
  if(!response.ok)throw Error("HTTP "+response.status);
  return [url,await response.text()];
 }));
 return Object.fromEntries(pairs);
}
async function registerFreshWorker(nav,base){
 if(!nav.serviceWorker)return null;
 try{return await nav.serviceWorker.register(new URL("sw.js",base),{scope:base.href,updateViaCache:"none"});}catch{return null;}
}
function setup(){
 const header=document.querySelector(".wsClassicTitle"),about=document.getElementById("wsAboutOpen");
 if(!header||!about)return;
 const localBridge=location.hostname==="127.0.0.1"&&(location.port==="8765"||document.documentElement.classList.contains("tokieDesktop"));
 const button=document.createElement("button");button.type="button";button.id="wsUpdateIndicator";button.hidden=true;button.textContent="● 更新あり";button.title="新しい更新があります";
 button.style.cssText="min-height:20px;height:22px;padding:0 8px;font-size:11px;color:#143d61;background:#e0efff;border:1px solid #a3b9d1;white-space:nowrap";
 header.append(button);
 const menu=document.createElement("button");menu.type="button";menu.id="wsUpdateCheck";menu.textContent="更新・最新版を読み直す…";about.after(menu);
 const dialog=document.createElement("dialog");dialog.id="wsUpdateDialog";dialog.className="codeDialog wsClassicHelp";dialog.setAttribute("aria-labelledby","wsUpdateTitle");
 dialog.innerHTML='<div class="codeHead"><strong id="wsUpdateTitle">アップデート</strong><button type="button" id="wsUpdateClose">閉じる</button></div><div class="codeBody"><p id="wsUpdateStatus" role="status" aria-live="polite">更新を確認しています。</p><p id="wsUpdateHelp">自動確認：起動時・アプリ復帰時・通信復帰時・5分ごと。編集中のページは自動で再読み込みしません。更新が検出されない場合でも「最新版を読み直す」を利用できます。</p><p id="wsUpdateDataHelp">更新前に必要なプロジェクトを保存してください。時描の .tkie ファイルには素材本体が含まれないため、元の素材も保持してください。</p><div class="codeActions"><button type="button" id="wsUpdateRetry">再確認</button><button type="button" id="wsUpdateNewTab" disabled>新版を別タブで開く</button><button type="button" id="wsUpdateReload">最新版を読み直す</button><button type="button" id="wsUpdateApply" hidden disabled>更新を適用</button></div></div>';
 document.body.append(dialog);
 const by=id=>document.getElementById(id),status=by("wsUpdateStatus"),retry=by("wsUpdateRetry"),newTab=by("wsUpdateNewTab"),reload=by("wsUpdateReload"),apply=by("wsUpdateApply");
 const supported=/^https?:$/.test(location.protocol),base=new URL(".",location.href),urls=supported?paths(document,base):[],loadedSignature=signature(document);
 let baseline=null,available=false,busy=false,lastAttempt=0,registration=null;
 reload.disabled=!supported;
 if(localBridge){TokieDesktopUpdates.setup({menu,button,dialog});return;}
 function showAvailable(){available=true;button.hidden=false;newTab.disabled=reload.disabled=false;status.textContent="新しい公開版を検出しました。保存してから更新するか、現在の編集を残して新版を別タブで開けます。";}
 async function check(manual=false){
  if(!supported){status.textContent="ローカルファイル版は自動更新確認に対応していません。公開版を開いて確認してください。";retry.disabled=true;return;}
  if(busy||(!manual&&(document.hidden||Date.now()-lastAttempt<resumeDelay)))return;
  busy=true;lastAttempt=Date.now();retry.disabled=true;
  if(!available)status.textContent="公開版を確認しています…";
  const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),12000);
  try{
   const token=String(Date.now()),fetcher=fetch.bind(globalThis);
   const first=await readSnapshot([urls[0]],fetcher,controller.signal,token);
   const remote=new DOMParser().parseFromString(first[urls[0]],"text/html");
   if(signature(remote)!==loadedSignature||JSON.stringify(paths(remote,base))!==JSON.stringify(urls)){showAvailable();return;}
   const next={...first,...await readSnapshot(urls.slice(1),fetcher,controller.signal,token)};
   if(baseline&&changed(baseline,next))showAvailable();
   if(!baseline)baseline=next;
   if(!available)status.textContent="新しい公開版は検出されていません。最終確認: "+new Date().toLocaleTimeString("ja-JP");
  }catch(err){
   status.textContent=available?"更新を検出済みです。今回の再確認には失敗しました。":"更新確認に失敗しました。通信状態を確認して再試行してください。";
  }finally{clearTimeout(timeout);busy=false;retry.disabled=false;}
 }
 function target(){const url=new URL(location.href);url.searchParams.set("tokie-update",String(Date.now()));return url.href;}
 function open(){if(!dialog.open)dialog.showModal();check(true);}
 menu.onclick=open;button.onclick=open;retry.onclick=()=>check(true);
 by("wsUpdateClose").onclick=()=>dialog.close();
 newTab.onclick=()=>{if(available)window.open(target(),"_blank","noopener,noreferrer");};
 reload.onclick=()=>{if(supported&&confirm("現在の編集内容は失われる可能性があります。プロジェクトとプリセットを保存し、素材の再リンクが必要になることを確認しましたか？"))location.replace(target());};
 if(supported){
  registerFreshWorker(navigator,base).then(reg=>{registration=reg;});
  check(true);
  let timer=null;
  function schedule(){if(timer!==null){clearTimeout(timer);timer=null;}if(!document.hidden)timer=setTimeout(()=>{timer=null;void check();schedule();},interval);}
  schedule();
  function resume(){if(document.hidden)return;check();if(registration)registration.update().catch(()=>{});}
  window.addEventListener("focus",resume);
  window.addEventListener("pageshow",resume);
  window.addEventListener("online",()=>{if(!document.hidden){check(true);if(registration)registration.update().catch(()=>{});}});
  document.addEventListener("visibilitychange",()=>{schedule();resume();});
 }else{status.textContent="ローカルファイル版は自動更新確認に対応していません。";retry.disabled=true;}
}
return Object.freeze({changed,signature,paths,freshUrl,readSnapshot,registerFreshWorker,setup,interval,resumeDelay});
})();
if(typeof module!=="undefined"&&module.exports)module.exports=WorkspaceUpdates;
if(typeof document!=="undefined")WorkspaceUpdates.setup();
