const test=require("node:test"),assert=require("node:assert/strict"),C=require("../engine/characters.js");
const id="char-"+"a".repeat(32);
test("old profiles migrate without enabling new styles",()=>{const p=C.normalize({id,name:"old"});assert.equal(C.decoration(p),null);assert.equal(p.lineHeight,100);assert.deepEqual(C.decode(C.encode([p])),[p]);});
test("caption style schema and bounds",()=>{assert.equal(C.captionStyle({outerWidth:4}).outerWidth,4);for(const x of [{outerWidth:101},{gradient:"true"},{backgroundColor:"red"},{unknown:1},{paddingX:NaN}])assert.throws(()=>C.captionStyle(x));});
test("presets and independent copies",()=>{const a=C.presetStyle("gold"),b=C.presetStyle("gold");assert.equal(a.gradient,true);a.outerWidth=20;assert.equal(b.outerWidth,3);assert.throws(()=>C.presetStyle("constructor"));const p=C.normalize({id,...b});assert.deepEqual(C.decoration(p),b);});
test("font fit keeps size, shrinks, and respects minimum",()=>{assert.equal(C.fitSize(64,700,n=>n*10),64);assert.ok(Math.abs(C.fitSize(64,300,n=>n*10)-30)<.01);assert.equal(C.fitSize(64,10,n=>n*10),8);});
