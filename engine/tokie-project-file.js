/* Session-scoped project file target. Never silently overwrite an imported JSON/YMMP. */
(function(root){
"use strict";
const types=[{description:"Tokie プロジェクト",accept:{"application/json":[".tkie"]}}];
function fileName(name){return (String(name||"Untitled").replace(/\.tkie$/i,"").replace(/[\\/:*?"<>|\x00-\x1f]/g,"_").trim()||"Untitled")+".tkie";}
function projectName(name){if(!/\.tkie$/i.test(name))throw Error(".tkie ファイルを選択してください。");return name.slice(0,-5).trim()||"Untitled";}
function create(host){
 let handle=null;
 return {
  get target(){return handle;},
  restore(value){handle=value&&/\.tkie$/i.test(value.name)&&typeof value.createWritable==="function"?value:null;},
  reset(){handle=null;},
  get supported(){return typeof host.showSaveFilePicker==="function";},
  get canOpen(){return typeof host.showOpenFilePicker==="function";},
  async pickOpen(){const [h]=await host.showOpenFilePicker({multiple:false,types:[{description:"Tokie プロジェクト",accept:{"application/json":[".tkie",".json"]}}]});return {handle:h,file:await h.getFile()};},
  async save({name,as=false,detached=false,serialize}){
   let chosen=!as&&!detached?handle:null;
   if(!chosen){
    if(!this.supported)return null;
    chosen=await host.showSaveFilePicker({suggestedName:fileName(name),types,excludeAcceptAllOption:true});
   }
   const actualName=projectName(chosen.name);
   const blob=serialize(actualName);
   const stream=await chosen.createWritable();
   try{await stream.write(blob);await stream.close();}catch(error){try{await stream.abort();}catch{}throw error;}
   // Change the active target only after a complete successful write.
   if(!detached)handle=chosen;
   return {name:actualName,fileName:chosen.name};
  }
 };
}
const api=Object.freeze({create,fileName,projectName});
if(typeof module==="object"&&module.exports)module.exports=api;else root.TokieProjectFile=api;
})(globalThis);
