const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs");
const L=require("../engine/tokie-lights.js"),S=require("../engine/tokie-slider.js");
test("Sky Time is a stateless 24-hour clock with the full initial slider",()=>{
 const p=L.createSky("time").props;
 assert.equal(L.skyType(L.createSky("time")),"time");assert.equal(p.intensity,0);
 assert.equal(L.formatSkyTime(L.skyClock(p,0).seconds),"12:00");
 assert.equal(L.formatSkyTime(L.skyClock({...p,skyTimeStart:1439,skyTimeRate:60},1).seconds),"00:00");
 assert.equal(L.formatSkyTime(L.skyClock({...p,skyTimeRate:0},100000).seconds),"12:00");
 assert.equal(L.skyClock({...p,skyTimeRate:3600},6).seconds,L.skyClock({...p,skyTimeRate:3600},30).seconds);
 assert.equal(L.skyClock({...p,skyTimeRate:3600},30).totalSeconds-L.skyClock({...p,skyTimeRate:3600},6).totalSeconds,86400);
 assert.deepEqual(S.baseRange("skyTimeStart",0,1439),[0,1439]);
 assert.throws(()=>L.createSky("time",{skyTimeStart:1440}));assert.throws(()=>L.createSky("time",{skyTimeRate:-1}));
});
test("clock drives existing celestial rows and never mutates original settings",()=>{
 const p=L.createSky("time").props,rows=["sun","moon","stars","atmosphere"].map(type=>({item:L.createSky(type)}));
 const noon=L.applySkyClock(rows,L.skyClock(p,0)),midnight=L.applySkyClock(rows,L.skyClock({...p,skyTimeStart:0},0));
 assert.equal(noon[0].item.props.rotationX,0);assert.equal(midnight[1].item.props.rotationX,0);
 assert.equal(noon[1].item.props.intensity,0);assert.equal(midnight[0].item.props.intensity,0);
 assert.equal(noon[2].item.props.starOpacity,0);assert.ok(midnight[2].item.props.starOpacity>0);
 assert.equal(midnight[3].item.props.skyZenith,"#050b24");
 assert.equal(rows[3].item.props.skyZenith,"#1766c9");assert.equal(L.applySkyClock(rows,null),rows);
});
test("clock uses shared preview/export sampling, slider and existing speed presets",()=>{
 const h=fs.readFileSync("index.html","utf8");
 for(const marker of ['["時刻制御",["time"]]','TokieLights.skyClock(controller.props','TokieLights.applySkyClock(filtered,clock)','for(const o of by("speed").options)','const lights=sampleLightRows(active)','const lights=sampleLightRows(active),fog='])assert.ok(h.includes(marker),marker);
});
