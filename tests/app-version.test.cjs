const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path");
const read=name=>fs.readFileSync(path.join(__dirname,"..",name),"utf8");
test("app version is consistent across desktop, mobile, about, title and export",()=>{
 const html=read("index.html"),desktop=read("ui/workspace.css"),mobile=read("ui/mobile.css"),readme=read("README.md");
 const v=readme.match(/^\*\*v(\d+\.\d+\.\d+) —/m)[1];
 assert.ok(html.includes('<title>AI Workspace v'+v+' | Timeline</title>'));
 assert.ok(html.includes('id="wsAppVersion" class="wsAppVersion" title="開発版">v'+v+'</span>'));
 assert.ok(html.includes('<h2>AI Workspace v'+v+'</h2>'));
 assert.ok(html.includes('version:"'+v+'"'));
 assert.ok(html.includes('AI-Workspace-v'+v+'.zip'));
 for(const css of [desktop,mobile])assert.match(css,/\.wsAppVersion\{display:inline-block;flex:none;/);
 assert.ok(!/\.wsAppVersion\s*\{[^}]*display\s*:\s*none/.test(desktop+mobile));
});
