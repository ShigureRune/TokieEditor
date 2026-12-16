const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path");
const L=require("../engine/tokie-lights.js"),R=require("../engine/tokie-light-render.js"),C=require("../engine/tokie-camera.js");
const item=props=>L.create("ambient",props),row=props=>({item:item(props),id:1,layer:2,time:0});
test("ambient stars are opt-in, validated and independent of direct illumination",()=>{
 const old=row({color:"#9db8ff",intensity:18}),stars=row({color:"#9db8ff",intensity:18,ambientMode:"stars"});
 assert.equal(old.item.props.ambientMode,"normal");assert.equal(R.hasSkyVisual(old),false);assert.equal(R.hasSkyVisual(stars),true);
 assert.deepEqual(R.atPoint(old,{x:0,y:0,z:0}),R.atPoint(stars,{x:100,y:50,z:20}));
 for(const props of [{starDensity:601},{starSize:0},{starTwinkle:101},{starColorMode:"invalid"},{horizonFade:-1}])assert.throws(()=>item(props));
 assert.equal(R.hasSkyVisual(row({ambientMode:"stars",starVisible:false})),false);
 assert.equal(R.hasSkyVisual(row({ambientMode:"stars",starOpacity:0})),false);
 const a=L.create("ambient",{ambientMode:"stars",starRotation:0},[{time:2,field:"starRotation",value:90,ease:"linear"}]);
 assert.equal(L.sample(a,1).props.starRotation,45);
});
test("deterministic full sphere, bounded catalog and density prefixes",()=>{
 const a=R.skyStars(180),b=R.skyStars(600);
 assert.equal(a.length,2880);assert.equal(b.length,9600);assert.deepEqual(b.slice(0,a.length),a);assert.deepEqual(R.skyStars(180),a);
 assert.equal(R.skyStars(0).length,0);
 assert.ok(a.every(s=>Math.abs(Math.hypot(s.x,s.y,s.z)-1)<1e-10));
 assert.ok(a.some(s=>s.y>0)&&a.some(s=>s.y<0)&&a.some(s=>s.z>0)&&a.some(s=>s.z<0));
});
test("sky projection ignores translation and responds to camera and sky rotation",()=>{
 const rig=C.defaultItem(),basis=R.skyBasis(rig,C.itemViewPoint),s={x:0,y:0,z:-1};
 const project=(basis,rot)=>R.starProjection(s,basis,rot,200,320,180);
 assert.deepEqual(project(basis,0),{x:160,y:90});
 assert.deepEqual(project(R.skyBasis({...rig,x:100,y:500,z:10000},C.itemViewPoint),0),{x:160,y:90});
 assert.equal(R.starProjection({x:0,y:0,z:1},basis,0,200,320,180),null);
 assert.ok(project(basis,.2).x<160);
 assert.notDeepEqual(project(R.skyBasis({...rig,rotationY:10},C.itemViewPoint),0),project(basis,0));
});
test("twinkle is deterministic in timeline time, optional and horizon weighted",()=>{
 const s=R.skyStars(1)[0],p=item({ambientMode:"stars"}).props;
 assert.equal(R.starAlpha(s,p,2),R.starAlpha(s,p,2));
 assert.notEqual(R.starAlpha(s,p,0),R.starAlpha(s,p,1));
 assert.equal(R.starAlpha(s,{...p,starTwinkle:0},0),R.starAlpha(s,{...p,starTwinkle:0},1));
 assert.equal(R.starAlpha({...s,y:0},{...p,horizonFade:100},0),0);
 assert.equal(R.starAlpha(s,{...p,starOpacity:0},0),0);
 const h=fs.readFileSync(path.join(__dirname,"../index.html"),"utf8");
 assert.ok(h.includes("rows.some(TokieLightRender.hasSkyVisual)"));
 assert.ok(h.includes("paintCelestials(celestialCanvas,rows,fogCamera"));
 assert.ok(h.includes("paintCelestials(celestialExportCanvas,objectLightRows,fogCamera"));
 assert.ok(h.includes("rows.unshift({surface:celestialExportCanvas"));
 assert.ok(h.includes('["directional","ambient"].includes(c.light?.lightType)'));
});
