const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path");
const read=p=>fs.readFileSync(path.join(__dirname,"..",p),"utf8");
const htmlOneLine=()=>/id="speechText"[^>]*rows="1"/.test(read("index.html"));
test("speech panel sits outside gesture scroll area and above timeline status",()=>{
 const html=read("index.html"),start=html.indexOf('<details id="speechPanel"'),end=html.indexOf("</details>",start);
 assert.ok(start>html.indexOf('<div id="tlScroll"'));assert.ok(end<html.indexOf('<div class="tlfooter">'));
 assert.ok(html.includes('<details id="speechPanel" class="wsSpeechPanel">'));
 assert.ok(html.includes('id="speechText"'));assert.ok(html.includes("エンジン未接続"));
 for(const id of ["speechVoice","speechPreview","speechInsert"])assert.match(html,new RegExp('id="'+id+'" disabled'));
 assert.ok(!html.includes('by("speechInsert").onclick'));
});
test("speech panel is compact and collapsible with independent text touch input",()=>{
 const css=read("ui/workspace.css"),mobile=read("ui/mobile.css");
 assert.ok(css.includes(".wsSpeechPanel{flex:none"));
 assert.ok(css.includes(".wsSpeechPanel[open]>summary::before"));
 assert.ok(css.includes(".wsSpeechPanel:not([open])>.wsSpeechBody{display:none}"));
 assert.ok(css.includes("grid-template-columns:minmax(0,1fr) auto"));
 assert.ok(htmlOneLine());
 assert.ok(mobile.includes(".wsPortrait .wsSpeechBody textarea{font-size:16px"));
 assert.ok(mobile.includes("touch-action:auto;user-select:text"));
});
