const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path");
const read=p=>fs.readFileSync(path.join(__dirname,"..",p),"utf8");
const html=read("index.html");
test("command line follows speech row and remains a single flexible row",()=>{
 const start=html.indexOf('<form id="commandLine"'),end=html.indexOf("</form>",start);
 assert.ok(start>html.indexOf('id="speechPanel"'));assert.ok(end<html.indexOf("</section>",start));
 assert.ok(html.slice(start,end).includes('rows="1"'));
 assert.ok(read("ui/workspace.css").includes(".wsCommandLine{display:flex"));
 assert.ok(read("ui/mobile.css").includes(".wsPortrait .wsCommandLine textarea"));
});
function harness(){
 const nodes=new Map(),notes=[],alerts=[],calls=[];let outcome="success";
 const by=id=>{if(!nodes.has(id)){const events={},classes=new Set();nodes.set(id,{value:"",textContent:"",disabled:false,events,focus(){this.focused=true;},addEventListener(k,f){events[k]=f;},classList:{add:k=>classes.add(k),remove:k=>classes.delete(k),contains:k=>classes.has(k)}});}return nodes.get(id);};
 const event=(options={})=>({preventDefault(){this.prevented=true;},...options});
 by("commandLine").requestSubmit=()=>by("commandLine").events.submit(event());
 by("codeOpen").click=()=>{calls.push("open");by("codeEditor").value="sample";};
 const applyCodeText=(source,ask)=>{calls.push([source,ask]);if(outcome==="error"){by("codeStatus").classList.add("error");by("codeStatus").textContent="invalid";}return outcome==="success";};
 const start=html.indexOf("function setupCommandLine(){"),end=html.indexOf("\nsetupProjectSize();",start);
 new Function("by","note","alert","applyCodeText","runTokieCommand","tokieConsole","setCodeMode","nativeBusy","presetBusy","mediaLoading","pauseBusy","dragging","analysisJob","pythonWorker",html.slice(start,end)+"\nsetupCommandLine();")(by,m=>notes.push(m),m=>alerts.push(m),applyCodeText,source=>{calls.push(["slash",source]);return outcome==="success";},{record(){}},m=>calls.push(m),false,false,false,false,false,null,null);
 return {by,notes,alerts,calls,event,setOutcome:v=>outcome=v,submit:()=>by("commandLine").events.submit(event())};
}
test("command line executes through confirmation-enabled JSON path and clears only on success",()=>{
 const h=harness(),i=h.by("commandLineInput");i.value="  []  ";h.submit();assert.deepEqual(h.calls,[["[]",true]]);assert.equal(i.value,"");
 h.setOutcome("error");i.value="bad";h.submit();assert.equal(i.value,"bad");assert.deepEqual(h.alerts,["invalid"]);
 h.setOutcome("cancel");h.submit();assert.equal(i.value,"bad");assert.equal(h.notes.at(-1),"コマンドの実行をキャンセルしました。");
 h.by("codeOpen").disabled=true;const count=h.calls.length;h.submit();assert.equal(h.calls.length,count);
});
test("command line respects IME and transfers draft to existing JSON editor",()=>{
 const h=harness(),i=h.by("commandLineInput");i.value="[]";
 for(const opts of [{isComposing:true},{keyCode:229},{shiftKey:true},{repeat:true}]){const e=h.event({key:"Enter",...opts});i.events.keydown(e);assert.ok(!e.prevented);}
 assert.equal(h.calls.length,0);h.by("commandLineExpand").onclick();assert.deepEqual(h.calls,["open","json"]);assert.equal(h.by("codeEditor").value,"[]");assert.equal(i.value,"[]");
 const e=h.event({key:"Enter"});i.events.keydown(e);assert.ok(e.prevented);assert.equal(i.value,"");
});

test("slash commands route independently from JSON and retain cancelled input",()=>{
 const h=harness(),i=h.by("commandLineInput");i.value="/seek 30";h.submit();assert.deepEqual(h.calls,[["slash","/seek 30"]]);assert.equal(i.value,"");
 h.setOutcome("cancel");i.value="/split #1 4";h.submit();assert.equal(i.value,"/split #1 4");
 h.by("commandLineExpand").onclick();assert.equal(h.by("codeEditor").value,"sample");
});
