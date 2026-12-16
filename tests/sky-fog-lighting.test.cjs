const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs");
const R=require("../engine/tokie-light-render.js"),V=require("../engine/tokie-volume-fog.js"),L=require("../engine/tokie-lights.js"),C=require("../engine/tokie-camera.js");
const fog={id:5,layer:1,item:L.create("fog",{color:"#aab5c5"}),volume:{fogX:0,fogY:0,fogZ:500,fogWidth:4000,fogHeight:2400,fogDepth:2000,fogNoise:0,fogEdge:0,fogQuality:1,fogSeed:1,fogWindX:0,fogWindY:0,fogWindZ:0}};
const light=(type,props={},layer=2)=>({id:7,layer,skyAutoLight:true,item:L.create(type,props)});
test("finite sky fog responds to direction and spectral color without changing density",()=>{
 const sun=light("directional",{rotationX:90,rotationY:0,color:"#ff5522",intensity:100});
 const amb=light("ambient",{color:"#2233ff",intensity:10});
 const [lit]=R.skyFogRows([fog],[sun,amb]),a=V.prepare(lit,C.defaultItem()),b=V.prepare(fog,C.defaultItem());
 const toward=V.scatterColor(a,[0,0,-1]),away=V.scatterColor(a,[0,0,1]);
 assert.ok(toward[0]>away[0]&&toward[0]>toward[2]);
 assert.equal(V.integrate(a,V.ray(a,.5,.5,1920,1080)),V.integrate(b,V.ray(b,.5,.5,1920,1080)));
 const x=V.raster([a],8,4,1920,1080),y=V.raster([b],8,4,1920,1080);
 assert.notDeepEqual(x,y);for(let i=3;i<x.length;i+=4)assert.equal(x[i],y[i]);
 assert.equal(fog.skyIllumination,undefined);
});
test("scope, selection and legacy fog remain independent; no duplicated finite medium",()=>{
 const ordinary={id:8,layer:2,item:L.create("directional")};
 const sun=light("directional",{color:"#ff7733"});
 for(const source of [ordinary,light("directional",{},1),light("directional",{targetMode:"selected",targetIds:"99"}),light("directional",{enabled:false})])assert.equal(R.skyFogRows([fog],[source])[0],fog);
 const legacy={...fog,volume:undefined},global={...legacy,item:L.create("fog",{fogMode:"volume"})};
 assert.equal(R.skyFogRows([legacy],[sun])[0],legacy);
 const [finite,g]=R.skyFogRows([fog,global],[sun]);
 assert.equal(R.volumetricFog([finite]),null);assert.equal(R.legacyFogAppearance([finite,g]).alpha,0);
 assert.equal(R.depthFog([g]).density,R.depthFog([global]).density);assert.notEqual(g.item.props.color,global.item.props.color);
 assert.ok(fs.readFileSync("index.html","utf8").includes("TokieLightRender.skyFogRows(fogs,lights)"));
});

test("fluorescent line scattering is local, scoped, bounded, and preserves fog opacity",()=>{
 const lamp={id:11,layer:2,item:L.create("fluorescent",{x:0,y:0,z:500,tubeLength:200,range:150,autoRange:false,intensity:200,tubeFogStrength:100,color:"#ff5522",emitterVisible:false})};
 const base={...fog,volume:{...fog.volume,fogWidth:800,fogHeight:800,fogDepth:400},item:L.create("fog",{color:"#303030",intensity:400})};
 const lit=R.fluorescentFogRows([base],[lamp])[0],v=V.prepare(lit,C.defaultItem()),plain=V.prepare(base,C.defaultItem());
 assert.equal(lit.tubeIllumination.length,1);
 assert.ok(V.tubeGain(v.tubes[0],90,0,500)>0);
 assert.equal(V.tubeGain(v.tubes[0],0,200,500),0);
 const a=V.raster([v],16,16,800,800),b=V.raster([plain],16,16,800,800);
 const i=(8*16+8)*4;
 assert.ok(a[i]>b[i]&&a[i]>a[i+2]);
 for(let k=3;k<a.length;k+=4)assert.equal(a[k],b[k]);
 assert.deepEqual(V.raster([v],16,16,800,800),a);
 assert.equal(base.tubeIllumination,undefined);
 for(const props of [{enabled:false},{intensity:0},{tubeFogStrength:0},{targetMode:"selected",targetIds:"99"},{x:10000}]){
  const other={...lamp,item:L.create("fluorescent",{...lamp.item.props,...props})};
  assert.equal(R.fluorescentFogRows([base],[other])[0],base);
 }
 assert.equal(R.fluorescentFogRows([base],[{...lamp,layer:1}])[0],base);
 assert.equal(R.fluorescentFogRows([{...base,volume:undefined}],[lamp])[0].tubeIllumination,undefined);
 assert.equal(R.fluorescentFogRows([base],[lamp,{...lamp,id:12},{...lamp,id:13}])[0].tubeIllumination.length,2);
 const yLamp={...lamp,item:L.create("fluorescent",{...lamp.item.props,y:100,rotationZ:0})};
 assert.deepEqual(R.fluorescentFogRows([base],[yLamp])[0].tubeIllumination[0].origin,[0,-100,500]);
 assert.throws(()=>L.create("fluorescent",{tubeFogStrength:201}));
});
