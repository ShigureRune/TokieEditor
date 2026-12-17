const test=require("node:test"),assert=require("node:assert/strict");
const W=require("../engine/tokie-timeline-worlds.js");
test("old project stays single section and explicit boundaries retain global IDs",()=>{
 assert.deepEqual(W.sections(undefined,12),[{world:1,start:0,end:12}]);
 assert.deepEqual(W.sections([0,4],12),[{world:1,start:0,end:4},{world:2,start:4,end:12}]);
 assert.equal(W.sectionFor([0,4],12,6).world,2);
});
test("validate strictly and append without moving existing tracks",()=>{
 assert.deepEqual(W.append([0,4],12,4),{starts:[0,4,12],layerCount:16});
 assert.deepEqual(W.command({starts:[0,4]},12),{starts:[0,4],layerCount:12});
 for(const x of [[],[1],[0,0],[0,12],[0,2.5],null])assert.throws(()=>W.normalize(x,12));
 assert.throws(()=>W.append([0],512,1));assert.throws(()=>W.command({starts:[0],layerCount:3},12));
 assert.throws(()=>W.command({starts:[0],unknown:1},12));
});
test("vertical target accounts for inserted headers and collapsed rows",()=>{
 const rows=[{layer:0,center:20},{layer:1,center:54},{layer:6,center:122}];
 assert.equal(W.closestLayer(rows,1,68),6);
 assert.equal(W.closestLayer(rows,6,-102),0);
 assert.equal(W.closestLayer(rows,1,0),1);
});

test("four worlds are the maximum across append, command and save validation",()=>{
 assert.equal(W.MAX_WORLDS,4);
 let state={starts:[0],layerCount:12};
 for(let i=0;i<3;i++)state=W.append(state.starts,state.layerCount,4);
 assert.deepEqual(state,{starts:[0,12,16,20],layerCount:24});
 assert.throws(()=>W.append(state.starts,state.layerCount,4),/最大4/);
 assert.deepEqual(W.command({starts:[0,3,6,9]},12),{starts:[0,3,6,9],layerCount:12});
 assert.throws(()=>W.normalize([0,2,4,6,8],12),/最大4/);
 assert.throws(()=>W.command({starts:[0,2,4,6,8]},12),/最大4/);
 assert.deepEqual(state,{starts:[0,12,16,20],layerCount:24});
});

test("item world metadata is derived for legacy files and validated for explicit files",()=>{
 const starts=[0,3,6,9];
 for(let layer=0;layer<12;layer++){
  const worldId=Math.floor(layer/3)+1;
  assert.equal(W.itemWorldId(starts,12,layer),worldId);
  assert.equal(W.validateItemWorld({layer},starts,12),worldId);
  assert.equal(W.validateItemWorld({layer,worldId},starts,12),worldId);
 }
 assert.equal(W.validateItemWorld({layer:11},undefined,12),1);
 for(const worldId of [0,5,1.5,"2",null,undefined,1,3,4])assert.throws(()=>W.validateItemWorld({layer:4,worldId},starts,12),/worldId/);
 for(const layer of [-1,12,1.5,"2"])assert.throws(()=>W.itemWorldId(starts,12,layer));
 assert.equal(W.itemWorldId([0,4],12,3),1);
 assert.equal(W.itemWorldId([0,3],12,3),2);
});
