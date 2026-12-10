const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path");
const html=fs.readFileSync(path.join(__dirname,"../index.html"),"utf8"),css=fs.readFileSync(path.join(__dirname,"../ui/mobile.css"),"utf8");
test("portrait layout keeps shared editing commands and touch controls",()=>{
 assert.ok(html.includes('width=device-width, initial-scale=1, viewport-fit=cover'));
 assert.ok(css.includes("html.wsPortraitRoot"));assert.ok(html.includes("window.aiwPortraitMatches"));
 assert.ok(css.includes("height:100dvh"));assert.ok(css.includes("env(safe-area-inset-bottom)"));
 for(const id of ["mobAdd","mobAssets","mobSettings","mobMulti","mobMove"])assert.ok(html.includes('id="'+id+'"'));
 for(const id of ["tlVideoAdd","tlImageAdd","tlAudioAdd","tlText","tlEffects","tlLayer","presetOpen"])assert.ok(html.includes('["'+id+'",'));
 assert.ok(css.includes(".wsMobileOnly{display:none!important}"));
 assert.ok(css.includes("touch-action:none"));assert.ok(css.includes('data-mobile-mode="edit"'));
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
 assert.ok(css.includes(".wsPortrait #wsMobileBar>[hidden]"));assert.ok(css.includes(".wsPortrait .tlTools .mobQuickRow:not([hidden])"));
});

function gestureHelpers(){
 const start=html.indexOf("function createTimelineTouch("),end=html.indexOf("function setupTimelineTouch(",start);
 return new Function(html.slice(start,end)+";return {createTimelineTouch,mobileDragValues,mobilePinchZoom};")();
}
function gestureHarness(){
 const {createTimelineTouch}=gestureHelpers(),events=[],timers=new Map();let tid=0;
 const callbacks={};for(const name of ["singleStart","tap","doubleTap","pan","scrub","dragStart","dragMove","dragEnd","pinchStart","pinchMove"])callbacks[name]=(...args)=>{events.push([name,...args]);return name==="dragStart";};
 const ctl=createTimelineTouch(callbacks,fn=>{timers.set(++tid,fn);return tid;},id=>timers.delete(id));
 const p=(id,x,y=0,time=0)=>({id,x,y,time}),clip={kind:"clip",id:42,edge:null,direct:false};
 const fire=()=>{for(const [id,fn] of [...timers]){timers.delete(id);fn();}};
 return {ctl,events,p,clip,fire,names:()=>events.map(e=>e[0])};
}
test("touch tap and double tap do not move clips; multi can keep toggling",()=>{
 const {ctl,p,clip,names}=gestureHarness();
 ctl.down(p(1,10),clip,"scroll");ctl.up(p(1,10,0,100));
 ctl.down(p(2,12,0,180),clip,"scroll");ctl.up(p(2,12,0,220));
 assert.deepEqual(names(),["singleStart","tap","singleStart","doubleTap"]);
});
test("one-finger swiping cancels pending long press and pans",()=>{
 const {ctl,p,clip,fire,names}=gestureHarness();
 ctl.down(p(1,10),clip,"scroll");ctl.move(p(1,40));fire();ctl.up(p(1,40));
 assert.deepEqual(names(),["singleStart","pan"]);
});
test("long press drag commits only on release; cancel does not commit",()=>{
 const {ctl,p,clip,fire,events,names}=gestureHarness();
 ctl.down(p(1,10),clip,"scroll");fire();ctl.move(p(1,40));ctl.up(p(1,40));
 assert.deepEqual(names(),["singleStart","dragStart","dragMove","dragEnd"]);assert.equal(events.at(-1)[1],true);
 ctl.down(p(2,10),clip,"scroll");fire();ctl.move(p(2,40));ctl.up(p(2,40),true);
 assert.equal(events.at(-1)[1],false);
});
test("pinch interrupts existing drag and blocks remaining finger from editing",()=>{
 const {ctl,p,clip,fire,events,names}=gestureHarness();
 ctl.down(p(1,10),clip,"scroll");fire();ctl.move(p(1,40));
 ctl.down(p(2,80),clip,"scroll");ctl.move(p(2,120));ctl.up(p(2,120));ctl.move(p(1,60));ctl.up(p(1,60));
 assert.deepEqual(names(),["singleStart","dragStart","dragMove","dragEnd","pinchStart","pinchMove"]);assert.equal(events[3][1],false);
});
test("pinch before long press and third finger never select or move an item",()=>{
 const {ctl,p,clip,fire,names}=gestureHarness();
 ctl.down(p(1,10),clip,"scroll");ctl.down(p(2,80),clip,"scroll");fire();ctl.move(p(2,130));
 ctl.down(p(3,150),clip,"scroll");ctl.up(p(3,150));ctl.up(p(2,130));ctl.move(p(1,40));ctl.up(p(1,40));
 assert.deepEqual(names(),["singleStart","pinchStart","pinchMove"]);
});
test("selected edge drags without long press; multi selection can still pan",()=>{
 const {ctl,p,clip,fire,names}=gestureHarness();
 ctl.down(p(1,10),{...clip,edge:"right"},"scroll");ctl.move(p(1,20));ctl.up(p(1,20));
 ctl.down(p(2,10),clip,"multi");fire();ctl.move(p(2,40));ctl.up(p(2,40));
 assert.deepEqual(names(),["singleStart","dragStart","dragMove","dragEnd","singleStart","pan"]);
});
test("ruler scrubs independently, reset cancels active touch",()=>{
 const {ctl,p,clip,fire,events,names}=gestureHarness();
 ctl.down(p(1,10),{kind:"ruler"},"scroll");ctl.move(p(1,40));ctl.up(p(1,40));
 ctl.down(p(2,10),clip,"scroll");fire();ctl.reset();ctl.up(p(2,40));
 assert.deepEqual(names(),["singleStart","scrub","singleStart","dragStart","dragEnd"]);assert.equal(events.at(-1)[1],false);
});
test("pinch zoom limits and media trim keep source and time bounds",()=>{
 const {mobileDragValues:drag,mobilePinchZoom:zoom}=gestureHelpers();
 assert.equal(zoom(60,100,200),120);assert.equal(zoom(60,100,1),12);assert.equal(zoom(60,100,1000),240);
 const initial={start:10,length:5,offset:2,layer:1},o={px:60,rowH:48,layerCount:12,maxTime:100,fps:60,limit:9,media:true,quant:x=>x};
 assert.deepEqual(drag(initial,"move",120,48,o),{...initial,start:12,layer:2});
 assert.deepEqual(drag(initial,"left",-600,0,o),{start:8,length:7,offset:0,layer:1});
 assert.equal(drag(initial,"right",600,0,o).length,7);
 assert.equal(drag(initial,"move",-6000,-6000,o).start,0);assert.equal(drag(initial,"move",-6000,-6000,o).layer,0);
 assert.ok(drag(initial,"right",-6000,0,o).length>=1/60);
 assert.ok(css.includes(".tlclip.mobileTrim .tlhandle"));assert.ok(html.includes('scroller.setPointerCapture(e.pointerId)'));
});

test("timeline slider zoom anchors the red playhead and recovers offscreen position",()=>{
 const start=html.indexOf("function playheadZoomOffset("),end=html.indexOf('by("tlZoom").oninput',start);
 const zoom=new Function(html.slice(start,end)+";return playheadZoomOffset;")();
 assert.equal(zoom(10,60,120,500,300),1100); // visible X=100 remains X=100
 assert.equal(zoom(10,120,60,1100,300),500);
 assert.equal(zoom(10,60,120,0,300),1050); // playhead offscreen right
 assert.equal(zoom(10,60,120,900,300),1050); // playhead offscreen left
 assert.equal(zoom(0,60,120,0,300),0);
 assert.equal(zoom(1,60,12,0,300),0); // left boundary
 assert.ok(html.includes("playheadZoomOffset(position,px,next,scroller.scrollLeft,scroller.clientWidth-labelW)"));
 assert.ok(html.includes("pinch.time*px-localX(m.x)"));
});

test("square mobile and desktop workspace preserve artwork and slider knobs",()=>{
 const desktop=fs.readFileSync(path.join(__dirname,"../ui/workspace.css"),"utf8");
 for(const [name,sheet] of [["mobile",css],["desktop",desktop]])for(const match of sheet.matchAll(/([^{}]+)\{([^{}]*)\}/g)){
  if(name==="desktop"&&/\.wsLogo\b|slider-thumb|range-thumb/.test(match[1]))continue;
  for(const radius of match[2].matchAll(/border-radius\s*:\s*([^;}]+)/g))assert.match(radius[1].trim(),/^0(?:!important)?$/);
 }
 assert.ok(desktop.includes(".wsClassicTitle img.wsLogo"));assert.ok(desktop.includes("border-radius:50%"));
 assert.ok(html.includes("border-radius:.025em")); // rendered subtitle decoration is not UI
});

test("mobile action row and configurable shortcuts live above the timeline, not at body bottom",()=>{
 assert.ok(html.includes('timelineTools.after(bar)'));
 assert.ok(html.includes('document.querySelector(".tlbar.tlTools").prepend(quick)'));
 assert.ok(!html.includes('document.body.append(bar)'));
 assert.ok(!html.includes('bar.append(quick)'));
 assert.ok(!css.includes("mobHasQuick"));
 assert.ok(css.includes("padding-bottom:env(safe-area-inset-bottom)"));
 assert.ok(css.includes("bottom:env(safe-area-inset-bottom)"));
 assert.ok(css.includes(".wsMobileOnly{display:none!important}"));
 assert.ok(css.includes(".wsPortrait .tlTools .mobQuickRow[hidden]"));
});


test("mobile settings replaces the timeline with the in-flow inspector",()=>{
 assert.ok(html.includes('panel.insertBefore(inspector,timeline)'));
 assert.ok(html.includes('shade.hidden=mobilePanel!=="assets"'));
 assert.ok(html.includes('else editorTop.append(inspector)'));
 assert.ok(css.includes('.wsPortrait[data-mobile-panel="settings"] .timeline{display:none!important}'));
 assert.ok(css.includes('.wsPortrait[data-mobile-panel="settings"] .inspector{display:flex!important}'));
 assert.ok(css.includes('.wsPortrait .inspector{display:none!important;position:relative'));
 assert.ok(html.includes('ui/mobile.css?rev=0.34.8-mobile-inspector'));
});
