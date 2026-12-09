const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path");
const html=fs.readFileSync(path.join(__dirname,"../index.html"),"utf8");
const a=html.indexOf("function historyTimeline("),b=html.indexOf("function showHistoryRows(",a);
assert.ok(a>=0&&b>a);
const {historyTimeline,historyMoveTo}=new Function(html.slice(a,b)+"return {historyTimeline,historyMoveTo};")();
function fixture(){const entries=[{label:"a"},{label:"b"},{label:"c"}],h={undoStack:entries.slice(0,2),redoStack:[entries[2]]};const apply=dir=>{const from=dir==="undo"?h.undoStack:h.redoStack,to=dir==="undo"?h.redoStack:h.undoStack;to.push(from.pop());};return {entries,h,apply};}
test("history is chronological and moves backward and forward",()=>{const {entries,h,apply}=fixture();assert.deepEqual(historyTimeline(h),{entries,cursor:2});assert.deepEqual(historyMoveTo(h,0,apply,()=>h),{moved:2,reached:true});assert.deepEqual(historyMoveTo(h,3,apply,()=>h),{moved:3,reached:true});assert.equal(h.undoStack.length,3);});
test("blocked operation stops without consuming history",()=>{const {h,apply}=fixture();let calls=0;assert.deepEqual(historyMoveTo(h,0,d=>{if(!calls++)apply(d);},()=>h),{moved:1,reached:false});assert.equal(h.undoStack.length,1);assert.deepEqual(historyMoveTo(h,4,apply,()=>h),{moved:0,reached:false});assert.deepEqual(historyMoveTo(h,0,apply,()=>null),{moved:0,reached:false});});
test("history panel has desktop and mobile entry points, and operation labels",()=>{for(const id of ["wsHistoryOpen","wsHistoryDialog","wsHistoryRows","wsHistoryStatus","wsMenuHistory"])assert.ok(html.includes('id="'+id+'"'),id);assert.ok(html.includes('["wsHistoryOpen","編集履歴"]'));assert.ok(html.includes("entry.recordedAt=Date.now()"));});
