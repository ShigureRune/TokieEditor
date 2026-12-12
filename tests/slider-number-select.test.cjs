const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path");
const html=fs.readFileSync(path.join(__dirname,"../index.html"),"utf8");

test("pointer activation selects the full slider companion number value",()=>{
 const start=html.indexOf('document.addEventListener("pointerup",e=>{'),end=html.indexOf("function previewHasActive3D",start);
 const handler=html.slice(start,end);
 assert.match(handler,/\.ipSliderRow>\.ipField>input\[type=number\]/);
 assert.match(handler,/requestAnimationFrame\(\(\)=>\{if\(document\.activeElement===input\)input\.select\(\);\}\)/);
});
