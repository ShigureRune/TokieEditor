/* Desktop update notifications and preferences. Project content stays local. */
const TokieDesktopUpdates=(()=>{
"use strict";
async function api(path,data){
 const r=await fetch("/api/update/"+path,{method:data===undefined?"GET":"POST",headers:data===undefined?{}:{"Content-Type":"application/json"},body:data===undefined?undefined:JSON.stringify(data),cache:"no-store"});
 const value=await r.json();if(!r.ok)throw Error(value.error||"更新処理に失敗しました");return value;
}
function setup({menu,button,dialog}){
 const el=(tag,text)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=text;return e;};
 const action=(text,fn)=>{const b=el("button",text);b.type="button";b.onclick=()=>Promise.resolve().then(fn).catch(showError);return b;};
 menu.textContent="デスクトップ版の更新を確認…";
 const settingsMenu=action("更新設定・履歴…",openSettings);menu.after(settingsMenu);
 const toast=el("aside");toast.setAttribute("aria-live","polite");toast.className="tokieUpdateNotice";toast.hidden=true;
 const style=el("style");style.textContent='.tokieUpdateNotice{position:fixed;right:16px;bottom:18px;z-index:9000;background:#292b30;color:#eee;border:1px solid #59616e;border-radius:8px;padding:14px;width:min(390px,90vw);box-shadow:0 4px 20px #0008}.tokieUpdateNotice[hidden]{display:none}.tokieUpdateNotice button{margin:3px}.tokieUpdateNotice p{margin:6px 0;white-space:pre-wrap;overflow-wrap:anywhere}';document.head.append(style);document.body.append(toast);
 const settings=el("dialog");settings.className="codeDialog";document.body.append(settings);
 let prefs=null,state=null,dismissed="",actionBusy=false,checkTask=Promise.resolve();
 function showError(e){const p=el("p",String(e.message||e));if(dialog.open){dialog.querySelector(".codeBody")?.append(p);return;}toast.append(p);toast.hidden=false;}
 function ask(message){return new Promise(resolve=>{const d=el("dialog");d.className="codeDialog";const body=el("div");body.className="codeBody";body.append(el("p",message));let answer=false;
  const yes=el("button","確認して続行"),no=el("button","キャンセル");yes.type=no.type="button";yes.onclick=()=>{answer=true;d.close();};no.onclick=()=>d.close();body.append(yes,no);d.append(body);document.body.append(d);d.onclose=()=>{d.remove();resolve(answer);};d.showModal();});}
 function safety(){return window.TokieUpdateSafety?.()||{unsaved:true,rendering:true};}
 async function settled(){await checkTask;for(let i=0;i<120;i++){state=await api("status");if(state.phase!=="checking")return;await new Promise(r=>setTimeout(r,250));}throw Error("更新確認中です。");}
 function details(s){return ["現在 v"+s.currentVersion+" → 最新 v"+s.latestVersion,
  s.releaseDate?"公開日 "+new Date(s.releaseDate).toLocaleDateString("ja-JP"):"",
  (s.updateKind||"差分更新")+" / 変更 "+(s.changedFiles||0)+"件 / 削除 "+(s.removedFiles||0)+"件 / 約 "+((s.downloadBytes||0)/1048576).toFixed(1)+" MiB",s.message||""].filter(Boolean).join("\n");}
 function notes(){if(!state)return;const d=el("dialog");d.className="codeDialog";const body=el("div");body.className="codeBody";body.append(el("h3","リリースノート"),el("pre",state.notes||"変更内容は公開ページで確認できます。"));
  if(state.releaseUrl){const a=el("a","GitHub Releasesを開く");a.href=state.releaseUrl;a.target="_blank";a.rel="noopener noreferrer";body.append(a);}body.append(action("閉じる",()=>d.close()));d.append(body);document.body.append(d);d.onclose=()=>d.remove();d.showModal();}
 async function applyNow(){
  if(actionBusy)return;await settled();let safe=safety();if(safe.rendering||safe.unsaved)throw Error("編集を保存し、書き出しを終了してから更新してください。");
  if(!await ask("更新を取得して時描を再起動しますか？"))return;
  actionBusy=true;let scheduled=false;
  try{
   if(!["ready","queued"].includes(state?.phase)){
    await api("prepare",{confirmed:true});
    for(let i=0;i<720;i++){await new Promise(r=>setTimeout(r,1000));state=await api("status");render();if(["ready","queued"].includes(state.phase))break;if(state.phase==="error")throw Error(state.error||state.message);}
   }
   if(!["ready","queued"].includes(state?.phase))throw Error("更新の取得が完了していません。");
   safe=safety();if(safe.rendering||safe.unsaved)throw Error("更新を取得しました。編集を保存してから再度「今すぐ更新」を押してください。");
   window.TokieUpdateApplying=true;document.body.inert=true;
   await api("apply",{confirmed:true,unsaved:false,rendering:false});
   scheduled=true;
  }finally{actionBusy=false;if(!scheduled){window.TokieUpdateApplying=false;document.body.inert=false;}}
 }
 async function queue(){await settled();if(state?.phase==="queued"){await api("cancel",{});await refresh();return;}if(!await ask("時描の終了時に更新しますか？未保存の編集がある場合は終了前に保存してください。"))return;await api("queue",{confirmed:true});await refresh();}
 async function later(){dismissed=state?.latestVersion||"";toast.hidden=true;dialog.close();}
 function render(){
  if(!state)return;const available=!!state.available||["ready","queued","downloading"].includes(state.phase);
  button.hidden=!available;button.textContent="● 更新あり";
  if(!available||!prefs?.notifications||dismissed===state.latestVersion){toast.hidden=true;return;}
  toast.replaceChildren(el("strong","時描の更新"),el("p",details(state)));
  const now=action("今すぐ更新",applyNow),q=action(state.phase==="queued"?"予約を解除":"終了時に更新",async()=>{if(state.phase==="queued"){await api("cancel",{});await refresh();}else await queue();});
  now.disabled=actionBusy||state.phase==="downloading";q.disabled=state.phase==="downloading";
  toast.append(now,q,action("後で",later),action("リリースノートを表示",notes));toast.hidden=false;
 }
 async function refresh(){try{state=await api("status");render();if(dialog.open){const s=dialog.querySelector("[data-update-status]");if(s)s.textContent=details(state);}}catch{/* Offline or restarting. */}}
 function check(){checkTask=(async()=>{await api("check",{});for(let i=0;i<120;i++){state=await api("status");if(state.phase!=="checking")break;await new Promise(r=>setTimeout(r,250));}await refresh();})();return checkTask;}
 function openDialog(){
  dialog.replaceChildren();const head=el("div");head.className="codeHead";head.append(el("strong","アップデート"),action("閉じる",()=>dialog.close()));
  const body=el("div");body.className="codeBody";const status=el("p",state?details(state):"更新状態を取得中");status.dataset.updateStatus="";
  body.append(status,action("再確認",check),action("今すぐ更新",applyNow),action("終了時に更新",queue),action("リリースノートを表示",notes),action("更新設定・履歴…",openSettings));dialog.append(head,body);dialog.showModal();
 }
 async function openSettings(){
  prefs=await api("settings");const history=await api("history");settings.replaceChildren();const head=el("div");head.className="codeHead";head.append(el("strong","更新設定"),action("閉じる",()=>settings.close()));
  const body=el("div");body.className="codeBody";const fields={};
  for(const [key,label] of [["checkOnStartup","起動時に更新を確認する"],["periodic","定期的に更新を確認する"],["autoDownload","更新ファイルを自動ダウンロードする"],["notifications","更新通知を表示する"]]){
   const row=el("label"),input=el("input");input.type="checkbox";input.checked=prefs[key];fields[key]=input;row.append(input,document.createTextNode(label));body.append(row,el("br"));}
  const interval=el("input");interval.type="number";interval.min="15";interval.max="10080";interval.value=prefs.intervalMinutes;
  const channel=el("select");for(const c of ["stable","preview"])channel.append(new Option(c==="stable"?"Stable":"Preview",c));channel.value=prefs.channel;
  for(const [label,input] of [["更新確認間隔（分）",interval],["更新チャンネル",channel]]){const row=el("label",label+" ");row.append(input);body.append(row,el("br"));}
  body.append(action("設定を保存",async()=>{const next={...prefs,intervalMinutes:Number(interval.value),channel:channel.value};for(const k of Object.keys(fields))next[k]=fields[k].checked;prefs=await api("settings",next);settings.close();await refresh();}));
  const events={available:"更新を検出",prepared:"取得完了",scheduled:"再起動を予約", "scheduled-on-exit":"終了時更新を予約",installed:"更新完了",failed:"更新失敗","rolled-back":"旧版を復元"};
  body.append(el("h3","更新履歴"));for(const row of history.slice().reverse())body.append(el("p",[row.at,events[row.event]||row.event,row.version,row.detail].filter(Boolean).join(" / ")));
  settings.append(head,body);settings.showModal();
 }
 menu.onclick=()=>{openDialog();check().catch(showError);};button.onclick=openDialog;
 prefs=null;api("settings").then(p=>{prefs=p;return refresh();}).catch(()=>{});setInterval(refresh,15000);
}
return Object.freeze({setup});
})();
