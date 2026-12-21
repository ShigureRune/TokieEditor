const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path");
const html=fs.readFileSync(path.join(__dirname,"../index.html"),"utf8");
function section(start,end){const a=html.indexOf(start),b=html.indexOf(end,a);assert.ok(a>=0&&b>a,start);return html.slice(a,b);}
function core(){
 const limits=html.match(/const workspaceLimits=\{[^\n]+\};/)[0];
 return new Function(limits+
 'const validateSpecialAnimationOwner=()=>{};const ymDocument=false,advancedNames=new Set(["segments","formula","repeat","random","wave","velocityBezier"]),effectCopy=x=>JSON.parse(JSON.stringify(x));'+
 'const audioItem=c=>["audio","video"].includes(c?.kind),supportedSpatial=c=>["text","image","video","psd","particle","model"].includes(c?.kind);'+
 'const keyframeEditable=c=>!!c&&!c.locked&&c.length>=2/60&&(audioItem(c)||supportedSpatial(c));'+
 section("function inlineMotionEligible(c,key)","const inlineMotionGrid=")+
 section("function mergeWorkspaceSettings(c,set)","function writeWorkspaceAnimation")+
 'return {inlineMotionEligible,inlineMotionLabel,mergeWorkspaceSettings};')();
}
test("per-property animation controls are inline and use existing direct validated edits",()=>{
 for(const key of ["x","y","z","rotation","rotationX","rotationY","scale","opacity","fontSize","volume","pan"]){
  assert.ok(html.match(new RegExp('<input[^>]+data-prop="'+key+'"[^>]*>')),key);
 }
 for(const marker of ['button.dataset.motionField=key','row.append(button)','row.after(motionGroup)','id="inlineMotionStart"','id="inlineMotionEnd"','by("keyframeField").value=motionField.value','installInlineMotionButtons();refreshInlineMotion(c)'])assert.ok(html.includes(marker),marker);
 assert.ok(!html.includes('["motion",[fadeGroup,motionGroup]]'));
 const apply=section("function motionGenerate(clear=false,bake=false)","by(\"motionBake\").onclick");
 assert.ok(apply.includes("validateWorkspaceAnimation(animation)"));
 assert.ok(apply.includes("set:{animation}}]),false)"));
 assert.ok(!apply.includes('by("codeOpen").click()'));
});
test("property edits preserve other tracks, including advanced modes and targeted removal",()=>{
 const {mergeWorkspaceSettings:merge,inlineMotionLabel:label}=core();
 const c={kind:"image",length:2,workspaceAnimation:{},workspaceEffects:{}};
 merge(c,{animation:{x:{easing:"linear",values:[0,100]}}});
 merge(c,{animation:{y:{easing:"bezier",values:[10,20],control:[.2,0,.8,1]}}});
 merge(c,{animation:{scale:{easing:"segments",start:100,segments:[{end:1,value:125}]}}});
 assert.deepEqual(Object.keys(c.workspaceAnimation),["x","y","scale"]);
 assert.equal(label(c.workspaceAnimation.y),"ベジェ");
 merge(c,{animation:{x:null}});
 assert.deepEqual(Object.keys(c.workspaceAnimation),["y","scale"]);
 assert.equal(c.workspaceAnimation.y.values[1],20);
 assert.equal(c.workspaceAnimation.scale.segments[0].value,125);
 assert.equal(label(c.workspaceAnimation.x),"なし");
});
test("inline property eligibility distinguishes visual, text and audio tracks",()=>{
 const {inlineMotionEligible:eligible}=core();
 const c=kind=>({kind,length:2});
 assert.ok(eligible(c("image"),"x"));
 assert.ok(eligible(c("text"),"fontSize"));
 assert.ok(eligible(c("video"),"volume"));
 assert.ok(eligible(c("audio"),"pan"));
 for(const key of ["x","y","z"])assert.ok(eligible(c("audio"),key));
 for(const [kind,key] of [["image","fontSize"],["image","volume"],["audio","rotation"],["camera","x"],["light","x"],["image","length"]])assert.equal(eligible(c(kind),key),false);
 assert.equal(eligible({kind:"image",length:.001},"x"),false);
 assert.equal(eligible({kind:"image",length:2,locked:true},"x"),false);
});

test("motion buttons have fixed-width tracks after sliders on desktop and mobile",()=>{
 for(const marker of [
 'body .inspector .ipSliderRow.ipMotionRow:not(.ipColorMotionRow){grid-template-columns:minmax(0,1fr) minmax(0,1.2fr) 56px}',
 'body .inspector .ipSliderRow.ipMotionRow:has(>.ipSliderReset:not([hidden])){grid-template-columns:minmax(0,1fr) minmax(0,1.2fr) 23px 56px}',
 'body .inspector .ipSliderRow.ipColorMotionRow.ipMotionRow{grid-template-columns:minmax(0,1fr) 56px}',
 'width:56px;min-width:0;max-width:56px',
 'body.wsPortrait .inspector .ipSliderRow>.ipMotionButton{min-height:44px}',
 'body .inspector .ipField:has(>input[type=checkbox]){grid-column:1/-1;display:grid;'
 ])assert.ok(html.includes(marker),marker);
 const install=section("function installInlineMotionButtons()","function loadColorMotion(");
 assert.ok(install.includes("row.append(button)"));
 assert.ok(!install.includes('input.closest("label").after(button)'));
});
