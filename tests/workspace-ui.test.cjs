const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path");
const html=fs.readFileSync(path.join(__dirname,"../index.html"),"utf8"),css=fs.readFileSync(path.join(__dirname,"../ui/workspace.css"),"utf8");
test("workspace keeps controls and inline scripts parse",()=>{
 for(const id of ["nativeNew","nativeOpen","nativeSave","nativeFile","ymOpen","ymSave","ymAssets","ymScene","srtSave","ymLink","fontOpen","codeOpen","analysisHubOpen","analysisOpen","benchOpen","presetOpen","pauseOpen","tlGroupMake","tlGroupEdit","tlGroupBack","tlText","tlAudioAdd","tlEffects","tlScroll","tlStage","ipForm","ipReset","wsUndo","wsRedo","wsInspectorGrip","wsTimelineGrip","wsInspectorTabs","presetSearch"])assert.ok(html.includes('id="'+id+'"'),id);
 for(const m of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi))if(!/\bsrc\s*=/.test(m[1])&&!/\btype\s*=\s*["'](?:application\/json|module|importmap)/i.test(m[1]))assert.doesNotThrow(()=>new Function(m[2]));
 assert.ok(css.includes(".wsTabFiltered"));assert.ok(css.includes("--ws-inspector"));
});
