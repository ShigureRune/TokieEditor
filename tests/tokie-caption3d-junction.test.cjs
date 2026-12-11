const test=require("node:test"),assert=require("node:assert/strict");
const J=require("../engine/tokie-caption3d-junction.js");
test("octagonal prism has eight side faces and two end caps",()=>{
 const a=J.prism("x",-48,48,24,18,.35);
 assert.equal(a.faces.length,10);assert.equal(a.faces.filter(f=>f.ps.length===8).length,2);
 for(const f of a.faces)assert.ok(Math.abs(Math.hypot(...f.n)-1)<1e-9);
});
test("T joint removes overlapping interior, retaining a closed consistently wound mesh",()=>{
 for(const branchDepth of [12,18,24])for(const branchWidth of [12,18,24,30])for(const insertion of [0,3,8]){
  const o={branchDepth,branchWidth,insertion},m=J.build(o),raw=J.build({...o,joined:false});
  assert.ok(m.closed,JSON.stringify({...o,openEdges:m.openEdges}));assert.equal(m.openEdges,0);
  assert.ok(m.volume>0&&m.volume<raw.volume,"subtract intersection volume");
  assert.ok(m.sources.includes(0)&&m.sources.includes(1));
  assert.equal(Math.min(...m.vertices.map(p=>p[0])),-48);
  assert.equal(Math.max(...m.vertices.map(p=>p[0])),48);
  assert.equal(Math.max(...m.vertices.map(p=>p[1])),48);
 }
});
test("different octagon corner cuts also form a closed union",()=>{
 for(const corner of [.15,.35,.7])assert.ok(J.build({corner}).closed);
});
