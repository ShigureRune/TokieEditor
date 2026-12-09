const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path");
const html=fs.readFileSync(path.join(__dirname,"../index.html"),"utf8");
const a=html.indexOf("function planRippleDelete("),b=html.indexOf("function rippleDelete(",a);
const plan=new Function(html.slice(a,b)+"return planRippleDelete;")();
const item=(id,start,length,layer=0,groupPath=[])=>({id,start,length,layer,groupPath,offset:2});
test("ripple shifts all later tracks equally without mutating source",()=>{const items=[item(1,2,3),item(2,5,2),item(3,6,1,3),item(4,0,2)];assert.deepEqual(plan(items,1),{id:1,start:2,duration:3,moves:[{id:2,start:2},{id:3,start:3}]});assert.equal(items[1].start,5);assert.equal(items[2].offset,2);});
test("overlapping content cannot be implicitly trimmed or deleted",()=>{for(const other of [item(2,1,2),item(2,3,1),item(2,4,3),item(2,0,10)])assert.throws(()=>plan([item(1,2,3),other],1),/重なって/);});
test("group integrity and locks are protected",()=>{const g={id:"g"},locked={id:"g",locked:true};assert.throws(()=>plan([item(1,2,3,0,[g])],1),/グループ/);assert.throws(()=>plan([item(1,2,3),item(2,0,2,0,[g]),item(3,5,1,0,[g])],1),/またぐ/);assert.throws(()=>plan([item(1,2,3),item(2,5,1,0,[locked])],1),/ロック/);assert.equal(plan([item(1,2,3),item(2,5,1,0,[g]),item(3,6,1,1,[g])],1).moves.length,2);});
test("explicit ripple command shares history without replacing normal delete",()=>{for(const id of ["tlRippleDelete","wsMenuRippleDelete"])assert.ok(html.includes('id="'+id+'"'));assert.ok(html.includes('["tlRippleDelete","リップル削除"]'));assert.ok(html.includes('finishNormalHistory(before,"リップル削除（全レイヤー）")'));assert.ok(html.includes('by("tlDelete").onclick=remove;'));});
