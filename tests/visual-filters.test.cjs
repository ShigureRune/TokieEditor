const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path");
const api=require("../engine/visual-filters.js");
test("visual filters defaults and validation",()=>{
 for(const key of Object.keys(api.fields)){api.validate(key,api.defaults(key));api.validate(key,null);}
 assert.throws(()=>api.validate("glow",{radius:51,color:"#ffffff"}));
 assert.throws(()=>api.validate("glow",{radius:1,color:"red) blur(50px"}));
 assert.throws(()=>api.validate("color",{...api.defaults("color"),hue:Infinity}));
 assert.throws(()=>api.validate("shadow",{...api.defaults("shadow"),extra:1}));
 assert.throws(()=>api.validate("blur","5"));
});
test("fixed filter order, scaling and reset",()=>{
 assert.equal(api.css({},1920),"none");assert.equal(api.css({blur:0},1920),"none");
 const e={blur:10,color:api.defaults("color"),outline:{width:4,color:"#ffffff"},glow:api.defaults("glow"),shadow:api.defaults("shadow")};
 const css=api.css(e,1000);assert.ok(css.startsWith("blur(1cqw) brightness(100%)"));
 assert.ok(css.indexOf("grayscale")<css.indexOf("drop-shadow"));assert.equal((css.match(/drop-shadow/g)||[]).length,6);
 assert.ok(css.includes("drop-shadow(0px 0px 1.2cqw #a6e9ff)"));
 assert.equal(api.css({blur:10},2000),"blur(0.5cqw)");
});
test("visual filters integrate with saved effects and existing undo",()=>{
 const html=fs.readFileSync(path.join(__dirname,"../index.html"),"utf8");
 assert.ok(html.includes('el.style.filter=TokieVisualFilters.css(c.workspaceEffects,projectWidth)'));
 assert.ok(html.includes('set:{effects:{[key]:v}}'));
 assert.ok(html.includes('TokieVisualFilters.validate(k,v)'));
 assert.ok(html.includes('refreshVisualFilters(c);'));
 assert.ok(html.includes('function visualChainTarget(c){return visualFilterTarget(c)&&!ymDocument;}'));
 assert.ok(html.includes('function visualFilterTarget(c){return !!c&&["image","video","psd","text","model"].includes(c.kind)&&c.ymType!=="VoiceItem";}'));
 assert.ok(html.includes('function chainMeshShatter(c){'));
 assert.ok(html.includes('if(stages.some(stage=>stage.type==="meshShatter"))effects.meshShatter=null;'));
 assert.ok(html.includes('"meshShatter","blink","visualChain"'));
 assert.ok(html.includes('glint:TokieVisualFilters.css(c.workspaceEffects,projectWidth)'));
});

test("ordered stages consume the previous result and allow repeated outlines",()=>{
 const outline={type:"outline",value:{width:4,color:"#ffffff"}};
 const color={type:"color",value:api.defaults("color")};
 const css=api.css({visualChain:[outline,color,outline]},1000);
 const stages=css.split("brightness");
 assert.equal(stages.length,2);
 assert.equal((stages[0].match(/drop-shadow/g)||[]).length,4);
 assert.equal((stages[1].match(/drop-shadow/g)||[]).length,4);
 assert.throws(()=>api.validateChain([{type:"visualChain",value:[]}]));
});

test("3D shatter is a single fixed first stage and downstream filters stay ordered",()=>{
 const stages=[{type:"meshShatter",value:api.defaults("meshShatter")},{type:"glow",value:{radius:8,color:"#ff8800"}},{type:"color",value:{...api.defaults("color"),grayscale:100}}];
 assert.doesNotThrow(()=>api.validateChain(stages));
 assert.equal((api.css({visualChain:stages},1000).match(/drop-shadow/g)||[]).length,1);
 assert.throws(()=>api.validateChain([stages[1],stages[0]]),/先頭/);
 assert.throws(()=>api.validateChain([stages[0],stages[0]]),/先頭/);
 assert.throws(()=>api.validateChain([{type:"meshShatter",value:{...api.defaults("meshShatter"),count:126}}]));
});

test("chroma alpha handles arbitrary colors, soft boundaries and hard cuts",()=>{
 const v=api.defaults("chroma");
 assert.equal(api.chromaAlpha(0,255,0,v),0);
 assert.equal(api.chromaAlpha(255,0,0,v),1);
 const soft=api.chromaAlpha(0,170,0,v);
 assert.ok(soft>0&&soft<1);
 assert.equal(api.chromaAlpha(0,0,255,{...v,color:"#0000ff"}),0);
 assert.equal(api.chromaAlpha(0,255,0,{...v,tolerance:0,softness:0}),0);
 assert.equal(api.chromaAlpha(0,254,0,{...v,tolerance:0,softness:0}),1);
 assert.throws(()=>api.validate("chroma",{...v,tolerance:101}));
 assert.doesNotThrow(()=>api.validateChain([{type:"chroma",value:v},{type:"chroma",value:{...v,color:"#0000ff"}}]));
});
