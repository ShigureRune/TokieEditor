const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs");
const L=require("../engine/tokie-lights.js");
test("location snapshot returns only rounded 5-degree values",()=>{
 for(const [a,b,x,y] of [[35.123,139.876,35,140],[-33.6,-71.2,-35,-70],[2.5,-2.5,5,-5],[89.99,179.99,90,180],[-.1,-.1,0,0]]){
  assert.deepEqual(L.coarseSkyLocation(a,b),{skyLatitude:x,skyLongitude:y});
 }
 assert.throws(()=>L.coarseSkyLocation(91,0));assert.throws(()=>L.coarseSkyLocation(0,181));assert.throws(()=>L.coarseSkyLocation(NaN,0));
});
test("local time snapshot uses civil date, minutes and UTC offset",()=>{
 const d=new Date(2026,11,15,7,28,59),v=L.localSkyTime(d);
 assert.deepEqual(v,{skyDate:"2026-12-15",skyTimeStart:448,skyUtcOffset:-d.getTimezoneOffset()/60});
 assert.throws(()=>L.localSkyTime(new Date(NaN)));
 const p=L.createSky("time",{...v,...L.coarseSkyLocation(35.1,139.9)});
 assert.equal(p.props.skyOrbitMode,"calendar");assert.equal(p.props.skyTimeRate,1);
});
test("snapshot UI requests location only on explicit combined action and never saves stale result",()=>{
 const html=fs.readFileSync("index.html","utf8"),code=html.slice(html.indexOf("function skySnapshot("),html.indexOf("function lightDraft("));
 const clip={light:L.createSky("time",{skyLatitude:10,skyLongitude:20,skyTimeRate:60})};
 let selected=clip,requests=0,commits=0,success,failure;
 const nav={geolocation:{getCurrentPosition(s,f,opts){requests++;success=s;failure=f;assert.equal(opts.enableHighAccuracy,false);}}},status={textContent:""};
 const snapshot=new Function("find","TokieLights","ymDocument","layerClipLocked","groupSelection","nativeBusy","presetBusy","mediaLoading","pauseBusy","dragging","by","commitLight","lightRefresh","navigator", "let lightPreview=null;"+code+";return skySnapshot;")(()=>selected,L,false,()=>false,new Set(),false,false,false,false,false,()=>status,(c,n)=>{commits++;c.light=n},()=>{},nav);
 snapshot(false,{});assert.equal(requests,0);assert.equal(clip.light.props.skyLatitude,10);assert.equal(clip.light.props.skyTimeRate,60);
 snapshot(true,{});assert.equal(requests,1);success({coords:{latitude:35.123,longitude:139.876}});assert.equal(clip.light.props.skyLatitude,35);assert.equal(clip.light.props.skyLongitude,140);
 snapshot(true,{});failure();assert.equal(commits,2);
 snapshot(true,{});selected=null;success({coords:{latitude:42,longitude:22}});assert.equal(commits,2);
});
