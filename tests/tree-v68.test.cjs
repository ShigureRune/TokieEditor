const test=require("node:test"),assert=require("node:assert/strict");
const tree=require("../engine/tokie-tree-v68.js"),world=require("../engine/tokie-world-terrain.js");
const procedural=require("../engine/tokie-procedural.js"),environment=require("../engine/tokie-world-environment.js");

test("all nearby broadleaf trees use V6.8 without a two-tree cap",()=>{
 const trees=[0,500,1000,1500,2499,2500].map((x,first)=>({x,y:0,z:0,first}));
 trees.push({x:0,y:0,z:0,boreal:true});
 assert.deepEqual(world.detailedTrees(trees,0,0,0).map(t=>t.first),[0,1,2,3,4]);
 assert.deepEqual(world.detailedTrees(trees,0,0,3000),[]);
});

test("tree detail distance is configurable and zero covers the rendered radius",()=>{
 const trees=[0,2499,2500,5000,9999,10000].map((x,first)=>({x,y:0,z:0,first}));
 assert.deepEqual(world.detailedTrees(trees,0,0,0).map(t=>t.first),[0,1]);
 assert.deepEqual(world.detailedTrees(trees,0,0,0,50,100).map(t=>t.first),[0,1,2]);
 assert.deepEqual(world.detailedTrees(trees,0,0,0,0,100).map(t=>t.first),[0,1,2,3,4]);
 assert.deepEqual(world.detailedTrees(trees,0,0,50000,0,100).map(t=>t.first),[0,1,2,3,4]);
 assert.equal(procedural.normalize({mode:"world",worldTreeDetailDistance:0}).worldTreeDetailDistance,0);
 assert.equal(world.settings({worldTreeDetailDistance:75}).worldTreeDetailDistance,75);
 const settings=environment.terrainSettings({envTerrainTreeDetailDistance:0});
 assert.equal(procedural.normalize(settings).worldTreeDetailDistance,0);
 assert.equal(environment.terrainSettings({}).worldTreeDetailDistance,25);
 const lights=require("../engine/tokie-lights.js");
 const light=lights.create("ambient",{ambientMode:"environment",envTerrainTreeDetailDistance:0});
 assert.equal(lights.create("ambient",JSON.parse(JSON.stringify(light.props))).props.envTerrainTreeDetailDistance,0);
 assert.throws(()=>lights.create("ambient",{envTerrainTreeDetailDistance:1501}));
 for(const value of [-1,1501,"0"])assert.throws(()=>procedural.normalize({worldTreeDetailDistance:value}));
});

test("V6.8 generates deterministic finite branch and leaf geometry",()=>{
 const a=tree.generate({seed:71,density:.005}),b=tree.generate({seed:71,density:.005});
 assert.equal(a.leaves,240);assert.ok(a.branches>0);
 assert.equal(a.vertices.length%13,0);assert.ok(a.vertices.every(Number.isFinite));
 assert.deepEqual(a.vertices,b.vertices);
 const kinds=new Set();for(let i=8;i<a.vertices.length;i+=13)kinds.add(a.vertices[i]);
 assert.ok(kinds.has(0)&&kinds.has(2));
 assert.notDeepEqual(a.vertices,tree.generate({seed:72,density:.005}).vertices);
 assert.throws(()=>tree.generate({density:2}));assert.throws(()=>tree.generate({seed:-1}));
});
test("V6.8 defaults on and explicit overrides survive environment settings",()=>{
 assert.equal(procedural.normalize({mode:"world"}).worldTreeDetail,true);
 assert.equal(world.settings({}).worldTreeDetail,true);
 assert.equal(environment.fields.envTerrainTreeDetail.value,true);
 assert.equal(environment.terrainSettings({}).worldTreeDetail,true);
 assert.equal(procedural.normalize({mode:"world",worldTreeDetail:false}).worldTreeDetail,false);
 assert.equal(environment.terrainSettings({envTerrainTreeDetail:false}).worldTreeDetail,false);
 const p=environment.terrainSettings({envTerrainTreeDetail:true});
 assert.equal(world.settings(p).worldTreeDetail,true);
 assert.equal(procedural.normalize(p).worldTreeDetail,true);
 assert.throws(()=>world.settings({worldTreeDetail:1}));
 assert.throws(()=>procedural.normalize({worldTreeDetail:"true"}));
});
test("tree ranges are valid in tiles and combined geometry",()=>{
 const p={seed:42,worldResolution:8,worldTrees:100,worldScale:12000};
 const tile=world.makeTile(-1,0,p);
 assert.ok(tile.trees.length>0);
 for(const t of tile.trees){assert.ok(t.first>=0&&t.last>t.first&&t.last<=tile.indices.length);
  assert.equal((t.last-t.first)%3,0);assert.ok(Number.isFinite(t.x+t.y+t.z+t.height+t.seed));}
 const a=world.build(0,0,p),b=world.build(1,1,p);
 assert.deepEqual(a.trees,b.trees);
 for(const t of a.trees)assert.ok(t.first>=0&&t.last>t.first&&t.last<=a.indices.length);
});

test("foliage forms local clusters without changing the branch skeleton",()=>{
 const a=tree.generate({seed:71,density:.1}),b=tree.generate({seed:71,density:0});
 assert.deepEqual(a.vertices.subarray(0,b.vertices.length),b.vertices);
 const points=[];let last="";
 for(let i=0;i<a.vertices.length;i+=13)if(a.vertices[i+8]===2){
  const p=Array.from(a.vertices.subarray(i+10,i+13)),key=p.join(",");
  if(key!==last){points.push(p);last=key;}
 }
 assert.equal(points.length,a.leaves);
 const size=.3,cells=new Map(),key=(x,y,z)=>[x,y,z].join(",");
 for(const p of points){const k=key(...p.map(v=>Math.floor(v/size)));if(!cells.has(k))cells.set(k,[]);cells.get(k).push(p);}
 let neighbors=0;
 for(const p of points){const c=p.map(v=>Math.floor(v/size));
  for(let x=-1;x<=1;x++)for(let y=-1;y<=1;y++)for(let z=-1;z<=1;z++)
   for(const q of cells.get(key(c[0]+x,c[1]+y,c[2]+z))||[])
    if(p!==q&&Math.hypot(...p.map((v,i)=>v-q[i]))<size)neighbors++;
 }
 assert.ok(neighbors/points.length>5,"nearby leaves should form local clusters");
});

test("broadleaf crowns spread laterally across seeds",()=>{
 for(const seed of [1,71,123,999]){
  const {vertices}=tree.generate({seed,density:0});
  const lo=[Infinity,Infinity,Infinity],hi=[-Infinity,-Infinity,-Infinity];
  for(let i=0;i<vertices.length;i+=13)for(let k=0;k<3;k++){
   lo[k]=Math.min(lo[k],vertices[i+k]);hi[k]=Math.max(hi[k],vertices[i+k]);
  }
  const span=hi.map((v,i)=>v-lo[i]);
  assert.ok(Math.max(span[0],span[2])>span[1]*.90);
 }
});
