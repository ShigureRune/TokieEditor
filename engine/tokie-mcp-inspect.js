// Read-only summaries. Never serialize asset blobs or the full project.
(function(root){
"use strict";
function items(clips,offset=0,limit=20,kind=null){
 if(!Number.isSafeInteger(offset)||offset<0||!Number.isSafeInteger(limit)||limit<1||limit>50||
    !(kind===null||typeof kind==="string"&&kind.length<=32))throw Error("Invalid pagination");
 const selected=kind===null?clips:clips.filter(c=>c.kind===kind);
 const rows=[];let bytes=0;
 for(const c of selected.slice(offset,offset+limit)){
  const row={id:c.id,kind:c.kind,name:String(c.name||"").slice(0,200),layer:c.layer,start:c.start,length:c.length};
  for(const key of ["props","light","cameraItem","particle"]){
   if(!c[key])continue;
   const json=JSON.stringify(c[key]);
   if(json.length<=12000)row[key]=JSON.parse(json);
   else (row.omitted??=[]).push(key);
  }
  const size=new TextEncoder().encode(JSON.stringify(row)).length;
  if(bytes+size>120000&&rows.length)break;
  bytes+=size;rows.push(row);
 }
 return {total:selected.length,offset,items:rows,nextOffset:offset+rows.length<selected.length?offset+rows.length:null};
}
const api={items};
if(typeof module==="object"&&module.exports)module.exports=api;else root.TokieMcpInspect=api;
})(globalThis);
