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
 const fetcher=async(url,opts)=>{assert.equal(opts.cache,"no-cache");assert.equal(opts.credentials,"same-origin");return {ok:true,text:async()=>url};};
 assert.deepEqual(await api.readSnapshot(urls,fetcher),Object.fromEntries(urls.map(x=>[x,x])));
 await assert.rejects(api.readSnapshot(urls,async()=>({ok:false,status:404})),/HTTP 404/);
});
