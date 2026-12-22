const test=require('node:test'),assert=require('node:assert/strict');
const cloud=require('../engine/tokie-cumulus.js');

test('vertical development changes the cloud silhouette without clipping the volume',()=>{
 const low=cloud.densityGrid(42,.65,0),high=cloud.densityGrid(42,.65,1);
 function top(grid){
  let highest=0;
  for(let y=1;y<50;y++)for(let x=1;x<20;x++)for(let z=1;z<20;z++){
   if(cloud.sample(grid,x/20,y/50,z/20)>.1)highest=Math.max(highest,y/50);
  }
  return highest;
 }
 assert.ok(top(high)>top(low)+.25);
 for(const grid of [low,high])for(const t of [.2,.5,.8]){
  assert.equal(cloud.sample(grid,0,t,.5),0);
  assert.equal(cloud.sample(grid,1,t,.5),0);
  assert.equal(cloud.sample(grid,.5,t,0),0);
  assert.equal(cloud.sample(grid,.5,t,1),0);
 }
});

test('ordinary cumulus keeps a broad lower body and a narrower crown',()=>{
 for(const seed of [7,42,85,123]){
  const grid=cloud.densityGrid(seed,.60,.65);
  function area(y){
   let count=0;
   for(let i=1;i<32;i++)for(let j=1;j<32;j++)
    if(cloud.sample(grid,i/32,y,j/32)>.15)count++;
   return count;
  }
  assert.equal(area(.015),0);
  assert.ok(area(.12)>area(.42));
  assert.ok(area(.42)>0);
  assert.equal(area(.75),0);
 }
});
