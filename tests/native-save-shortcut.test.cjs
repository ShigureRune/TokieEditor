const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path");
const html=fs.readFileSync(path.join(__dirname,"../index.html"),"utf8");
const source=html.slice(html.indexOf("function handleProjectSaveShortcut("),html.indexOf('window.addEventListener("keydown",handleProjectSaveShortcut,true)'));
function fixture({busy=false,disabled=false,dialog=false,exporting=false}={}){
 let clicks=0,prevented=0,stopped=0,notes=0;
 const document={querySelector:()=>dialog?{}:null},save={disabled,click:()=>clicks++};
 const handle=new Function("by","note","document","nativeBusy","presetEdit","presetBusy","mediaLoading","pauseBusy","recoveryBusy","dragging","scrub","webExportCapturing",source+"\nreturn handleProjectSaveShortcut;")(()=>save,()=>notes++,document,busy,false,false,0,false,false,false,false,exporting);
 const event=(extra={})=>({ctrlKey:true,key:"s",preventDefault:()=>prevented++,stopImmediatePropagation:()=>stopped++, ...extra});
 return {handle,event,result:()=>({clicks,prevented,stopped,notes})};
}
test("Ctrl+S and Cmd+S invoke native save even with a focused input",()=>{
 const f=fixture();
 f.handle(f.event({target:{tagName:"INPUT"}}));
 f.handle(f.event({ctrlKey:false,metaKey:true,key:"S"}));
 assert.deepEqual(f.result(),{clicks:2,prevented:2,stopped:2,notes:0});
});
test("busy, modal or recording blocks project save but never saves the web page",()=>{
 for(const state of [{busy:true},{disabled:true},{dialog:true},{exporting:true}]){
  const f=fixture(state);f.handle(f.event());
  assert.deepEqual(f.result(),{clicks:0,prevented:1,stopped:1,notes:1});
 }
});
test("unrelated keys pass through and repeated save is consumed",()=>{
 const f=fixture();f.handle(f.event({key:"a"}));f.handle(f.event({ctrlKey:false}));f.handle(f.event({altKey:true}));f.handle(f.event({repeat:true}));
 assert.deepEqual(f.result(),{clicks:0,prevented:1,stopped:1,notes:0});
 assert.ok(html.includes('window.addEventListener("keydown",handleProjectSaveShortcut,true)'));
 assert.ok(html.includes('+".tkie"'));
});
