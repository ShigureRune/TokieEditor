const test=require("node:test"),assert=require("node:assert/strict");
const S=require("../engine/tokie-slider.js");
const range=(v,p,edge)=>S.displayRange(0,1000,[0,100],v,p,edge);
test("expand on outward endpoint; shrink at the previous threshold",()=>{
 let r=range(80);assert.equal(r.max,100);
 r=range(100,r);assert.equal(r.max,200);
 r=range(100,r);assert.equal(r.max,200);
 r=range(200,r);assert.equal(r.max,400);
 r=range(199,r);assert.equal(r.max,200);
 r=range(100,r);assert.equal(r.max,100);
 r=range(100,r);assert.equal(r.max,100);
 assert.equal(range(100,r,1).max,200);
});
test("direct input, signed ranges, nonzero minima and hard limits",()=>{
 assert.equal(range(801).max,1000);
 let r=S.displayRange(-4000,1000,[-500,500],-499);
 r=S.displayRange(-4000,1000,[-500,500],-500,r);
 assert.deepEqual([r.min,r.max],[-1000,1000]);
 r=S.displayRange(-4000,1000,[-500,500],-500,{...r,value:-600});
 assert.deepEqual([r.min,r.max],[-500,500]);
 assert.deepEqual(S.baseRange("opacity",0,100),[0,100]);
 assert.deepEqual(S.baseRange("scale",1,1000),[1,200]);
 assert.deepEqual(S.baseRange("fadeIn",0,2),[0,2]);
 assert.equal(range(1000).max,1000);
});
test("track clicks change by one and clamp at real bounds",()=>{
 assert.equal(S.trackStep(2.5,1,0,100),3.5);
 assert.equal(S.trackStep(2.5,-1,0,100),1.5);
 assert.equal(S.trackStep(99.5,1,0,100),100);
 assert.equal(S.trackStep(0,-1,0,100),0);
 assert.deepEqual(S.geometry(10,110,10,0,100,50),{start:15,travel:100,center:65,half:5});
});
test("inspector freezes range during pointer movement and commits on release",()=>{
 const html=require("node:fs").readFileSync(require("node:path").join(__dirname,"../index.html"),"utf8");
 assert.match(html,/if\(!valid\|\|item\.drag\)return;/);
 assert.match(html,/range\.addEventListener\("pointerup",/);
 assert.match(html,/TokieSlider\.trackStep/);
 assert.match(html,/range\.addEventListener\("lostpointercapture",/);
 assert.match(html,/range\.addEventListener\("change",commitValue\)/);
});

test("inspector cancels native touch defaults without disabling keyboard range events",()=>{
 const html=require("node:fs").readFileSync(require("node:path").join(__dirname,"../index.html"),"utf8");
 const start=html.indexOf("   const suppressNativeTouch=event=>"),end=html.indexOf('   range.addEventListener("input"',start);
 assert.ok(start>=0&&end>start);
 const handlers=new Map(),range={addEventListener:(type,fn,opts)=>handlers.set(type,{fn,opts})};
 new Function("range",html.slice(start,end))(range);
 assert.deepEqual([...handlers.keys()],["touchstart","touchmove","touchend"]);
 for(const {fn,opts} of handlers.values()){
  assert.equal(opts.passive,false);
  let n=0;fn({cancelable:true,preventDefault:()=>n++});assert.equal(n,1);
  fn({cancelable:false,preventDefault:()=>n++});assert.equal(n,1);
 }
 assert.match(html,/range\.addEventListener\("input",\(\)=>\{if\(!item\.drag\)previewValue\(range\.valueAsNumber\);\}\);/);
});
