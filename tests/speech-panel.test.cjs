const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path");
const read=p=>fs.readFileSync(path.join(__dirname,"..",p),"utf8");
test("speech row sits outside gesture scroll area and above timeline status",()=>{
 const html=read("index.html"),start=html.indexOf('<div id="speechPanel"'),end=html.indexOf("</div>",start);
 assert.ok(start>html.indexOf('<div id="tlScroll"'));assert.ok(end<html.indexOf('<div class="tlfooter">'));
 const row=html.slice(start,end);
 const ids=["speechVoice","speechText","speechPreview","speechInsert"];
 assert.deepEqual([...row.matchAll(/id="(speechVoice|speechText|speechPreview|speechInsert)"/g)].map(m=>m[1]),ids);
 assert.ok(!row.includes("<summary"));assert.ok(!row.includes("<details"));
 assert.ok(row.includes('rows="1"'));assert.ok(row.includes("エンジン未接続"));
 for(const id of ["speechVoice","speechPreview","speechInsert"])assert.ok(new RegExp('id="'+id+'"[^>]* disabled').test(row));
 assert.ok(!html.includes('by("speechInsert").onclick'));
});
test("speech bar is a single flexible row on desktop and mobile",()=>{
 const css=read("ui/workspace.css"),mobile=read("ui/mobile.css");
 assert.ok(css.includes(".wsSpeechPanel{flex:none;display:flex"));
 assert.ok(css.includes("flex:1 1 0;width:0;min-width:0;resize:none"));
 assert.ok(!css.includes(".wsSpeechBody"));assert.ok(!mobile.includes(".wsSpeechBody"));
 assert.ok(mobile.includes(".wsPortrait .wsSpeechPanel textarea{height:32px"));
 assert.ok(mobile.includes("touch-action:auto;user-select:text"));
});
