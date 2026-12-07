const test=require("node:test"),assert=require("node:assert/strict"),pc=require("../engine/preset-core.js");
const item={id:2,asset:1,start:0,length:20,layer:1,fadeIn:0,fadeOut:0},state={assets:[{id:1,kind:"audio"}],items:[item],layerCount:3};
test("append prepend cursor preserve source and remap assets",()=>{
 const existing=[{id:1,start:0,length:100,layer:2}];
 for(const mode of ["start","end","cursor"]){
  const p=pc.insertPlan(state,existing,{mode,position:10,layerCount:12,nextId:2,fps:60,maxTime:14400});
  assert.equal(p.at,mode==="end"?100:mode==="start"?0:10);assert.equal(p.shift,mode==="start"?20:0);
  assert.equal(p.items[0].asset,p.assets[0].id);assert.equal(p.items[0].layer,mode==="cursor"?4:1);assert.equal(item.start,0);
 }
});
test("reject overflow and invalid relative paths",()=>{
 assert.throws(()=>pc.insertPlan(state,[],{mode:"cursor",position:14399,layerCount:12,nextId:2,fps:60,maxTime:14400}));
 const m=pc.manifest("x","test","test",{assets:[{id:1,name:"bgm.wav"}],items:[item]});assert.equal(m.files["1"],"assets/1_bgm.wav");pc.validate(m,()=>state);m.files["1"]="../bad";assert.throws(()=>pc.validate(m,()=>state));
});
test("legacy nested project in a preset migrates without mutating stored data",()=>{
 const project={schema:"ai-workspace-project/1",assets:[],items:[]},m=pc.manifest("x","test","test",project);
 pc.validate(m,p=>{assert.equal(p.schema,"tokie-project/1");return {assets:[],items:[]};});assert.equal(m.project.schema,"ai-workspace-project/1");
});
