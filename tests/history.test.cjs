const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path");
const html=fs.readFileSync(path.join(__dirname,"../index.html"),"utf8");
const a=html.indexOf("const CODE_HISTORY_LIMIT="),b=html.indexOf("function refreshCodeHistoryButtons()",a);
assert.ok(a>=0&&b>a);
function setup(){return new Function("let sceneIndex=0,codeHistory=null;"+html.slice(a,b)+"return {push:pushCodeHistory,advance:(d,e)=>advanceCodeHistory(codeHistory,d,e),get:()=>codeHistory,scene:n=>{sceneIndex=n;}};")();}
test("multiple undo and redo operations preserve order",()=>{const h=setup(),a={},b={},c={};h.push(a);h.push(b);h.push(c);h.advance("undo",c);h.advance("undo",b);assert.equal(h.get().undo,a);assert.equal(h.get().redo,b);h.advance("redo",b);assert.equal(h.get().undo,b);assert.equal(h.get().redo,c);h.advance("redo",c);assert.equal(h.get().redo,undefined);});
test("new edit discards redo; limit and scene boundary",()=>{const h=setup();for(let i=0;i<21;i++)h.push({i});assert.equal(h.get().undoStack.length,20);assert.equal(h.get().undoStack[0].i,1);h.advance("undo",h.get().undo);h.push({i:22});assert.equal(h.get().redo,undefined);assert.equal(h.get().undo.i,22);h.scene(1);h.push({i:23});assert.equal(h.get().undoStack.length,1);assert.equal(h.get().sceneIndex,1);});
test("invalid ordering does not consume history",()=>{const h=setup(),a={},b={};h.push(a);h.push(b);assert.throws(()=>h.advance("undo",a));assert.equal(h.get().undo,b);assert.equal(h.get().redo,undefined);});
test("all existing record sites use shared history and scene guard precedes dispatch",()=>{assert.equal((html.match(/pushCodeHistory\(/g)||[]).length,12);assert.match(html,/history\.sceneIndex!==sceneIndex\|\|!entry\)return;/);assert.match(html,/function openScene\(index\)\{\s*if\(index!==sceneIndex\)\{codeHistory=null;/);assert.equal((html.match(/advanceCodeHistory\((?:history|codeHistory),direction,entry\);/g)||[]).length,3);});

test("world layout edits and preset insertion retain shared history",()=>{
 assert.match(html,/if\(worldHistory\)pushCodeHistory\(\{groupEdit:true,before:worldHistory,after:groupState\(\),label:"コード一括編集"/);
 assert.match(html,/if\(worldHistory\)pushCodeHistory\(\{groupEdit:true,before:worldHistory,after:groupState\(\),label:"プリセット挿入"/);
});
