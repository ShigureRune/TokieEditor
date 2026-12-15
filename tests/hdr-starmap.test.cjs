const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs");
const S=require("../engine/tokie-starmap.js"),L=require("../engine/tokie-lights.js"),A=require("../engine/tokie-celestial3d.js");
test("NASA celestial convention: RA increases left, north is up, seam wraps",()=>{
 assert.deepEqual(S.uv([1,0,0]),[.5,.5]);assert.deepEqual(S.uv([0,1,0]),[.25,.5]);assert.deepEqual(S.uv([0,-1,0]),[.75,.5]);assert.deepEqual(S.uv([0,0,1]),[.5,0]);
 const map={width:2,height:1,data:new Float32Array([2,4,8,6,8,12])};
 assert.deepEqual(S.sample(map,0,.5,[0,0,0]),[4,6,10]);assert.deepEqual(S.sample(map,1,.5,[0,0,0]),[4,6,10]);
});
test("calendar inverse follows the observed sky and preserves unit length",()=>{
 const f=A.calendarFrame(43200,L.createSky("time",{skyDate:"2026-12-15",skyLatitude:35,skyLongitude:140,skyUtcOffset:9}).props);
 const eq=[0,0,1],local=f.starMatrix.map(row=>row[2]);
 const got=S.equatorial(...local,f.starMatrix);assert.ok(got.every((v,i)=>Math.abs(v-eq[i])<1e-10));
 const precessed=S.equatorial(...local,f.starMatrix,0,0,f.jd);assert.ok(Math.abs(Math.hypot(...precessed)-1)<1e-10);assert.ok(Math.abs(precessed[0])>.001);
});
test("linear half float north-up conversion, HDR mip conservation and exposure",()=>{
 assert.equal(S.half(0x3c00),1);assert.equal(S.half(0x4000),2);assert.equal(S.half(1),2**-24);
 const data=new Uint16Array(4*2*4);
 for(let i=0;i<data.length;i+=4){data[i]=data[i+1]=data[i+2]=i<16?0x4000:0x4400;data[i+3]=0x3c00;}
 const map=S.reduce({width:4,height:2,data},4);
 assert.equal(map.data[0],4);assert.equal(map.data[12],2);
 const mip=S.mip(map);assert.ok(mip.data.every(v=>Math.abs(v-3)<1e-6));assert.ok(S.display(2,-3)>S.display(1,-3));assert.ok(S.display(.01,8)>S.display(.01,0));
 assert.equal(S.quality("auto",true),2048);assert.equal(S.quality("auto",false),4096);
});
test("EXR preflight rejects unsupported and truncated input before decoding",()=>{
 const b=new ArrayBuffer(10),v=new DataView(b);v.setUint32(0,20000630,true);v.setUint32(4,2,true);
 assert.throws(()=>S.inspect(b));assert.throws(()=>S.inspect(new ArrayBuffer(8)));
});
test("old star presets remain procedural and HDR is explicit in both rendering paths",()=>{
 const stars=L.createSky("stars");assert.equal(stars.props.starMapMode,"procedural");
 assert.equal(L.createSky("time",{starMapMode:"hdr",starMapQuality:"2k"}).props.starMapExposure,8);
 assert.throws(()=>L.createSky("stars",{starMapQuality:"16k"}));
 const h=fs.readFileSync("index.html","utf8"),r=fs.readFileSync("engine/tokie-light-render.js","utf8");
 for(const marker of ["tokie-starmap.js","starMapMode:cp.starMapMode","skyStarJd:frame.jd","requireHDRStarMap(start,end)","TokieStarMap.load(file,quality())"])assert.ok(h.includes(marker),marker);
 assert.ok(r.includes("TokieStarMap.paint(canvas,ctx,row,rig"));
});

test("HDR download prefers GitHub mirror and preserves the EXR blob",async()=>{
 const urls=[],blob=new Blob(["test"]);
 const result=await S.download("4k",async(url,options)=>{
  urls.push(url);assert.equal(options.mode,"cors");assert.equal(options.credentials,"omit");
  return {ok:true,blob:async()=>blob};
 },async(b,q)=>{assert.equal(b,blob);assert.equal(q,"4k");return {width:4096};});
 assert.deepEqual(urls,[S.MIRROR]);assert.equal(result.width,4096);
});
test("HDR download falls back to NASA after mirror failure",async()=>{
 const urls=[],blob=new Blob(["test"]);
 await S.download("auto",async url=>{
  urls.push(url);if(url===S.MIRROR)return {ok:false,status:404};
  return {ok:true,blob:async()=>blob};
 },async b=>{assert.equal(b,blob);});
 assert.deepEqual(urls,[S.MIRROR,S.NASA]);
});
test("HDR download reports both failures including browser Load failed",async()=>{
 await assert.rejects(S.download("auto",async url=>{
  if(url===S.MIRROR)throw Error("Load failed");
  return {ok:false,status:503};
 },async()=>{assert.fail("must not decode");}),/GitHub: Load failed.*NASA: HTTP 503/);
});
