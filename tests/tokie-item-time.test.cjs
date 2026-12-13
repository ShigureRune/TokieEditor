const test=require("node:test"),assert=require("node:assert/strict"),clock=require("../engine/tokie-item-time.js");
test("retiming preserves source duration and scales fades",()=>{
 const c={start:3,length:8,offset:2,fadeIn:2,fadeOut:4};
 const fast={...c,...clock.retime(c,200,60,100,10)};
 assert.equal(fast.length,4);assert.equal(fast.fadeIn,1);assert.equal(fast.fadeOut,2);
 assert.equal(clock.local(fast,5),4);assert.equal(clock.source(fast,5),6);
 assert.deepEqual(clock.retime(fast,100,60,100,10),{playbackRate:100,length:8,fadeIn:2,fadeOut:4});
});
test("default speed stays compatible; reject invalid and too short rates",()=>{
 assert.equal(clock.rate({}),1);assert.throws(()=>clock.retime({start:0,length:1},0,60,100));
 assert.throws(()=>clock.retime({start:0,length:1/60},400,60,100));
});
