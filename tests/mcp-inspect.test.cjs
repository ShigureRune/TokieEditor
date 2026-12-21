const test=require("node:test"),assert=require("node:assert/strict");
const inspect=require("../engine/tokie-mcp-inspect.js");
test("pagination, filtering and omitted large settings",()=>{
 const clips=Array.from({length:60},(_,id)=>({id,kind:id%2?"light":"text",props:{x:id},file:"private"}));
 const first=inspect.items(clips,0,20,"light");
 assert.equal(first.total,30);assert.equal(first.nextOffset,20);
 assert.equal(first.items[0].id,1);assert.equal(first.items[0].file,undefined);
 assert.equal(inspect.items(clips,20,20,"light").nextOffset,null);
 const big=inspect.items([{id:1,kind:"model",props:{data:"x".repeat(13000)}}]);
 assert.deepEqual(big.items[0].omitted,["props"]);
 assert.throws(()=>inspect.items(clips,-1));assert.throws(()=>inspect.items(clips,0,51));
});
