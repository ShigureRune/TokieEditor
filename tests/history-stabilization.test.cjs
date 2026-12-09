const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path");
const html=fs.readFileSync(path.join(__dirname,"../index.html"),"utf8");
const a=html.indexOf("let recoveryKey="),b=html.indexOf("function recoveryAllowed(",a);
const session=new Function(html.slice(a,b)+"return {get:recoverySession,restore:restoreRecoverySession,reset:resetRecoverySession};")();
const c=html.indexOf("function recoverySameRecord("),d=html.indexOf("function recoveryReadCurrent(",c);
const same=new Function(html.slice(c,d)+"return recoverySameRecord;")();
test("preset round-trip preserves recovery session",()=>{session.restore({key:"main",last:"snapshot"});const before=session.get();session.reset();assert.equal(session.get().key,null);session.restore(before);assert.deepEqual(session.get(),{key:"main",last:"snapshot"});});
test("stale recovery candidate never matches updated or missing data",()=>{const r={key:"a",at:1,json:"{}"};assert.equal(same(r,{...r}),true);for(const x of [null,{...r,at:2},{...r,json:"[]"}])assert.equal(same(r,x),false);});
test("integrated safeguards and additional edit records exist",()=>{assert.match(html,/nativeInstall\(main\);restoreRecoverySession\(main.recoverySession\)/);assert.match(html,/store.getAllKeys\(\)/);assert.match(html,/generation!==recoveryListGeneration/);assert.match(html,/for\(const item of entry.added\)restoreCodeClip\(item.clip,item.state\)/);for(const label of ["PSD素材追加","素材追加","アイテム設定初期化"])assert.ok(html.includes('finishNormalHistory(before,"'+label+'")'));});
