const test=require("node:test"),assert=require("node:assert/strict");
const web=require("../engine/tokie-web-export.js");
function fixture({surface="browser",audio=true,cropFails=false}={}){
 const video=new EventTarget(),sound=new EventTarget(),stream={
  getVideoTracks:()=>[video],getAudioTracks:()=>audio?[sound]:[],getTracks:()=>audio?[video,sound]:[video]
 };
 let stops=0,crops=0,requested,prepared=false;
 for(const t of stream.getTracks()){t.readyState="live";t.stop=()=>{stops++;t.readyState="ended";};}
 video.getSettings=()=>({displaySurface:surface});
 video.cropTo=async target=>{assert.equal(prepared,true);assert.equal(target,"target");crops++;if(cropFails)throw Error("wrong tab");};
 class Recorder{
  static isTypeSupported(type){return type.startsWith("video/webm");}
  constructor(stream,options){this.mimeType=options.mimeType;this.state="inactive";}
  start(){this.state="recording";}
  stop(){this.state="inactive";this.ondataavailable({data:new Blob(["video"])});this.onstop();}
 }
 const env={isSecureContext:true,Blob,MediaRecorder:Recorder,CropTarget:{fromElement:async el=>{assert.equal(el,"preview");return "target";}},navigator:{mediaDevices:{getDisplayMedia:async o=>{requested=o;return stream;}}}};
 return {env,stream,video,prepare:async()=>{prepared=true;},stats:()=>({stops,crops,requested,prepared})};
}
test("formats, sizing, bitrate and capability",()=>{
 const f=fixture();
 assert.equal(web.supported(f.env),true);
 assert.equal(web.supported({}),false);
 assert.match(web.chooseMime("webm",true,f.env.MediaRecorder),/opus/);
 assert.equal(web.chooseMime("mp4",true,f.env.MediaRecorder),null);
 assert.deepEqual(web.dimensions(1920,1080,960,1080),[960,540]);
 assert.deepEqual(web.dimensions(1080,1920,1080,960),[540,960]);
 assert.deepEqual(web.dimensions(640,360,1920,1080),[640,360]);
 assert.ok(web.bitrate(1920,1080,30,"high")>web.bitrate(1920,1080,30,"fast"));
});
test("capture only a successfully cropped browser tab",async()=>{
 const f=fixture();
 assert.equal(await web.open({element:"preview",fps:30,audio:true,prepare:f.prepare,env:f.env}),f.stream);
 assert.equal(f.stats().crops,1);
 assert.equal(f.stats().requested.preferCurrentTab,true);
 assert.equal(f.stats().requested.surfaceSwitching,"exclude");
 for(const options of [{surface:"monitor"},{audio:false},{cropFails:true}]){
  const b=fixture(options);
  await assert.rejects(web.open({element:"preview",fps:30,audio:true,prepare:b.prepare,env:b.env}));
  assert.equal(b.stats().stops,b.stream.getTracks().length);
 }
});
test("recorder yields a local blob and rejects cancelled recording",async()=>{
 const f=fixture();
 const settings={stream:f.stream,format:"webm",audio:true,quality:"standard",fps:30,width:640,height:360,env:f.env};
 const blob=await web.record({...settings,play:async()=>{}});
 assert.equal(blob.size,5);assert.match(blob.type,/video\/webm/);
 const c=new AbortController();
 await assert.rejects(web.record({...settings,signal:c.signal,play:async()=>{c.abort();}}),/中断/);
});
test("editor keeps shared bitrate utility and local API without invoking recording",()=>{
 const h=require("node:fs").readFileSync(require("node:path").join(__dirname,"../index.html"),"utf8");
 const section=h.slice(h.indexOf("function setupRenderExport(){"),h.indexOf("function setupCharacterProfiles"));
 assert.ok(section.includes('TokieWebExport.bitrate'));
 assert.ok(section.includes('URL.createObjectURL(blob)'));
 assert.ok(section.includes('/api/render/capabilities'));
 assert.doesNotMatch(section,/TokieWebExport\.(open|record)/);
});

test("capture reports preparation and cropping phases without hiding the original error",async()=>{
 const f=fixture(),phases=[];
 await web.open({element:"preview",fps:30,audio:true,prepare:f.prepare,env:f.env,onPhase:p=>phases.push(p)});
 assert.deepEqual(phases,["permission","prepare","crop","ready"]);
 const b=fixture({cropFails:true});
 await assert.rejects(web.open({element:"preview",fps:30,audio:true,prepare:b.prepare,env:b.env}),/プレビュー領域の取得.*wrong tab/);
 assert.equal(b.stats().stops,b.stream.getTracks().length);
});
test("fixed export aborts on hidden tab instead of falling back to recording",()=>{
 const h=require("node:fs").readFileSync(require("node:path").join(__dirname,"../index.html"),"utf8");
 const section=h.slice(h.indexOf("function setupRenderExport(){"),h.indexOf("function setupCharacterProfiles"));
 assert.ok(section.includes('document.addEventListener("visibilitychange",hidden)'));
 assert.ok(section.includes('controller.abort'));
 assert.ok(section.includes('フレーム確定描画停止'));
});
