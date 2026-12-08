const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path");
const read=name=>fs.readFileSync(path.join(__dirname,"..",name),"utf8");
test("installed PWA opts into native overlay with standalone fallback",()=>{
 const manifest=JSON.parse(read("manifest.webmanifest"));
 assert.deepEqual(manifest.display_override,["window-controls-overlay","standalone"]);
 assert.equal(manifest.display,"standalone");
 const html=read("index.html"),start=html.indexOf("function portraitLayout(");
 const src=html.slice(start,html.indexOf("\n(function(){",start));
 const {portraitDevice,portraitPreferenceKey}=new Function(src+";return {portraitDevice,portraitPreferenceKey};")();
 const device=portraitDevice({navigator:{userAgent:"Windows",maxTouchPoints:0},screen:{width:1920,height:1080},innerWidth:1280,innerHeight:800,matchMedia:q=>({matches:q==="(display-mode: window-controls-overlay)"})});
 assert.equal(device.standalone,true);assert.equal(portraitPreferenceKey(device.standalone),"tokie.layout.v2.app");
});
test("overlay reserves titlebar geometry, draggable region and interactive controls",()=>{
 const css=read("ui/mobile.css"),overlay=css.slice(css.indexOf("@media (display-mode: window-controls-overlay)"));
 for(const needle of ["env(titlebar-area-x, 0px)","env(titlebar-area-y, 0px)","env(titlebar-area-width, 100vw)","env(titlebar-area-height, 32px)","padding-top:var(--ws-overlay-height)","--ws-mobile-title-height:var(--ws-overlay-height)","position:fixed","right:auto","-webkit-app-region:drag","-webkit-app-region:no-drag",".wsClassicTitle button"])assert.ok(overlay.includes(needle),needle);
 const desktop=read("ui/workspace.css"),rule=desktop.slice(desktop.indexOf(".titlebar.wsClassicTitle{"),desktop.indexOf(".wsClassicTitle .brand{"));
 assert.ok(rule.includes("background:#1b1d21;color:#e5e7eb"));assert.ok(!rule.includes("background:#f1f1f1"));
 const html=read("index.html");assert.ok(html.includes('id="wsProjectTitle"'));assert.ok(html.includes('id="wsAppVersion"'));
});
