const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path");
const read=p=>fs.readFileSync(path.join(__dirname,"..",p),"utf8");
test("speech row sits outside gesture scroll area at the timeline bottom",()=>{
 const html=read("index.html"),start=html.indexOf('<div id="speechPanel"'),end=html.indexOf("</div>",start);
 assert.ok(start>html.indexOf('<div id="tlScroll"'));assert.ok(end<html.indexOf('</section>',end));assert.ok(!html.includes('<div class="tlfooter">'));
 const row=html.slice(start,end);
 const ids=["speechVoice","speechText","speechPreview","speechInsert"];
 assert.deepEqual([...row.matchAll(/id="(speechVoice|speechText|speechPreview|speechInsert)"/g)].map(m=>m[1]),ids);
 assert.ok(!row.includes("<summary"));assert.ok(!row.includes("<details"));
 assert.ok(row.includes('rows="1"'));assert.ok(row.includes("エンジン未接続"));
 for(const id of ["speechVoice","speechPreview","speechInsert"])assert.ok(new RegExp('id="'+id+'"[^>]* disabled').test(row));
 assert.ok(html.includes("insert.onclick=()=>run(true)"));assert.ok(html.includes("setupSpeechSynthesis();"));assert.ok(row.includes('id="speechConnect"'));
});
test("speech bar is a single flexible row on desktop and mobile",()=>{
 const css=read("ui/workspace.css"),mobile=read("ui/mobile.css");
 assert.ok(css.includes(".wsSpeechPanel{flex:none;display:flex"));
 assert.ok(css.includes("flex:1 1 0;width:0;min-width:0;resize:none"));
 assert.ok(!css.includes(".wsSpeechBody"));assert.ok(!mobile.includes(".wsSpeechBody"));
 assert.ok(mobile.includes(".wsPortrait .wsSpeechPanel textarea{height:32px"));
 assert.ok(mobile.includes("touch-action:auto;user-select:text"));
});

test("preview status is shared by source and project time without a bottom footer",()=>{
 const html=read("index.html"),css=read("ui/workspace.css"),mobile=read("ui/mobile.css");
 const start=html.indexOf('<div class="wsPreviewStatusRow">'),end=html.indexOf('</div>',start),row=html.slice(start,end);
 assert.ok(start>html.indexOf('id="wsTransport"'));assert.ok(end<html.indexOf('id="speechPanel"'));
 for(const id of ["time","wsTimecode","wsDuration","tlStatus","ymInfo"])assert.equal([...html.matchAll(new RegExp('id="'+id+'"','g'))].length,1);
 for(const id of ["time","wsTimecode","wsDuration","tlStatus"])assert.ok(row.includes('id="'+id+'"'));
 assert.ok(row.includes('id="tlStatus" role="status"'));
 assert.ok(!html.includes('<div class="tlfooter">'));
 assert.ok(css.includes('.project-mode .wsPreviewStatusRow #time{display:none}'));
 assert.ok(css.includes('.project-mode .wsPreviewStatusRow .wsProjectTimes{display:inline}'));
 assert.ok(css.includes('.wsPreviewStatusRow #tlStatus{flex:1 1 0;min-width:0'));
 assert.ok(mobile.includes('.wsPortrait .wsPreviewStatusRow{padding:3px 5px'));
 assert.ok(html.includes('el.textContent=msg;el.title=msg'));
});
