const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path");
const read=name=>fs.readFileSync(path.join(__dirname,"..",name),"utf8");
test("app version is consistent across desktop, mobile, about, title and export",()=>{
 const html=read("index.html"),desktop=read("ui/workspace.css"),mobile=read("ui/mobile.css"),readme=read("README.md");
 const v=readme.match(/^\*\*v(\d+\.\d+\.\d+) —/m)[1];
 assert.ok(html.includes('<title>時描 v'+v+' | Timeline</title>'));
 assert.ok(html.includes('id="wsAppVersion" class="wsAppVersion" title="開発版">v'+v+'</span>'));
 assert.ok(html.includes('<h2>時描 v'+v+'</h2>'));
 assert.ok(html.includes('version:"'+v+'"'));
 assert.ok(html.includes('TokieEditor-v'+v+'.zip'));
 assert.ok(read("scripts/build_info.py").includes('APP_VERSION = "'+v+'"'));
 for(const icon of JSON.parse(read("manifest.webmanifest")).icons)assert.ok(icon.src.includes("?rev="+v));
 for(const css of [desktop,mobile])assert.match(css,/\.wsAppVersion\{display:inline-block;flex:none;/);
 assert.ok(!/\.wsAppVersion\s*\{[^}]*display\s*:\s*none/.test(desktop+mobile));
});
