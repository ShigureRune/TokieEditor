const test=require("node:test"),assert=require("node:assert/strict");
const L=require("../engine/tokie-model-lights.js");
const row=(index=0)=>({index,type:"spot",enabled:true,color:"#abcdef",intensity:5,
 position:[1,2,3],rotation:[10,20,30],range:12,angle:45,penumbra:.2});
test("model light overrides are validated, copied and ordered",()=>{
 const a=row(2),b=row(0),out=L.validate([a,b]);
 assert.deepEqual(out.map(r=>r.index),[0,2]);assert.notEqual(out[1].position,a.position);
 for(const bad of [[a,a],[{...a,type:"ambient"}],[{...a,index:64}],[{...a,intensity:NaN}],
  [{...a,position:[0,Infinity,0]}],[{...a,angle:91}],[{...a,color:"red"}],[{...a,extra:1}]])assert.throws(()=>L.validate(bad));
 assert.equal(L.validate([{...a,angle:90}])[0].angle,90);
});
test("overrides apply only to the instance and reset to its original values",()=>{
 const T={SRGBColorSpace:"srgb",MathUtils:{radToDeg:x=>x*180/Math.PI,degToRad:x=>x*Math.PI/180}};
 const light={isSpotLight:true,visible:true,intensity:5,distance:12,angle:Math.PI/4,penumbra:.2,
  color:{getHexString:()=>"abcdef",set(v){this.value=v;}},position:{toArray:()=>[1,2,3],fromArray(v){this.value=[...v];}},
  rotation:{x:0,y:0,z:0,set(...v){this.value=v;}}};
 const model={traverse(fn){fn(light);}},state=L.collect(model,T);
 L.apply(state,[{...row(),enabled:false,intensity:40}],T);
 assert.equal(light.visible,false);assert.equal(light.intensity,40);assert.deepEqual(light.position.value,[1,2,3]);
 L.apply(state,[],T);assert.equal(light.visible,true);assert.equal(light.intensity,5);
 assert.throws(()=>L.apply(state,[{...row(),type:"point"}],T));
 assert.throws(()=>L.apply(state,[row(1)],T));
});
test("fitting preserves positional illumination and does not accumulate scaling",()=>{
 const point={isPointLight:true,intensity:3,distance:4},sun={isDirectionalLight:true,intensity:2};
 const rows=L.photometry({traverse(fn){fn(point);fn(sun);}});
 L.scalePhotometry(rows,10);assert.equal(point.intensity,300);assert.equal(point.distance,40);assert.equal(sun.intensity,2);
 L.scalePhotometry(rows,2);assert.equal(point.intensity,12);assert.equal(point.distance,8);
 assert.throws(()=>L.scalePhotometry(rows,0));
});
