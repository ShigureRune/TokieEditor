/* Local-only browser side of the Tokie stdio MCP bridge. */
(() => {
 "use strict";
 const LOCAL_ORIGIN = "http://127.0.0.1:8765";
 const jsonHeaders = {"Content-Type":"application/json"};
 let handlers = null, sessionId = "", busy = false, badge = null, statusTimer = 0;

 function showStatus(text, active = false) {
  if (!badge) {
   badge = document.createElement("div");
   badge.className = "tokieMcpBadge";
   badge.setAttribute("role", "status");
   badge.setAttribute("aria-live", "polite");
   badge.style.cssText = "position:fixed;right:12px;bottom:12px;z-index:2147483000;padding:6px 10px;border:1px solid #59616c;border-radius:999px;background:#20242a;color:#dce5f2;font:12px/1.4 system-ui,sans-serif;box-shadow:0 2px 10px #0008;pointer-events:none";
   document.body.append(badge);
  }
  badge.textContent = text;
  badge.style.borderColor = active ? "#75baff" : "#59616c";
  badge.style.color = active ? "#cfe5ff" : "#dce5f2";
  clearTimeout(statusTimer);
  if (active) statusTimer = setTimeout(() => showStatus("Tokie MCP 待機中"), 2500);
 }

 async function postJson(path, payload) {
  const response = await fetch(path, {
   method:"POST",headers:jsonHeaders,body:JSON.stringify(payload),
   cache:"no-store",credentials:"omit",redirect:"error"
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || "HTTP " + response.status);
  return data;
 }

 async function ensureSession() {
  const result = await postJson("/api/mcp/session", {});
  if (typeof result.sessionId !== "string" || result.sessionId.length < 20) throw new Error("MCPセッションを開始できません。");
  sessionId = result.sessionId;
  showStatus("Tokie MCP 待機中");
 }

 function pageState() {
  return {sessionId,focused:document.hasFocus(),visible:document.visibilityState === "visible"};
 }

 async function heartbeat() {
  if (!sessionId) return;
  try { await postJson("/api/mcp/heartbeat", pageState()); }
  catch (error) {
   sessionId = "";
   showStatus("Tokie MCP 再接続中");
   try { await ensureSession(); } catch {}
  }
 }

 async function readImportBlob(args) {
  const response = await fetch("/api/mcp/blob/read", {
   method:"POST",headers:jsonHeaders,
   body:JSON.stringify({sessionId,blobId:args.blobId}),
   cache:"no-store",credentials:"omit",redirect:"error"
  });
  if (!response.ok) {
   const detail = await response.json().catch(() => ({}));
   throw new Error(detail.error || "素材データを読み込めません。");
  }
  const blob = await response.blob();
  if (!blob.size) throw new Error("素材データが空です。");
  return new File([blob], args.name, {type:args.mimeType || blob.type || "application/octet-stream"});
 }

 async function saveRenderedVideo(result) {
  if (!(result?.videoBlob instanceof Blob) || !result.videoBlob.size) throw new Error("書き出し動画を受け取れませんでした。");
  const response = await fetch("/api/mcp/output", {
   method:"POST",
   headers:{"Content-Type":"application/octet-stream","X-Tokie-Mcp-Session":sessionId,"X-Tokie-Mcp-Filename":encodeURIComponent(result.filename)},
   body:result.videoBlob,cache:"no-store",credentials:"omit",redirect:"error"
  });
  const saved = await response.json();
  if (!response.ok) throw new Error(saved.error || "書き出し動画を保存できません。");
  const {videoBlob,...metadata} = result;
  return {...metadata,...saved};
 }

 async function handle(request) {
  showStatus("Tokie MCP 実行中: " + request.tool, true);
  try {
   const args = request.arguments || {};
   let result;
   if (request.tool === "tokie_import_media") {
    const file = await readImportBlob(args);
    const {blobId,name,mimeType,...options} = args;
    result = await handlers.tokie_import_media(file, options);
   } else if (request.tool === "tokie_render_video") {
    result = await saveRenderedVideo(await handlers.tokie_render_video(args));
   } else {
    const handler = handlers[request.tool];
    if (typeof handler !== "function") throw new Error("Tokie MCPツールが登録されていません。");
    result = await handler(args);
   }
   await postJson("/api/mcp/complete", {sessionId,requestId:request.id,result});
  } catch (error) {
   try { await postJson("/api/mcp/complete", {sessionId,requestId:request.id,error:String(error?.message || error).slice(0,1000)}); }
   catch { showStatus("Tokie MCP 応答に失敗"); }
  }
 }

 async function poll() {
  if (!sessionId || busy) return;
  busy = true;
  try {
   const result = await postJson("/api/mcp/next", pageState());
   if (result.request) await handle(result.request);
  } catch (error) {
   showStatus("Tokie MCP 接続エラー");
  } finally {
   busy = false;
   setTimeout(poll, 250);
  }
 }

 async function setup(callbacks) {
  if (location.origin !== LOCAL_ORIGIN || !callbacks || typeof callbacks !== "object") return false;
  handlers = callbacks;
  try {
   await ensureSession();
   setInterval(heartbeat, 1000);
   poll();
   return true;
  } catch {
   showStatus("Tokie MCP 未接続");
   setTimeout(() => setup(callbacks), 2000);
   return false;
  }
 }

 globalThis.TokieMcpClient = Object.freeze({setup});
})();
