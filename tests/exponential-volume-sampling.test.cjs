const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path");
const source=fs.readFileSync(path.join(__dirname,"../engine/renderer/lighting.js"),"utf8");
// Extract the shader constant so changes to the production spacing are exercised.
const growth=Number(source.match(/const float growth=([0-9.]+);/)[1]);
function intervals(span,metric=1){
 let travel=0,stepLength=span*(growth-1)/3;
 const out=[];
 for(let i=0;i<24;i++){
  const next=i===23?span:Math.min(span,travel+stepLength);
  out.push({a:travel,b:next,mid:(travel+next)*.5,ds:(next-travel)*metric});
  travel=next;stepLength*=growth;
 }
 return out;
}
test("24 intervals cover the clipped segment and become longer with distance",()=>{
 for(const span of [1e-5,.1,1,10,100]){
  const a=intervals(span,1.7);
  assert.equal(a.length,24);assert.equal(a[0].a,0);assert.equal(a[23].b,span);
  assert.ok(a.every((v,i)=>v.ds>0&&v.mid>v.a&&v.mid<v.b&&(!i||v.a===a[i-1].b&&v.ds>a[i-1].ds)));
  assert.ok(Math.abs(a.reduce((sum,v)=>sum+v.ds,0)-span*1.7)<1e-10*Math.max(1,span));
  for(let i=0;i<24;i++)assert.ok(Math.abs(a[i].b/span-(Math.pow(4,(i+1)/24)-1)/3)<1e-12);
 }
});
test("constant medium retains Beer-Lambert extinction and RGB energy",()=>{
 for(const span of [.001,.2,1,3])for(const density of [0,.2,1]){
  let remaining=1,scatter=[0,0,0];const tint=[1,.25,.5];
  for(const {ds} of intervals(span,1.3)){
   const attenuation=Math.exp(-density*2*ds);
   scatter=scatter.map((v,i)=>v+remaining*(1-attenuation)*tint[i]);remaining*=attenuation;
  }
  const expected=Math.exp(-density*2*span*1.3);
  assert.ok(Math.abs(remaining-expected)<1e-12);
  scatter.forEach((v,i)=>assert.ok(Math.abs(v-(1-expected)*tint[i])<1e-12));
 }
});
test("sampling advances before rejecting empty cells and preserves clipped depth and RGB shadow",()=>{
 const advance=source.indexOf("travel=nextDistance;"),reject=source.indexOf("if(depth<=0.0||depth>=1.0)continue;");
 assert.ok(advance>=0&&reject>advance);
 for(const marker of ["i==23?span","exitOffset+span-mix(travel,nextDistance,jitter)","float ds=(nextDistance-travel)*metricLength","extinction=mediumDensity*2.0*ds","lightFalloff*beamVisibility(q)","remaining*=attenuation","for(int i=0;i<24;i++)"])assert.ok(source.includes(marker),marker);
});
