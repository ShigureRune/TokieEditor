const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs");
const S=require("../engine/tokie-starmap.js"),L=require("../engine/tokie-lights.js"),A=require("../engine/tokie-celestial3d.js");
function bin(rows){const b=new ArrayBuffer(8+16*rows.length),d=new DataView(b);d.setUint32(0,0x54534331);d.setUint32(4,rows.length,true);rows.forEach((r,i)=>r.forEach((v,j)=>d.setFloat32(8+i*16+j*4,v,true)));return b;}
test("catalogue validates and converts J2000 positions",()=>{
 const c=S.parse(bin([[0,0,-1,0],[Math.PI/2,0,5,1]]));assert.equal(c.count,2);assert.ok(Math.abs(c.data[0]-1)<1e-6);assert.ok(Math.abs(c.data[6]-1)<1e-6);
 assert.throws(()=>S.parse(bin([[0,0,5,0],[0,0,1,0]])));assert.throws(()=>S.parse(new ArrayBuffer(8)));
});
test("calendar inverse follows observed sky and precession",()=>{
 const f=A.calendarFrame(43200,L.createSky("time",{skyDate:"2026-12-15",skyLatitude:35,skyLongitude:140,skyUtcOffset:9}).props);
 const local=f.starMatrix.map(row=>row[2]);const got=S.equatorial(...local,f.starMatrix);assert.ok(got.every((v,i)=>Math.abs(v-[0,0,1][i])<1e-10));
 assert.ok(Math.abs(Math.hypot(...S.equatorial(...local,f.starMatrix,0,0,f.jd))-1)<1e-10);
});
test("viewport culls off-screen and below-horizon stars",()=>{
 const row={item:L.createSky("stars"),skyStarMatrix:[[1,0,0],[0,1,0],[0,0,1]]},basis=[{x:1,y:0,distance:0},{x:0,y:1,distance:0},{x:0,y:0,distance:-1}];
 const c=S.parse(bin([[0,-Math.PI/2,1,0],[0,Math.PI/2,2,0],[0,0,3,0]]));const out=[];S.visibleStars(c.data,row,{fov:45,zoom:100},basis,1920,1080,(...p)=>out.push(p));assert.equal(out.length,1);assert.ok(Math.abs(out[0][0]-960)<.001);
});
test("catalogue replaces HDR and preserves explicit procedural mode",()=>{
 assert.equal(L.createSky("stars").props.starMapMode,"catalog");assert.equal(L.createSky("time",{starMapMode:"hdr",starMapExposure:8}).props.starMapMode,"catalog");assert.equal(L.createSky("stars",{starMapMode:"procedural"}).props.starMapMode,"procedural");
 const h=fs.readFileSync("index.html","utf8"),r=fs.readFileSync("engine/tokie-light-render.js","utf8");
 for(const marker of ["requireStarCatalog(objectLightRows)","TokieStarMap.load(file)","skyStarJd:frame.jd"])assert.ok(h.includes(marker));
 assert.ok(!h.includes("NASA公式4K EXR"));assert.ok(r.includes("TokieStarMap.paint(canvas,ctx,row,rig"));
});
test("catalogue fetch and status",async()=>{
 S.clear();await S.download(async(url)=>{assert.equal(url,S.URL);return {ok:true,blob:async()=>new Blob([bin([[0,0,1,0]])])};});assert.equal(S.status().info.count,1);S.clear();assert.equal(S.status().ready,false);
 await assert.rejects(S.download(async()=>({ok:false,status:404})),/404/);assert.equal(S.status().loading,false);
});

test("perceptual brightness improves faint stars at default EV and keeps magnitude ordering",()=>{
 const a=m=>S.starAppearance(m,0,.8,1,1.4,720);
 assert.ok(a(6).alpha>.25);assert.ok(a(10).alpha>.05);
 assert.ok(a(0).alpha>a(3).alpha&&a(3).alpha>a(6).alpha&&a(6).alpha>a(10).alpha);
 assert.ok(a(10).r>.85&&a(0).r>a(10).r);
 assert.ok(S.starAppearance(6,4,.8,1,1.4,720).alpha>a(6).alpha);
 assert.equal(S.starAppearance(6,0,0,1,1.4,720).alpha,0);
 assert.equal(S.starAppearance(6,0,.8,0,1.4,720).alpha,0);
 assert.ok(S.starAppearance(6,0,.8,1,2.8,720).r>a(6).r);
 assert.ok(S.starAppearance(6,0,.8,1,1.4,360).r===a(6).r);
 for(const m of [-5,0,6,30])for(const e of [-12,0,20]){const p=S.starAppearance(m,e,1,1,8,1080);assert.ok(p.alpha>=0&&p.alpha<=1&&Number.isFinite(p.r));}
});
test("time mode forwards existing star appearance controls",()=>{
 const h=fs.readFileSync("index.html","utf8");
 assert.ok(h.includes('["恒星カタログ",["starMapMode","starMapExposure","starSize","starOpacity"]]'));
 assert.ok(h.includes('starSize:cp.starSize??1.4,starOpacity:cp.starOpacity??80'));
});
