const test=require("node:test"),assert=require("node:assert/strict");
const lights=require("../engine/tokie-lights.js"),render=require("../engine/tokie-light-render.js");
const row=(id,type,props={},layer=2,time=0)=>({id,item:lights.create(type,props),layer,time});
test("shared receiver scope preserves layer and explicit target rules",()=>{
 const rows=[row(1,"point"),row(2,"spot",{targetMode:"selected",targetIds:"7"}),row(3,"area",{targetMode:"selected",targetIds:"8"}),row(4,"fog"),row(5,"ambient",{},0)];
 assert.deepEqual(render.receiverRows(rows,7,0).map(r=>r.id),[1,2]);
 assert.deepEqual(render.receiverRows(rows,8,0).map(r=>r.id),[1,3]);
 assert.deepEqual(render.receiverRows(rows,7,2),[]);
 assert.equal(render.planeExposure(rows,7,0).length,2);
});
test("shared GPU descriptors preserve type, coordinates, range and shadow settings",()=>{
 const rows=[row(1,"point",{x:2,y:3,z:4,intensity:400,range:100,shadows:true}),row(2,"spot",{rotationX:45,angle:60,softness:25}),row(3,"directional"),row(4,"area",{width:20,height:40}),row(5,"mirrorBall",{colorMode:"rainbow",dotCount:32},2,2),row(6,"ambient")];
 const d=render.planeExposure(rows,7,0);
 assert.deepEqual([d[0].x,d[0].y,d[0].z,d[0].range],[2,-3,4,200]);
 assert.equal(d[0].shadow.id,1);
 assert.equal(d[0].gain,render.strength(400));
 assert.deepEqual(d[1].shape,[1,Math.PI/6,.25]);
 assert.deepEqual(d[2].shape,[2,0,0]);
 assert.deepEqual(d[3].shape,[3,10,20]);
 assert.equal(d[4].shape[2],32);
 assert.equal(d[4].mirrorColorMode,2);
 assert.deepEqual(d[5].shape,[0,0,0]);
});
test("prepared exposure preserves RGB composition and neutral-light rules",()=>{
 const rows=[row(1,"point",{x:0,y:0,z:0,color:"#ff8800"}),row(2,"spot",{targetMode:"selected",targetIds:"7",color:"#0088ff"}),row(3,"ambient",{intensity:20}),row(4,"fog")];
 const pose={x:0,y:0,z:0,width:200,height:100,scale:1};
 for(const disabled of [undefined,false,true]){
  const sample=render.prepareExposure(rows,7,0,disabled),map=render.exposureMap(rows,7,pose,0,8,4,disabled);
  for(let y=0;y<4;y++)for(let x=0;x<8;x++){
   const point=render.surfacePoint(pose,(x+.5)/8,(y+.5)/4);
   const rgb=render.objectLight(rows,7,point,0);
   const expected=rgb.map(v=>(disabled??true)?2*v:1+v);
   assert.deepEqual(sample(point),expected);
   assert.deepEqual([...map.slice((y*8+x)*4,(y*8+x)*4+4)],[...expected.map(v=>Math.round(v*127.5)),255]);
  }
 }
});
test("exposure map checks target ID once for each source",()=>{
 let reads=0;
 const source=row(1,"point",{targetMode:"selected",targetIds:"7"});
 Object.defineProperty(source.item.props,"targetIds",{get(){reads++;return "7";}});
 render.exposureMap([source],7,{x:0,y:0,z:0,width:100,height:100,scale:1},0,16,16);
 assert.equal(reads,1);
});
