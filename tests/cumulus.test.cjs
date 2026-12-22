const test=require('node:test'),assert=require('node:assert/strict');
const cloud=require('../engine/tokie-cumulus.js'),lights=require('../engine/tokie-lights.js');
const p=lights.createSky('cloud',{skyCloudWind:0,skyCloudSpeed:0}).props;
const basis=[[1,0,0],[0,1,0],[0,0,-1]],sun=[0,-1,0];
const image=(props=p,time=0,dir=sun)=>cloud.raster(props,time,[0,0,2000],basis,1080,1920,1080,160,90,dir);
test('cumulus bounds follow world coordinates and wind in metres per second',()=>{
 const a=cloud.bounds(p,0),b=cloud.bounds({...p,skyCloudWind:2},3);
 assert.equal(b.lo[0]-a.lo[0],600);assert.equal(a.hi[1],-100000);
 assert.deepEqual(cloud.intersect([0,0,2],[0,0,-1],[-1,-1,-1],[1,1,1]),[1,3]);
 assert.equal(cloud.intersect([2,0,2],[0,0,-1],[-1,-1,-1],[1,1,1]),null);
});
test('cumulus renders deterministic volumetric opacity and self-lighting',()=>{
 const a=image(),b=image();assert.deepEqual(a,b);
 assert.ok(a.some((v,i)=>i%4===3&&v>30));
 assert.ok(!image({...p,skyCloudDensity:0}).some(v=>v!==0));
 assert.notDeepEqual(a,image({...p,skyCloudSeed:79}));
 assert.notDeepEqual(a,image(p,0,[0,0,1]));
});
test('cumulus remains visible when the camera turns toward world X',()=>{
 const rotated=[[0,0,1],[0,1,0],[1,0,0]],side={...p,skyCloudX:400000,skyCloudZ:0};
 const a=cloud.raster(side,0,[0,0,0],rotated,1080,1920,1080,160,90,sun);
 assert.ok(a.some((v,i)=>i%4===3&&v>30));
 const back=cloud.raster(side,0,[0,0,0],[[0,0,-1],[0,1,0],[-1,0,0]],1080,1920,1080,160,90,sun);
 assert.ok(!back.some(v=>v!==0));
});
