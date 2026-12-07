"use strict";
const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");

function run(html, assert) {
 const get=(start,end)=>{const a=html.indexOf(start),b=html.indexOf(end,a+start.length);if(a<0||b<0)throw Error("Missing source: "+start);return html.slice(a,b);};
 const single=name=>{const line=html.split("\n").find(line=>line.startsWith("function "+name+"("));if(!line)throw Error("Missing "+name);return line;};
 const code=[
  get("function clampClipFades(","function changeProp("),
  get("function startDrag(","function add(kind"),
  single("pasteClip"),single("splitClip")
 ].join("\n");
 return Function("assert",code+"\n"+String.raw`
 const bounded=(n,a,b)=>Math.max(a,Math.min(b,n));
 const number=(v,f)=>typeof v==="number"&&Number.isFinite(v)?v:f;
 const fps=60,maxTime=14400,px=60,rowH=24,layerCount=12,layer=0;
 let id=1,position=5,selected,dragging=false,clipClipboard=null,clips=[];
 const assets=new Map([[1,{duration:100}]]);
 const find=()=>clips[0],by=()=>({disabled:false}),stopClock=()=>{},frame=x=>Math.round(x*fps)/fps,quant=frame;
 const cloneItem=c=>({...c}),render=()=>{},show=()=>{},enter=()=>{},select=()=>{},updateHead=()=>{},note=()=>{};
 const make=(kind="video",fadeIn=8,fadeOut=7)=>({id:1,kind,start:0,length:10,offset:2,layer:0,asset:kind==="video"?1:null,fadeIn,fadeOut});
 const valid=c=>{for(const k of ["fadeIn","fadeOut"])assert.ok(Number.isFinite(c[k])&&c[k]>=0&&c[k]<=c.length,k+" exceeds length");};
 let passed=0;
 for(const kind of ["video","text","image","psd","particle"]){
   clips=[make(kind)];position=5;id=1;splitClip();
   assert.equal(clips.length,2);assert.deepEqual(clips.map(c=>[c.start,c.length,c.fadeIn,c.fadeOut]),[[0,5,5,5],[5,5,5,5]]);
   assert.equal(clips[1].offset,kind==="video"||kind==="particle"?7:2);
   clips.forEach(valid);passed++;
 }
 clips=[make("video",1,2)];position=5;splitClip();assert.deepEqual(clips.map(c=>[c.fadeIn,c.fadeOut]),[[1,2],[1,2]]);passed++;
 clips=[];clipClipboard=make();position=maxTime-2;pasteClip();
 assert.equal(clips[0].length,2);assert.equal(clips[0].fadeIn,2);assert.equal(clips[0].fadeOut,2);assert.equal(clipClipboard.fadeIn,8);valid(clips[0]);passed++;
 function drag(c,edge,delta,cancel=false){
   const listeners=new Map(),el={style:{},classList:{add(){}},setPointerCapture(){},addEventListener:(name,fn)=>listeners.set(name,fn),removeEventListener:name=>listeners.delete(name)};
   startDrag({button:0,preventDefault(){},stopPropagation(){},clientX:0,clientY:0,pointerId:1,target:{classList:{contains:name=>name===edge}}},c,el);
   listeners.get("pointermove")({clientX:delta*px,clientY:0});
   const type=cancel?"pointercancel":"pointerup";listeners.get(type)({type});
 }
 for(const [edge,delta,start,offset] of [["right",-7,0,2],["left",7,7,9]]){
   const c=make();clips=[c];position=0;drag(c,edge,delta);
   assert.equal(c.start,start);assert.equal(c.offset,offset);assert.equal(c.length,3);assert.equal(c.fadeIn,3);assert.equal(c.fadeOut,3);valid(c);passed++;
 }
 const cancelled=make();clips=[cancelled];drag(cancelled,"right",-7,true);
 assert.equal(cancelled.length,10);assert.equal(cancelled.fadeIn,8);passed++;
 const moved=make();clips=[moved];drag(moved,"move",5);assert.equal(moved.start,5);assert.equal(moved.fadeIn,8);assert.equal(moved.fadeOut,7);passed++;
 const tiny=make("text");clips=[tiny];position=1/fps;splitClip();clips.forEach(valid);assert.equal(clips[0].length,1/fps);passed++;
 return passed;
 `)(assert);
}

const passed=run(fs.readFileSync(path.join(__dirname,"../index.html"),"utf8"),assert);
console.log(`${passed} clip fade regression cases passed.`);
