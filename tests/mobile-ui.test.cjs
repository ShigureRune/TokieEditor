const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path");
const html=fs.readFileSync(path.join(__dirname,"../index.html"),"utf8"),css=fs.readFileSync(path.join(__dirname,"../ui/mobile.css"),"utf8");
test("portrait layout keeps shared editing commands and touch controls",()=>{
 assert.ok(html.includes('width=device-width, initial-scale=1, viewport-fit=cover'));
 assert.ok(css.includes("html.wsPortraitRoot"));assert.ok(html.includes("window.aiwPortraitMatches"));
 assert.ok(css.includes("height:100dvh"));assert.ok(css.includes("env(safe-area-inset-bottom)"));
 for(const id of ["mobAdd","mobAssets","mobSettings","mobMulti","mobMove"])assert.ok(html.includes('id="'+id+'"'));
 for(const id of ["tlVideoAdd","tlImageAdd","tlAudioAdd","tlText","tlEffects","tlLayer","presetOpen"])assert.ok(html.includes('["'+id+'",'));
 assert.ok(css.includes(".wsMobileOnly{display:none!important}"));
 assert.ok(css.includes("touch-action:pan-x pan-y"));assert.ok(css.includes('data-mobile-mode="edit"'));
});
test("tap recognizer ignores drag, cancel and non-primary pointers",()=>{
 const source=html.slice(html.indexOf("function bindMobileTap("),html.indexOf("function mobileSelectClip("));
 const mobileQuery={matches:true};const bind=new Function("mobileQuery",source+";return bindMobileTap;")(mobileQuery);
 const handlers={},el={addEventListener:(k,fn)=>handlers[k]=fn};let hits=0;bind(el,()=>hits++);
 const e=(x=0,y=0,id=1,isPrimary=true)=>({pointerId:id,clientX:x,clientY:y,button:0,isPrimary});
 handlers.pointerdown(e());handlers.pointerup(e(3,4));assert.equal(hits,1);
 handlers.pointerdown(e());handlers.pointermove(e(30,0));handlers.pointerup(e());assert.equal(hits,1);
 handlers.pointerdown(e());handlers.pointercancel(e());handlers.pointerup(e());assert.equal(hits,1);
 handlers.pointerdown(e(0,0,1,false));handlers.pointerup(e());assert.equal(hits,1);
 mobileQuery.matches=false;handlers.pointerdown(e());handlers.pointerup(e());assert.equal(hits,1);
});

test("phone with wide desktop viewport still selects portrait layout, manual choice wins",()=>{
 const src=html.slice(html.indexOf("function portraitLayout("),html.indexOf("\n(function(){",html.indexOf("function portraitLayout(")));
 const match=new Function(src+";return portraitLayout;")();
 assert.equal(match(390,844,390,844,true,"auto"),true);
 assert.equal(match(1280,2770,390,844,true,"auto"),true);
 assert.equal(match(1280,800,1440,900,false,"auto"),false);
 assert.equal(match(844,390,844,390,true,"auto"),false);
 assert.equal(match(1280,800,1440,900,false,"mobile"),true);
 assert.equal(match(390,844,390,844,true,"desktop"),false);
});

test("standalone phone detection with wide viewport and independent layout preferences",()=>{
 const start=html.indexOf("function portraitLayout("),src=html.slice(start,html.indexOf("\n(function(){",start));
 const {portraitLayout:match,portraitDevice:device,portraitPreferenceKey:key}=new Function(src+";return {portraitLayout,portraitDevice,portraitPreferenceKey};")();
 const make=(nav,screen,mode,width,height)=>({navigator:nav,screen,innerWidth:width,innerHeight:height,matchMedia:q=>({matches:q===mode})});
 const evalWin=(win,override="auto")=>{const d=device(win);return match(d.width,d.height,d.screenWidth,d.screenHeight,d.touch,override,d.phone,d.standalone,d.portrait);};
 const iphone=make({userAgent:"iPhone",standalone:true,maxTouchPoints:0},{width:844,height:390},"",1280,800);
 assert.equal(evalWin(iphone),true);
 const spoof=make({userAgent:"Macintosh",platform:"iPhone",standalone:true},{width:1280,height:800},"",1280,800);
 assert.equal(evalWin(spoof),true);
 const android=make({userAgent:"Android 15 Mobile",maxTouchPoints:5},{width:844,height:390},"(display-mode: standalone)",980,480);
 assert.equal(evalWin(android),true);
 const generic=make({userAgent:"Macintosh",maxTouchPoints:5},{width:390,height:844},"(display-mode: standalone)",1280,800);
 assert.equal(evalWin(generic),true);
 const pc=make({userAgent:"Windows",maxTouchPoints:0},{width:1920,height:1080},"(display-mode: standalone)",1280,800);
 assert.equal(evalWin(pc),false);
 const laptop=make({userAgent:"Windows",maxTouchPoints:5},{width:1920,height:1080},"(display-mode: standalone)",1280,800);
 assert.equal(evalWin(laptop),false);
 assert.equal(evalWin(iphone,"desktop"),false);assert.equal(evalWin(pc,"mobile"),true);
 assert.notEqual(key(true),key(false));
 assert.ok(!html.includes('localStorage.getItem("aiw.layout")'));
 assert.ok(html.includes('screen=win.screen'));
 assert.ok(html.includes('window.addEventListener("pageshow",layout)'));
});

test("mobile status bar uses opaque fixed header with consistent safe-area reservation",()=>{
 assert.ok(html.includes('<meta name="apple-mobile-web-app-capable" content="yes">'));
 assert.ok(html.includes('<meta name="apple-mobile-web-app-status-bar-style" content="default">'));
 assert.ok(!html.includes('content="black-translucent"'));
 const rule=selector=>css.slice(css.indexOf(selector+"{")+selector.length+1,css.indexOf("}",css.indexOf(selector+"{")));
 const root=rule("html.wsPortraitRoot"),body=rule("body.wsPortrait"),header=rule(".wsPortrait .titlebar.wsClassicTitle"),menu=rule(".wsPortrait .wsClassicMenu .wsMenuItems");
 assert.ok(root.includes("--ws-mobile-title-height:calc(42px + env(safe-area-inset-top, 0px))"));
 assert.ok(body.includes("padding-top:var(--ws-mobile-title-height)"));
 for(const part of ["position:fixed","top:0","left:0","right:0","height:var(--ws-mobile-title-height)","padding:env(safe-area-inset-top, 0px)","background:#1b1d21","opacity:1","backdrop-filter:none"])assert.ok(header.includes(part));
 assert.ok(menu.includes("top:calc(var(--ws-mobile-title-height) + 40px)"));
 assert.ok(css.includes("env(safe-area-inset-bottom)"));
});

test("mobile quick actions preserve valid ordered shortcuts, max five and empty preference",()=>{
 const start=html.indexOf("function mobileShortcutSelection("),end=html.indexOf("function setupMobileQuickAccess(",start);
 const normalize=new Function(html.slice(start,end)+";return mobileShortcutSelection;")();
 const allowed=["save","text","preset","analysis","undo","redo"],defaults=["save","preset"];
 assert.deepEqual(normalize(null,allowed,defaults),defaults);
 assert.deepEqual(normalize([],allowed,defaults),[]);
 assert.deepEqual(normalize(["text","text","unknown","save","redo","undo","analysis","preset"],allowed,defaults),["text","save","redo","undo","analysis"]);
});
test("mobile context actions retain shared handlers and all editing modes",()=>{
 for(const id of ["mobText","mobAnalysis","mobSplit","mobDuplicate","mobDelete","mobMore","mobShortcutDialog"])assert.ok(html.includes('"'+id+'"'));
 assert.ok(html.includes('mobileQuickRefresh();'));assert.ok(html.includes('localStorage.setItem(storageKey,JSON.stringify(saved))'));
 assert.ok(html.includes('for(const b of [settings,splitButton,duplicateButton,deleteButton])b.hidden=!on'));
 assert.ok(html.includes('["mobMulti","複数選択"]'));assert.ok(html.includes('["mobMove","移動・伸縮"]'));
 assert.ok(css.includes(".wsPortrait #wsMobileBar>[hidden]"));assert.ok(css.includes(".wsPortrait.mobHasQuick .inspector"));
});
