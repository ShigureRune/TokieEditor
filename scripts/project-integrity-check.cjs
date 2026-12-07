"use strict";
const fs=require("node:fs");
const path=require("node:path");
const assert=require("node:assert/strict");

async function run(html,assert) {
 const part=(a,b)=>{const start=html.indexOf(a),end=html.indexOf(b,start+a.length);assert.ok(start>=0&&end>start);return html.slice(start,end);};
 const addCode=part("async function addFiles(","function remove(");
 const relink=part('by("ymAssets").onchange=','const codeExample=');
 const plan=part("const codeSetKeys=","function hasCodeTextAnimation(")+part("function planCodeEdits(","const codeHistoryFields=");
 const prefix=String.raw`
 let psdGeneration=0,id=0,assets=new Map(),clips=[],queue=[],revoked=[],renders=0,serial=0;
 const maxTime=14400,ymDocument=null;
 const stopClock=()=>{},enter=()=>{},render=()=>renders++,setPosition=()=>{},reportYm=()=>{},note=()=>{},show=()=>{},find=()=>null,psdRefresh=()=>{};
 const nodes=new Map(),by=key=>{if(!nodes.has(key))nodes.set(key,{});return nodes.get(key);};
 const URL={createObjectURL:()=>"blob:"+(++serial),revokeObjectURL:u=>revoked.push(u)};
 const metadata=()=>new Promise((resolve,reject)=>queue.push({resolve,reject}));
 const add=(kind,text,asset,start,len,track)=>{const c={kind,text,asset,start,length:len,layer:track};clips.push(c);return c;};
 const basename=s=>s.split(/[\\/]/).at(-1);
 const file={name:"old.webm",type:"video/webm"};
 `;
 const asyncResult=await Function("assert",prefix+addCode+relink+"\n"+String.raw`
 let passed=0;const check=(a,b)=>{assert.deepEqual(a,b);passed++;};
 return (async()=>{
 let load=addFiles([file],0,0);psdGeneration++;assets.clear();clips.length=0;id=0;
 queue.shift().resolve(10);await load;
 check(clips,[]);check(assets.size,0);check(revoked,["blob:1"]);check(renders,0);
 load=addFiles([file],0,0);queue.shift().resolve(10);await load;
 check(clips.length,1);check(assets.size,1);check(clips[0].length,10);
 const old={id:7,kind:"video",path:file.name,duration:5,url:null};assets=new Map([[7,old]]);
 const relink=()=>by("ymAssets").onchange({target:{files:[file],value:"x"}});
 let linking=relink();psdGeneration++;const newAsset={id:7,kind:"video",path:file.name,duration:5,url:null};assets=new Map([[7,newAsset]]);
 queue.shift().resolve(10);await linking;
 check(old.url,null);check(newAsset.url,null);check(revoked.includes("blob:3"),true);
 const first=relink(),second=relink();queue.shift().resolve(10);await first;queue.shift().resolve(10);await second;
 check(newAsset.url,"blob:4");check(newAsset.duration,10);check(revoked.includes("blob:5"),true);
 const third={id:8,kind:"video",path:file.name,duration:10,url:null};assets=new Map([[8,third]]);
 linking=relink();queue.shift().resolve(2);await linking;
 check(third.url,null);check(third.duration,10);check(revoked.includes("blob:6"),true);
 return passed;
 })();
 `)(assert);
 const planResult=Function("assert",plan+"\n"+String.raw`
 const maxTime=14400,fps=60,layerCount=12,ymDocument=null;
 const assets=new Map([[1,{duration:10}]]);
 const clips=[{id:2,kind:"video",asset:1,start:0,length:5,offset:0,fadeIn:0,fadeOut:0,layer:0,text:"video",props:{}}];
 const number=(v,f)=>typeof v==="number"&&Number.isFinite(v)?v:f;
 const props=c=>c.props,effectCopy=v=>JSON.parse(JSON.stringify(v)),frame=x=>Math.round(x*fps)/fps;
 const spatialField=k=>["z","rotationX","rotationY"].includes(k),supportedSpatial=()=>true;
 let passed=0;
 const get=set=>planCodeEdits(JSON.stringify([{match:{id:2},set}])).plans[0][1];
 for(const set of [{length:20},{offset:8},{length:7,offset:4},{shiftLength:6}]){
  assert.throws(()=>get(set),/素材の長さ/);passed++;
 }
 const valid=get({length:7,offset:3});assert.equal(valid.length+valid.offset,10);passed++;
 assert.equal(get({name:"renamed"}).name,"renamed");passed++;
 assert.equal(clips[0].length,5);passed++;
 return passed;
 `)(assert);
 assert.ok(html.includes("function openScene(index){\n psdGeneration++;"));
 assert.ok(html.includes("particleNodes.clear();psdGeneration++;"));
 return {media:asyncResult,range:planResult,generation:2};
}

run(fs.readFileSync(path.join(__dirname,"../index.html"),"utf8"),assert).then(console.log).catch(error=>{console.error(error);process.exitCode=1;});
