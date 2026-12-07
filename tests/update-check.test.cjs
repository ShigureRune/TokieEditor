const test=require("node:test"),assert=require("node:assert/strict"),api=require("../engine/update-check.js");
test("deployed HTML, JS and CSS changes are detected",()=>{
 const a={index:"A",script:"B",css:"C"};
 assert.equal(api.changed(a,{...a}),false);
 for(const key of Object.keys(a))assert.equal(api.changed(a,{...a,[key]:"new"}),true);
 assert.equal(api.changed(a,{index:"A"}),true);
 assert.equal(api.changed(null,a),false);
 assert.equal(api.interval,300000);
});
test("same-origin files only, index normalized, duplicate assets removed",()=>{
 const node=(tag,src)=>({tagName:tag,getAttribute:()=>src});
 const doc={querySelectorAll:()=>[node("SCRIPT","engine/a.js"),node("SCRIPT","engine/a.js"),node("LINK","ui/a.css"),node("SCRIPT","https://elsewhere.test/a.js")]};
 assert.deepEqual(api.paths(doc,"https://example.test/app/"),["https://example.test/app/index.html","https://example.test/app/engine/a.js","https://example.test/app/ui/a.css"]);
});
test("snapshot reads revalidate, reject errors, and preserve response text",async()=>{
 const urls=["https://example.test/index.html","https://example.test/a.js"];
 const fetcher=async(url,opts)=>{assert.equal(opts.cache,"no-store");assert.equal(opts.credentials,"same-origin");return {ok:true,text:async()=>url};};
 assert.deepEqual(await api.readSnapshot(urls,fetcher),Object.fromEntries(urls.map(x=>[x,x])));
 await assert.rejects(api.readSnapshot(urls,async()=>({ok:false,status:404})),/HTTP 404/);
});

test("refresh bypasses cache using unique request URL but retains stable snapshot keys",async()=>{
 const urls=["https://example.test/index.html","https://example.test/ui/mobile.css?rev=8"];
 const seen=[];
 const result=await api.readSnapshot(urls,async(url,opts)=>{seen.push(url);assert.equal(opts.cache,"no-store");return {ok:true,text:async()=>url};},undefined,"test 1");
 assert.deepEqual(seen,[urls[0]+"?tokie-check=test%201",urls[1]+"&tokie-check=test%201"]);
 assert.deepEqual(Object.keys(result),urls);
});
test("service worker only refreshes this app shell",()=>{
 const {shouldRefresh}=require("../sw.js"),scope="/app/";
 for(const path of ["/app/","/app/index.html","/app/sw.js","/app/engine/update-check.js","/app/ui/mobile.css","/app/manifest.webmanifest","/app/icon.svg","/app/assets/logo.svg","/app/assets/tokie-180.png","/app/assets/tokie-192.png","/app/assets/tokie-512.png"])assert.equal(shouldRefresh(path,scope,"GET",true),true);
 for(const path of ["/app/assets/photo.png","/app/presets/standard/laugh/preset.json","/other/index.html","/app/engine/sub/a.js","/app/ui/a.png"])assert.equal(shouldRefresh(path,scope,"GET",true),false);
 assert.equal(shouldRefresh("/app/index.html",scope,"POST",true),false);
 assert.equal(shouldRefresh("/app/index.html",scope,"GET",false),false);
});
