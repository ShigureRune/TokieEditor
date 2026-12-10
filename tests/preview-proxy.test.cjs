const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path");
const {dimensions,manager}=require("../engine/tokie-proxy.js");
const html=fs.readFileSync(path.join(__dirname,"../index.html"),"utf8");
const asset={kind:"video",file:{},url:"blob:original"};
const sleep=()=>new Promise(resolve=>setTimeout(resolve,15));
test("720p bound preserves portrait and landscape",()=>{
 assert.deepEqual(dimensions(3840,2160),{width:1280,height:720});
 assert.deepEqual(dimensions(2160,3840),{width:720,height:1280});
 assert.equal(dimensions(1280,720),null);assert.equal(dimensions(0,0),null);
});
test("temporary proxies never replace the original or offline source",async()=>{
 const revoked=[],p=manager({delay:0,revoke:u=>revoked.push(u),build:async()=>({url:"blob:proxy",bytes:100})});
 p.observe([asset],()=>true,()=>{});await sleep();
 assert.equal(p.url(asset),"blob:proxy");assert.equal(p.url(asset,true),asset.url);
 assert.equal(asset.url,"blob:original");assert.equal(p.bytes(),100);
 p.setEnabled(false);assert.equal(p.url(asset),asset.url);p.setEnabled(true);
 p.fail(asset);assert.equal(p.url(asset),asset.url);assert.deepEqual(revoked,["blob:proxy"]);
});
test("cancelled generation cannot install a stale proxy",async()=>{
 let resolve,started;const begin=new Promise(r=>started=r),revoked=[];
 const p=manager({delay:0,revoke:u=>revoked.push(u),build:()=>{started();return new Promise(r=>resolve=r);}});
 p.observe([asset],()=>true,()=>{});await begin;p.clear();resolve({url:"blob:late",bytes:100});await sleep();
 assert.equal(p.url(asset),asset.url);assert.equal(p.bytes(),0);assert.deepEqual(revoked,["blob:late"]);
});
test("preview integration retains original audio and offline source",()=>{
 assert.ok(html.includes("previewProxies.url(a,offlinePreview)"));
 assert.ok(html.includes("drawAudio(active,proxyActive?visual:null)"));
 assert.ok(html.includes("const file=assets.get(a.id)?.file"));
 assert.ok(html.includes("previewProxies.clear()"));
});
