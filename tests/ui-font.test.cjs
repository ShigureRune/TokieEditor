const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path");
const api=require("../engine/ui-font.js"),read=p=>fs.readFileSync(path.join(__dirname,"..",p),"utf8");
test("UI font names are safely quoted and retain fallback",()=>{
 assert.equal(api.fontStack(" Noto Sans JP ","system-ui, sans-serif"),'"Noto Sans JP", system-ui, sans-serif');
 assert.equal(api.quoted('A"B\\C'),'"A\\"B\\\\C"');
 for(const name of ["","a\nb","x".repeat(201)])assert.throws(()=>api.fontName(name));
});
test("UI font file type and size validation",()=>{
 for(const ext of ["ttf","otf","woff","woff2"])assert.equal(api.validateFile({name:"font."+ext,size:100}).size,100);
 for(const file of [null,{name:"bad.zip",size:100},{name:"font.ttf",size:0},{name:"font.ttf",size:32*1024*1024+1}])assert.throws(()=>api.validateFile(file));
});
test("UI preference uses isolated storage and does not change text rendering or project data",()=>{
 const html=read("index.html"),src=read("engine/ui-font.js");
 assert.ok(html.includes('id="wsUIFontOpen"'));assert.ok(html.includes('["wsUIFontOpen","UIフォント設定"]'));
 assert.ok(html.includes('engine/ui-font.js?rev='+html.match(/<title>時描 v(\d+\.\d+\.\d+) \| Timeline<\/title>/)[1]));
 assert.ok(src.includes('DB="tokie-ui-font"'));assert.ok(src.includes('root.style.setProperty("--ws-ui-font",prepared.stack)'));
 assert.ok(src.includes('root.style.removeProperty("--ws-ui-font")'));
 assert.ok(src.includes('alias="TokieUIOnly_"'));assert.ok(!src.includes("fontRegistry.set"));
 assert.ok(src.includes('store.put(record,KEY)'));assert.ok(src.includes('store.get(KEY)'));assert.ok(src.includes('store.delete(KEY)'));
 assert.ok(html.includes('el.style.fontFamily=fontFamily(p)'));
 assert.ok(html.includes('ctx.font=style.fontStyle+" "+style.fontWeight+" "+fs+"px "+style.fontFamily'));
 assert.ok(!src.includes("fetch("));
});
