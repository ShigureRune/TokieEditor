const test=require("node:test"),assert=require("node:assert/strict"),m=require("../engine/tokie-mobile-export.js");
test("mobile export capability does not require screen capture",()=>{assert.equal(m.supported({HTMLCanvasElement:{prototype:{captureStream(){}}},MediaRecorder:{isTypeSupported(){}}}),true);assert.equal(m.supported({}),false);});
test("mobile output keeps aspect and bounded even resolution",()=>{assert.deepEqual(m.size(1920,1080),[1280,720]);assert.deepEqual(m.size(1080,1920),[720,1280]);assert.deepEqual(m.size(640,360),[640,360]);assert.throws(()=>m.size(0,100));});
