/* Network-first app shell. No project, preset, or media storage is touched. */
"use strict";
function shouldRefresh(path,scope,method,sameOrigin){
 if(method!=="GET"||!sameOrigin||!path.startsWith(scope))return false;
 const relative=path.slice(scope.length);
 return relative===""||relative==="index.html"||relative==="sw.js"||relative==="manifest.webmanifest"||relative==="icon.svg"||/^assets\/(?:logo\.svg|tokie-(?:180|192|512)\.png)$/.test(relative)||/^(engine|ui)\/[\w.-]+\.(js|css)$/.test(relative)||/^engine\/renderer\/[\w.-]+\.js$/.test(relative)||/^engine\/vendor\/three-r170\/[\w./-]+\.js$/.test(relative);
}
if(typeof module!=="undefined"&&module.exports)module.exports={shouldRefresh};
if(typeof self!=="undefined"&&self.registration&&self.addEventListener){
 const scope=new URL(self.registration.scope);
 self.addEventListener("install",event=>event.waitUntil(self.skipWaiting()));
 self.addEventListener("activate",event=>event.waitUntil(self.clients.claim()));
 self.addEventListener("fetch",event=>{
  const url=new URL(event.request.url);
  if(!shouldRefresh(url.pathname,scope.pathname,event.request.method,url.origin===scope.origin))return;
  event.respondWith(fetch(event.request,{cache:"no-store"}));
 });
}
