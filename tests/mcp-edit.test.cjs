const test=require("node:test"),assert=require("node:assert/strict");
const {validate,preview}=require("../engine/tokie-mcp-edit.js");
const cmd=[{match:{id:1},set:{text:"new",props:{opacity:50}}}];
test("reject broad, duplicate and unsupported edits",()=>{
 for(const x of [[],[{match:{},set:{text:"a"}}],[...cmd,...cmd],[{match:{id:1},set:{layer:2}}],
 [{match:{id:1},set:{props:{hidden:true}}}]])assert.throws(()=>validate(x));
});
test("preview reports only requested values and rejects locked items",()=>{
 const old={id:1,kind:"text",text:"old",props:{opacity:100}},next={...old,text:"new",props:{opacity:50}};
 const plan=()=>({plans:[[old,next]],additions:[]});
 assert.deepEqual(preview(cmd,plan,()=>false,c=>c.props),[{id:1,kind:"text",before:{text:"old",props:{opacity:100}},after:{text:"new",props:{opacity:50}}}]);
 assert.throws(()=>preview(cmd,plan,()=>true,c=>c.props));
});
