const test=require("node:test"),assert=require("node:assert/strict"),C=require("../engine/characters.js");
const id="char-"+"a".repeat(32),p=C.defaults(id);
test("defaults and round trip",()=>{assert.deepEqual(C.decode(C.encode([p])),[p]);assert.equal(C.subtitle(p).strokeWidth,3);assert.equal(C.subtitle(p).color,"#ffffff");});
test("invalid profiles rejected",()=>{for(const bad of [{...p,id:"x"},{...p,volume:101},{...p,caption:"true"},{...p,name:" "},{...p,provider:"yukkuri",voiceId:"3"},{...p,audioLayer:1.5}])assert.throws(()=>C.normalize(bad));assert.throws(()=>C.encode([p,p]));});
test("layers resolve and collision rejected",()=>{assert.deepEqual(C.layers(p,4),{audio:4,caption:5});assert.deepEqual(C.layers({...p,audioLayer:9,captionLayer:2},4),{audio:9,caption:2});assert.throws(()=>C.layers(p,511));assert.throws(()=>C.layers({...p,captionLayer:4},4));});
test("profile styles are copied, not referenced",()=>{const style=C.subtitle(p);style.fontSize=90;assert.equal(p.fontSize,64);assert.equal(C.normalize({...p,provider:"yukkuri",voiceId:"reimu"}).voiceId,"reimu");});
