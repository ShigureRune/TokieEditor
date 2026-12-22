const test=require('node:test'),assert=require('node:assert/strict');
const cloud=require('../engine/tokie-cumulus.js'),lights=require('../engine/tokie-lights.js');

test('sun scattering is finite, bounded and stronger toward the sun',()=>{
 const back=cloud.sunPhase(-1),side=cloud.sunPhase(0),front=cloud.sunPhase(1);
 assert.ok(Number.isFinite(back)&&back>0&&back<side&&side<front);
 assert.equal(cloud.sunPhase(2),front);
 assert.equal(cloud.sunPhase(-2),back);
 assert.ok(front<2);
});

test('single cloud lighting responds to sun direction and is repeatable',()=>{
 const p={...lights.createSky('cloud').props,skyCloudMode:'single',skyCloudX:0,skyCloudBase:1000,
  skyCloudZ:-100000,skyCloudWind:0,skyCloudSpeed:0};
 const basis=[[1,0,0],[0,1,0],[0,0,-1]];
 const render=sun=>cloud.raster(p,0,[0,0,0],basis,120,240,120,240,120,sun);
 const a=render([0,-1,0]),b=render([0,0,-1]);
 assert.ok(a.some((v,i)=>i%4===3&&v>30));
 assert.deepEqual(a,render([0,-1,0]));
 assert.notDeepEqual(a,b);
});
