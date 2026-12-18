const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path");
const html=fs.readFileSync(path.join(__dirname,"../index.html"),"utf8");
test("canvas dimensions validate the existing native format bounds",()=>{
 const start=html.indexOf("function projectSizeValues("),end=html.indexOf("function setupProjectSize(",start);
 const {projectSizeValues,projectSizePresets}=new Function(html.slice(start,end)+";return {projectSizeValues,projectSizePresets};")();
 assert.deepEqual(projectSizeValues("1080","1920"),{width:1080,height:1920});
 assert.deepEqual(projectSizeValues(16384,1),{width:16384,height:1});
 for(const x of ["",0,-1,1.5,16385,"NaN",Infinity])assert.throws(()=>projectSizeValues(x,1080));
 assert.ok(projectSizePresets.some(p=>p[1]===1920&&p[2]===1080));
 assert.ok(projectSizePresets.some(p=>p[1]===1080&&p[2]===1920));
 assert.ok(projectSizePresets.some(p=>p[1]===1080&&p[2]===1080));
});
test("canvas size settings support creation and in-place resize without replacing media",()=>{
 for(const id of ["projectSizeOpen","wsProjectSize","projectSizeWidth","projectSizeHeight","projectSizeSwap","projectSizeApply"])assert.ok(html.includes('id="'+id+'"'));
 assert.ok(html.includes('by("nativeNew").onclick=()=>open(true)'));
 assert.ok(html.includes('fps:60,...size,layerCount:TokieTimelineWorlds.defaultLayout().layerCount,timelineWorldStarts:TokieTimelineWorlds.defaultLayout().starts'));
 assert.deepEqual(require('../engine/tokie-timeline-worlds.js').defaultLayout(),{starts:[0,7,14,21],layerCount:28});
 assert.ok(html.includes('projectWidth=size.width;projectHeight=size.height;pauseResult=null;pauseManual=[];d.close();enter();show();reportYm()'));
 assert.ok(html.includes('width:projectWidth,height:projectHeight'));
 assert.ok(html.includes('projectWidth=state.width;projectHeight=state.height'));
 assert.ok(html.includes('screen.dataset.projectWidth=projectWidth;screen.dataset.projectHeight=projectHeight'));
 assert.ok(html.includes('if(!isNew&&ymDocument)'));
});
