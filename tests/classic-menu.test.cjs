const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path");
const html=fs.readFileSync(path.join(__dirname,"../index.html"),"utf8"),css=fs.readFileSync(path.join(__dirname,"../ui/workspace.css"),"utf8");
test("classic menus preserve commands and desktop layout",()=>{
 const nav=html.match(/<nav class="menu wsMenubar wsClassicMenu"[\s\S]*?<\/nav>/)[0];
 assert.equal([...nav.matchAll(/data-access="([fevth])"/g)].map(m=>m[1]).join(""),"fevth");
 for(const id of ["nativeNew","nativeOpen","nativeSave","open","clear","ymLink","ymOpen","ymSave","srtSave","codeOpen","presetOpen","analysisHubOpen","fontOpen","benchOpen","wsDockToggle","wsFocusToggle","wsLayoutReset","ymScene","nativeFile","ymFile","ymAssets","file"])assert.equal([...nav.matchAll(new RegExp('\\bid="'+id+'"','g'))].length,1,id);
 for(const m of nav.matchAll(/data-ws-command="([^"]+)"/g))assert.ok(html.includes('id="'+m[1]+'"'),m[1]);
 assert.ok(html.includes('content="width=device-width, initial-scale=1, viewport-fit=cover"'));assert.ok(css.includes(".titlebar.wsClassicTitle"));assert.ok(css.includes('"Segoe UI","Meiryo"'));
 for(const m of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi))if(!/\bsrc\s*=/.test(m[1])&&!/\btype\s*=\s*["'](?:application\/json|module|importmap)/i.test(m[1]))assert.doesNotThrow(()=>new Function(m[2]));
});

test("analysis menu has a single guided entry",()=>{const nav=html.match(/<nav class="menu wsMenubar wsClassicMenu"[\s\S]*?<\/nav>/)[0];assert.ok(nav.includes('id="analysisHubOpen"'));assert.ok(!nav.includes('id="pauseOpen"'));assert.ok(!nav.includes('id="analysisOpen"'));for(const id of ["analysisHub","pauseOpen","analysisOpen"])assert.ok(html.includes('id="'+id+'"'));});
