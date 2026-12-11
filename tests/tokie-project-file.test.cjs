const test=require("node:test"),assert=require("node:assert/strict");
const {create}=require("../engine/tokie-project-file.js");
function fake(name,fail=false){const writes=[];return {name,writes,async createWritable(){let pending;return {async write(x){pending=x;},async close(){if(fail)throw Error("write failed");writes.push(pending);},async abort(){pending=null;}};}};}
test("first save chooses file; subsequent saves overwrite same file; save as changes target",async()=>{
 const a=fake("動画.tkie"),b=fake("別名.tkie");let picks=0;
 const s=create({async showSaveFilePicker(o){assert.ok(o.suggestedName.endsWith(".tkie"));return [a,b][picks++];}});
 const save=(value,as=false)=>s.save({name:"Untitled",as,serialize:name=>({name,value})});
 await save(1);await save(2);assert.equal(picks,1);assert.deepEqual(a.writes,[{name:"動画",value:1},{name:"動画",value:2}]);
 await save(3,true);assert.equal(s.target,b);assert.equal(picks,2);assert.deepEqual(b.writes,[{name:"別名",value:3}]);s.reset();assert.equal(s.target,null);
});
test("cancel and write failure keep prior target; imported JSON never becomes target",async()=>{
 const a=fake("a.tkie"),b=fake("b.tkie",true);let cancel=true;
 const s=create({async showSaveFilePicker(){if(cancel)throw Object.assign(Error("cancel"),{name:"AbortError"});return b;}});
 s.restore(a);const args={name:"a",as:true,serialize:()=>({})};
 await assert.rejects(s.save(args),{name:"AbortError"});assert.equal(s.target,a);
 cancel=false;await assert.rejects(s.save(args),/write failed/);assert.equal(s.target,a);
 s.restore(fake("source.json"));assert.equal(s.target,null);
});
test("detached conversion never replaces active target; unsupported picker returns null",async()=>{
 const a=fake("a.tkie"),b=fake("b.tkie");const s=create({async showSaveFilePicker(){return b;}});s.restore(a);
 await s.save({name:"copy",detached:true,serialize:()=>({})});assert.equal(s.target,a);assert.equal(b.writes.length,1);
 assert.equal(await create({}).save({name:"x",serialize:()=>({})}),null);
});
test("opening a file retains the chosen handle only when caller installs the project",async()=>{
 const a=fake("a.tkie");a.getFile=async()=>({name:a.name});
 const s=create({async showOpenFilePicker(){return [a];}});const result=await s.pickOpen();assert.equal(result.handle,a);assert.equal(s.target,null);s.restore(result.handle);assert.equal(s.target,a);
});
