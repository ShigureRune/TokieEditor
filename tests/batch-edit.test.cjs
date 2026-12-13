const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path");
const html=fs.readFileSync(path.join(__dirname,"../index.html"),"utf8");
const a=html.indexOf("function planBatchEdit("),b=html.indexOf("let batchEditSelection=",a);
assert.ok(a>=0&&b>a);const plan=new Function(html.slice(a,b)+"return planBatchEdit;")();
const item=(id,kind,start,layer,extra={})=>({id,kind,start,length:2,layer,props:{opacity:50},...extra});
const items=()=>[item(1,"text",2,0),item(2,"image",5,1)];
test("relative moves preserve spacing and reject overflow",()=>{const x=items();assert.deepEqual(plan(x,[1,2],"time",.5,60,100,12),[{id:1,start:2.5},{id:2,start:5.5}]);assert.deepEqual(plan(x,[1,2],"layer",2,60,100,12),[{id:1,layer:2},{id:2,layer:3}]);assert.equal(x[0].start,2);assert.throws(()=>plan(x,[1,2],"time",-3,60,100,12));assert.throws(()=>plan(x,[1,2],"layer",.5,60,100,12));});
test("settings validate all selected items before mutation",()=>{const x=items();assert.deepEqual(plan(x,[1,2],"opacity",75,60,100,12),[{id:1,props:{opacity:75}},{id:2,props:{opacity:75}}]);assert.equal(plan(x,[1,2],"opacity",50,60,100,12).length,0);assert.throws(()=>plan(x,[1,2],"fontSize",32,60,100,12));x[1].workspaceAnimation={opacity:{}};assert.throws(()=>plan(x,[1,2],"opacity",75,60,100,12));assert.equal(x[0].props.opacity,50);});
test("group completeness and locks",()=>{const g={id:"g"},x=[item(1,"text",2,0,{groupPath:[g]}),item(2,"image",4,1),item(3,"image",6,1,{groupPath:[g]})];assert.throws(()=>plan(x,[1,2],"time",1,60,100,12));assert.equal(plan(x,[1,2,3],"time",1,60,100,12).length,3);g.locked=true;assert.throws(()=>plan(x,[1,2,3],"time",1,60,100,12));});
test("menu paths and shared undo integration",()=>{for(const id of ["tlBatchEdit","wsMenuBatchEdit","batchEditDialog"])assert.ok(html.includes('id="'+id+'"'));assert.ok(html.includes('["tlBatchEdit","複数アイテム一括編集"]'));assert.ok(html.includes('finishNormalHistory(before,"複数アイテム一括編集")'));});

test("Y-up batch edit reflects input once, preserves legacy projects and detects no-ops",()=>{
 const x=items();x[0].props.y=-120;x[1].props.y=0;
 assert.deepEqual(plan(x,[1,2],"y",120,60,100,12,true),[{id:2,props:{y:-120}}]);
 assert.deepEqual(plan(x,[1,2],"y",-100,60,100,12,true),[{id:1,props:{y:100}},{id:2,props:{y:100}}]);
 assert.deepEqual(plan(x,[1,2],"y",120,60,100,12),[{id:1,props:{y:120}},{id:2,props:{y:120}}]);
 assert.deepEqual(plan(x,[1,2],"x",120,60,100,12,true),plan(x,[1,2],"x",120,60,100,12));
 assert.deepEqual(plan(x,[1,2],"time",1,60,100,12,true),plan(x,[1,2],"time",1,60,100,12));
 assert.deepEqual(plan(x,[1,2],"y",0,60,100,12,true),[{id:1,props:{y:0}}]);
 assert.deepEqual(plan(x,[1,2],"y",2161,60,100,12,true),[{id:1,props:{y:-2161}},{id:2,props:{y:-2161}}]);
 assert.throws(()=>plan(x,[1,2],"y",Number.MAX_SAFE_INTEGER+1,60,100,12,true));
 x[1].workspaceAnimation={y:{}};assert.throws(()=>plan(x,[1,2],"y",120,60,100,12,true));
 assert.equal(x[0].props.y,-120);assert.equal(x[1].props.y,0);
 assert.ok(html.includes('fps,maxTime,layerCount,initialOrthographic&&!ymDocument)'));
 assert.ok(html.includes('Y座標を設定（上 +）'));
});
