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
test('cloud fields are deterministic, bounded and vary size and altitude',()=>{
 const field={...p,skyCloudMode:'field',skyCloudCount:16,skyCloudSpreadX:800000,skyCloudSpreadZ:1200000,skyCloudAltitudeVariation:20000,skyCloudSizeVariation:35};
 const a=cloud.instances(field);assert.equal(a.length,16);assert.deepEqual(a,cloud.instances(field));
 assert.notDeepEqual(a,cloud.instances({...field,skyCloudSeed:79}));
 assert.ok(new Set(a.map(v=>v.skyCloudX)).size>1&&new Set(a.map(v=>v.skyCloudBase)).size>1);
 for(const v of a){assert.ok(Math.abs(v.skyCloudX-field.skyCloudX)<=400000);assert.ok(Math.abs(v.skyCloudZ-field.skyCloudZ)<=600000);assert.ok(Math.abs(v.skyCloudBase-field.skyCloudBase)<=20000);}
 assert.deepEqual(cloud.instances({...field,skyCloudCount:0}),[]);
 assert.equal(cloud.instances({...field,skyCloudSpreadX:1e9,skyCloudSpreadZ:100}).length,16);
 assert.deepEqual(cloud.instances({...field,skyCloudMode:'single'}).length,1);
});
test('atmosphere and integrated sky create a field only when enabled',()=>{
 for(const type of ['atmosphere','environment']){
  const sky=lights.createSky(type),row={id:4,layer:2,time:1,item:sky};
  assert.equal(lights.expandSkyCloud(row).length,1);
  const enabled=lights.createSky(type,{skyCloudEnabled:true,skyCloudCount:7});
  const rows=lights.expandEnvironment({...row,item:enabled}).flatMap(lights.expandSkyCloud);
  const generated=rows.filter(r=>lights.skyType(r.item)==='cloud');assert.equal(generated.length,1);
  assert.equal(generated[0].item.props.skyCloudMode,'field');assert.equal(generated[0].item.props.skyCloudCount,7);
 }
 assert.throws(()=>lights.createSky('cloud',{skyCloudCount:1.5}));
});
test('aerial perspective changes cloud color while preserving opacity',()=>{
 const clear=image(),hazy=cloud.raster(p,0,[0,0,2000],basis,1080,1920,1080,160,90,sun,1,{color:[110,170,220],strength:.6});
 assert.ok(clear.some((v,i)=>i%4===3&&v>30));
 assert.ok(clear.every((v,i)=>i%4!==3||v===hazy[i]));assert.notDeepEqual(clear,hazy);
 const mirrored=image({...p,_cloudMirrorX:true});assert.notDeepEqual(clear,mirrored);
});
