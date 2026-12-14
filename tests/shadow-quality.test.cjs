const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path"),vm=require("node:vm");
const scope={};vm.runInNewContext(fs.readFileSync(path.join(__dirname,"../engine/renderer/lighting.js"),"utf8"),scope);
const L=scope.TokieRendererLighting;
const entry=(id,type="point",gain=1,strength=1,range=100)=>({gain,sourceGain:1,range,shadow:{id,type,strength,softness:20,range}});
test("shadow candidate must exist in the actual native light budget",()=>{
 const rows=Array.from({length:16},()=>({gain:0}));
 rows[0]=entry(1,"spot",.1);rows.push(entry(17));
 assert.equal(L.strongestShadow(rows).id,1);
 assert.equal(L.strongestShadow(rows.slice(1,16)),null);
});
test("shadow selection uses receiver gain and rejects unsupported and zero-range sources",()=>{
 assert.equal(L.strongestShadow([entry(1,"area"),entry(2,"point",1,1,0),entry(3,"point",.1),entry(4,"spot",.6,.5),entry(5,"directional",.9,0,0)]).id,4);
 assert.equal(L.strongestShadow([entry(1,"directional",.3,1,0)]).id,1);
 assert.equal(L.strongestShadow([entry(1,"point",0),entry(2,"spot",1,0)]),null);
 assert.equal(L.strongestShadow([entry(1),entry(2)]).id,1);
});
test("map budget scales with project size while normalized blur stays constant",()=>{
 for(const point of [true,false]){
  const sizes=[720,1920,3840].map(extent=>L.shadowMapSettings(point,extent,80));
  assert.equal(sizes[0].size*2,sizes[1].size);
  assert.equal(sizes[1].size*2,sizes[2].size);
  assert.equal(sizes[0].radius/sizes[0].size,sizes[2].radius/sizes[2].size);
  assert.ok(sizes[2].size*(point?4:1)<=4096);
  assert.ok(L.shadowMapSettings(point,1920,100).radius>L.shadowMapSettings(point,1920,0).radius);
 }
 assert.equal(L.shadowMapSettings(false,NaN,0).size,1024);
});
test("native light configuration applies map size, blur and preserves camera bounds",()=>{
 for(const point of [true,false]){
  const camera={updateProjectionMatrix(){this.updated=true;}};
  const light={isPointLight:point,isDirectionalLight:!point,shadow:{camera,mapSize:{set(x,y){this.x=x;this.y=y;}}}};
  L.configureShadow(light,{strength:.65,softness:60,range:point?600:0},3840);
  assert.equal(light.castShadow,true);
  assert.equal(light.shadow.mapSize.x,point?1024:2048);
  assert.equal(light.shadow.radius,point?8:-8);
  assert.equal(light.shadow.intensity,.65);
  assert.equal(camera.far,point?600:11520);
  assert.equal(camera.updated,true);
  if(!point)assert.equal(camera.left,-3840);
 }
});
