// Narrow, explicit-ID edits for the main editor. The editor's JSON planner validates values.
(function(root){
"use strict";
const object=v=>v!==null&&typeof v==="object"&&!Array.isArray(v);
const fields=new Set(["text","name","visible","props"]);
const props=new Set(["x","y","z","scale","rotation","opacity","color","fontSize"]);
function validate(commands){
 if(!Array.isArray(commands)||commands.length<1||commands.length>20||JSON.stringify(commands).length>16000)throw Error("Invalid commands");
 const ids=new Set();
 for(const cmd of commands){
  if(!object(cmd)||Object.keys(cmd).some(k=>!["match","set"].includes(k))||
     !object(cmd.match)||Object.keys(cmd.match).length!==1||!Number.isSafeInteger(cmd.match.id)||cmd.match.id<1||
     ids.has(cmd.match.id)||!object(cmd.set)||!Object.keys(cmd.set).length||
     Object.keys(cmd.set).some(k=>!fields.has(k)))throw Error("Use one explicit item ID per command");
  ids.add(cmd.match.id);
  if(cmd.set.props!==undefined&&(!object(cmd.set.props)||!Object.keys(cmd.set.props).length||
     Object.keys(cmd.set.props).some(k=>!props.has(k))))throw Error("Unsupported properties");
 }
 return commands;
}
function preview(commands,plan,isLocked,readProps){
 validate(commands);
 const result=plan(JSON.stringify(commands));
 if(result.additions.length||result.plans.length!==commands.length)throw Error("Item not found");
 return result.plans.map(([before,after])=>{
  if(isLocked(before))throw Error("Item is locked");
  const cmd=commands.find(c=>c.match.id===before.id);
  if(!cmd||cmd.set.text!==undefined&&before.kind!=="text")throw Error("Text requires a text item");
  const old={},next={};
  for(const key of Object.keys(cmd.set)){
   if(key==="props"){
    old.props={};next.props={};
    for(const k of Object.keys(cmd.set.props)){old.props[k]=readProps(before)[k];next.props[k]=readProps(after)[k];}
   }else if(key==="visible"){old.visible=readProps(before).visible;next.visible=readProps(after).visible;}
   else {old[key]=before[key];next[key]=after[key];}
  }
  return {id:before.id,kind:before.kind,before:old,after:next};
 });
}
const api={validate,preview};
if(typeof module==="object"&&module.exports)module.exports=api;else root.TokieMcpEdit=api;
})(globalThis);
