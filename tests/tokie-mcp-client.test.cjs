const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path"),vm=require("node:vm");
const source=fs.readFileSync(path.join(__dirname,"..","engine/tokie-mcp-client.js"),"utf8");

async function serveRequest(request,handlers){
 let queued=false,completed=null,importBlob=null,outputSaved=false;
 const fileCtor=global.File||class extends Blob{constructor(parts,name,options){super(parts,options);this.name=name;}};
 const response=(body,extra={})=>({ok:true,json:async()=>body,...extra});
 const context={
  location:{origin:"http://127.0.0.1:8765"},
  document:{body:{append(){}},hasFocus:()=>true,visibilityState:"visible",createElement:()=>({style:{},setAttribute(){}})},
  fetch:async(url,options={})=>{
   if(url==="/api/mcp/session")return response({sessionId:"session-token-12345678901234567890"});
   if(url==="/api/mcp/next")return response({request:queued?null:(queued=true,request)});
   if(url==="/api/mcp/blob/read")return response(null,{blob:async()=>new Blob(["image-bytes"],{type:"image/png"})});
   if(url==="/api/mcp/output"){outputSaved=true;return response({path:"/tmp/TokieEditor/test.mp4",filename:"test.mp4",sizeBytes:3});}
   if(url==="/api/mcp/complete"){completed=JSON.parse(options.body);return response({ok:true});}
   throw Error("Unexpected MCP fetch: "+url);
  },
  Blob,File:fileCtor,console,
  setTimeout:()=>1,clearTimeout(){},setInterval:()=>1,clearInterval(){},
 };
 vm.runInNewContext(source,context);
 assert.equal(await context.TokieMcpClient.setup(handlers),true);
 for(let tries=0;tries<50&&!completed;tries++)await new Promise(resolve=>setImmediate(resolve));
 assert.ok(completed,"Tokie page did not complete the MCP request");
 return {completed,outputSaved,importBlob};
}

test("media import dispatches to the Tokie timeline handler",async()=>{
 let imported=null;
 const result=await serveRequest({id:"import-1",tool:"tokie_import_media",arguments:{blobId:"blob-id",name:"素材.png",mimeType:"image/png",start_seconds:2,layer:3}},
  {tokie_import_media:async(file,options)=>{imported={name:file.name,type:file.type,size:file.size,options};return {item:{id:4}};}});
 assert.equal(imported.name,"素材.png");
 assert.equal(imported.type,"image/png");
 assert.equal(imported.options.start_seconds,2);
 assert.equal(imported.options.layer,3);
 assert.equal(Object.hasOwn(imported.options,"name"),false);
 assert.equal(Object.hasOwn(imported.options,"mimeType"),false);
 assert.equal(result.completed.result.item.id,4);
});

test("video export dispatches to Tokie and saves its MP4",async()=>{
 let renderedOptions=null;
 const result=await serveRequest({id:"render-1",tool:"tokie_render_video",arguments:{format:"mp4",fps:30}},
  {tokie_render_video:async options=>{renderedOptions=options;return {videoBlob:new Blob(["mp4"],{type:"video/mp4"}),filename:"test.mp4",format:"mp4"};}});
 assert.deepEqual(renderedOptions,{format:"mp4",fps:30});
 assert.equal(result.outputSaved,true);
 assert.equal(result.completed.result.path,"/tmp/TokieEditor/test.mp4");
});
