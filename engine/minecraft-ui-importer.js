/* Local, bounded ZIP reader. Never executes JAR code or extracts to disk. */
const TokieMinecraftUI=(()=>{
"use strict";
const MAX_ARCHIVE=128*1024*1024,MAX_PNG=8*1024*1024,MAX_AUDIO=64*1024*1024,MAX_INDEX=16*1024*1024;
const pngPath=/^assets\/[a-z0-9_.-]+\/textures\/gui\/(?:[a-z0-9_.-]+\/)*[a-z0-9_.-]+\.png$/;
const definitionPath=/^assets\/[a-z0-9_.-]+\/particles\/(?:[a-z0-9_.-]+\/)*[a-z0-9_.-]+\.json$/;
const itemDefPath=/^assets\/[a-z0-9_.-]+\/items\/(?:[a-z0-9_.-]+\/)*[a-z0-9_.-]+\.json$/;
const itemModelPath=/^assets\/[a-z0-9_.-]+\/models\/item\/(?:[a-z0-9_.-]+\/)*[a-z0-9_.-]+\.json$/;
const itemTexturePath=/^assets\/[a-z0-9_.-]+\/textures\/item\/(?:[a-z0-9_.-]+\/)*[a-z0-9_.-]+\.png$/;
const blockStatePath=/^assets\/[a-z0-9_.-]+\/blockstates\/(?:[a-z0-9_.-]+\/)*[a-z0-9_.-]+\.json$/;
const blockModelPath=/^assets\/[a-z0-9_.-]+\/models\/block\/(?:[a-z0-9_.-]+\/)*[a-z0-9_.-]+\.json$/;
const blockTexturePath=/^assets\/[a-z0-9_.-]+\/textures\/block\/(?:[a-z0-9_.-]+\/)*[a-z0-9_.-]+\.png$/;
const entityTexturePath=/^assets\/[a-z0-9_.-]+\/textures\/entity\/(?:[a-z0-9_.-]+\/)*[a-z0-9_.-]+\.png$/;
const entityModelPath=/^assets\/[a-z0-9_.-]+\/models\/entity\/(?:[a-z0-9_.-]+\/)*[a-z0-9_.-]+\.json$/;
const entityMotionPath=/^assets\/[a-z0-9_.-]+\/animations\/entity\/(?:[a-z0-9_.-]+\/)*[a-z0-9_.-]+\.json$/;
const javaModelPaths=Object.freeze({
 "warden/warden":"monster/warden/WardenModel",
 "bat/bat":"ambient/BatModel",
 "allay/allay":"animal/allay/AllayModel",
 "frog/frog_temperate":"animal/frog/FrogModel",
 "frog/frog_cold":"animal/frog/FrogModel",
 "frog/frog_warm":"animal/frog/FrogModel",
 "sniffer/sniffer":"animal/sniffer/SnifferModel"
});
const javaAnimationNames=["Warden","Bat","Frog","Sniffer"];
const javaModelPath=/^net\/minecraft\/client\/model\/(?:monster\/warden\/WardenModel|WardenModel|ambient\/BatModel|animal\/allay\/AllayModel|animal\/frog\/FrogModel|animal\/sniffer\/SnifferModel)\.class$/;
const javaAnimationPath=/^net\/minecraft\/client\/animation\/definitions\/(?:Warden|Bat|Frog|Sniffer)Animation\.class$/;
const wardenClassPath=p=>/(?:WardenModel|WardenAnimation)\.class$/.test(p);
function javaModelForTexture(path){
 const key=path.replace(/^assets\/minecraft\/textures\/entity\//,"").replace(/\.png$/,"");
 if(!Object.hasOwn(javaModelPaths,key)||path!=="assets/minecraft/textures/entity/"+key+".png")return [];
 return ["net/minecraft/client/model/"+javaModelPaths[key]+".class",...(key==="warden/warden"?["net/minecraft/client/model/WardenModel.class"]:[])];
}
const javaClassPath=p=>javaModelPath.test(p)||javaAnimationPath.test(p);
const javaExtractor=()=>typeof TokieMinecraftJava!=="undefined"?TokieMinecraftJava:typeof module!=="undefined"&&module.exports?require("./minecraft-java-extractor.js"):null;
const itemJson=p=>itemDefPath.test(p)||itemModelPath.test(p)||blockStatePath.test(p)||blockModelPath.test(p);
const glintPaths=Object.freeze({item:"assets/minecraft/textures/misc/enchanted_glint_item.png",armor:"assets/minecraft/textures/misc/enchanted_glint_armor.png",legacy:"assets/minecraft/textures/misc/enchanted_item_glint.png"});
const glintPath=p=>Object.values(glintPaths).includes(p);
const particlePath=/^assets\/[a-z0-9_.-]+\/textures\/particle\/(?:[a-z0-9_.-]+\/)*[a-z0-9_.-]+\.png$/;
const oggPath=/^assets\/[a-z0-9_.-]+\/sounds\/(?:[a-z0-9_.-]+\/)*[a-z0-9_.-]+\.ogg$/;
const logicalAudio=/^[a-z0-9_.-]+\/sounds\/(?:[a-z0-9_.-]+\/)*[a-z0-9_.-]+\.ogg$/;
const safePath=p=>!p.split("/").some(x=>x==="."||x==="..");
const fail=()=>{throw Error("ZIP/JAR形式が不正、または未対応です。");};
function ascii(bytes){return Array.from(bytes,b=>String.fromCharCode(b)).join("");}
function index(buffer,includeGlint=false,includeBlocks=false,includeEntities=false,includeMotions=false,includeJava=false,includeMulti=false){
 const b=new Uint8Array(buffer),v=new DataView(buffer),n=b.length;
 if(n<22||n>MAX_ARCHIVE)fail();
 let e=-1;
 for(let i=n-22;i>=Math.max(0,n-65557);i--)if(v.getUint32(i,true)===0x06054b50&&i+22+v.getUint16(i+20,true)===n){e=i;break;}
 if(e<0)fail();
 const count=v.getUint16(e+10,true),size=v.getUint32(e+12,true),start=v.getUint32(e+16,true);
 if(v.getUint16(e+4,true)||v.getUint16(e+6,true)||count!==v.getUint16(e+8,true)||count===65535||start+size!==e)fail();
 let at=start;const rows=[],seen=new Set();
 for(let i=0;i<count;i++){
  if(at+46>e||v.getUint32(at,true)!==0x02014b50)fail();
  const flags=v.getUint16(at+8,true),method=v.getUint16(at+10,true),crc=v.getUint32(at+16,true),packed=v.getUint32(at+20,true),raw=v.getUint32(at+24,true),nl=v.getUint16(at+28,true),xl=v.getUint16(at+30,true),cl=v.getUint16(at+32,true),disk=v.getUint16(at+34,true),offset=v.getUint32(at+42,true),next=at+46+nl+xl+cl;
  if(next>e||disk)fail();
  const path=ascii(b.subarray(at+46,at+46+nl));at=next;
  const audio=oggPath.test(path),definition=definitionPath.test(path)||itemJson(path)&&(!blockModelPath.test(path)||includeBlocks)||includeEntities&&entityModelPath.test(path)||includeMotions&&entityMotionPath.test(path),java=includeJava&&javaClassPath(path)&&(includeMulti||wardenClassPath(path)),max=java?1048576:definition?65536:audio?MAX_AUDIO:MAX_PNG;
  if((!java&&!audio&&!definition&&!pngPath.test(path)&&!particlePath.test(path)&&!itemTexturePath.test(path)&&!(includeBlocks&&blockTexturePath.test(path))&&!(includeEntities&&entityTexturePath.test(path))&&!(includeGlint&&glintPath(path)))||!safePath(path))continue;
  if(seen.has(path))fail();seen.add(path);
  if(flags&0x2041||![0,8].includes(method)||raw<(java?10:definition?2:audio?27:33)||raw>max||packed>max||offset+30>start)continue;
  if(rows.length>=(includeEntities||includeMotions?24000:includeBlocks?18000:10000))throw Error("素材数上限を超えています。");
  rows.push({path,flags,method,crc,packed,raw,offset,start});
 }
 if(at!==e)fail();
 return rows.sort((a,b)=>a.path.localeCompare(b.path));
}
function crc32(bytes){
 let c=0xffffffff;
 for(const x of bytes){c^=x;for(let i=0;i<8;i++)c=(c>>>1)^((c&1)?0xedb88320:0);}
 return (c^0xffffffff)>>>0;
}
async function extract(buffer,row){
 const v=new DataView(buffer),b=new Uint8Array(buffer),o=row.offset;
 if(o<0||o+30>row.start||v.getUint32(o,true)!==0x04034b50||v.getUint16(o+6,true)!==row.flags||v.getUint16(o+8,true)!==row.method)fail();
 const nl=v.getUint16(o+26,true),xl=v.getUint16(o+28,true),start=o+30+nl+xl;
 if(start+row.packed>row.start||ascii(b.subarray(o+30,o+30+nl))!==row.path)fail();
 let bytes=b.subarray(start,start+row.packed);
 if(row.method===8){
  if(typeof DecompressionStream!=="function")throw Error("このブラウザはZIP展開に未対応です。");
  const stream=new Blob([bytes]).stream().pipeThrough(new DecompressionStream("deflate-raw")),reader=stream.getReader();
  const out=new Uint8Array(row.raw);let length=0;
  try{while(true){const {done,value}=await reader.read();if(done)break;if(length+value.length>out.length){await reader.cancel();fail();}out.set(value,length);length+=value.length;}}finally{reader.releaseLock();}
  if(length!==out.length)fail();bytes=out;
 }
 if(bytes.length!==row.raw||crc32(bytes)!==row.crc)fail();
 if(definitionPath.test(row.path)||itemJson(row.path)||entityModelPath.test(row.path)||entityMotionPath.test(row.path)||javaClassPath(row.path))return bytes;
 if(oggPath.test(row.path)){validateOgg(bytes);return bytes;}
 const signature=[137,80,78,71,13,10,26,10];
 if(!signature.every((x,i)=>bytes[i]===x)||ascii(bytes.subarray(12,16))!=="IHDR")fail();
 const p=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength),w=p.getUint32(16),h=p.getUint32(20);
 if(p.getUint32(8)!==13||!w||!h||w>4096||h>4096||w*h>16777216)throw Error("PNG画像サイズ上限を超えています。");
 return bytes;
}
function validateOgg(bytes){
 if(bytes.length<27||bytes.length>MAX_AUDIO||ascii(bytes.subarray(0,4))!=="OggS"||bytes[4]!==0||27+bytes[26]>bytes.length)throw Error("OGG形式が不正です。");
}
function assetFolder(files){
 const indexes=new Map(),objects=new Map();let root=null;
 for(const f of files){
  const path=f.webkitRelativePath||"";
  const i=path.match(/^([^/]+)\/indexes\/([a-zA-Z0-9_.-]+\.json)$/),o=path.match(/^([^/]+)\/objects\/([a-f0-9]{2})\/([a-f0-9]{40})$/);
  if(!i&&!o)continue;
  const r=(i||o)[1];if(root!==null&&root!==r)throw Error("単一のassetsフォルダを選択してください。");root=r;
  if(i&&f.size<=MAX_INDEX)indexes.set(i[2],f);
  if(o&&o[2]===o[3].slice(0,2))objects.set(o[3],f);
 }
 if(!indexes.size)throw Error("assets/indexes に対応するJSONがありません。");
 return {indexes,objects};
}
function assetIndex(data,objects){
 if(!data||typeof data!=="object"||!data.objects||typeof data.objects!=="object"||Array.isArray(data.objects))throw Error("アセットインデックスの形式が不正です。");
 const rows=[];let missing=0;
 for(const [path,entry] of Object.entries(data.objects)){
  if(!logicalAudio.test(path)||!safePath(path))continue;
  if(!entry||typeof entry.hash!=="string"||!/^[a-f0-9]{40}$/.test(entry.hash)||!Number.isSafeInteger(entry.size)||entry.size<27||entry.size>MAX_AUDIO)continue;
  const f=objects.get(entry.hash);
  if(!f||f.size!==entry.size){missing++;continue;}
  if(rows.length>=10000)throw Error("音源数上限10000");
  rows.push({path:"assets/"+path,hash:entry.hash,file:f});
 }
 return {rows:rows.sort((a,b)=>a.path.localeCompare(b.path)),missing};
}
async function extractAsset(row){
 const bytes=new Uint8Array(await row.file.arrayBuffer());validateOgg(bytes);
 if(globalThis.crypto?.subtle){
  const hash=Array.from(new Uint8Array(await globalThis.crypto.subtle.digest("SHA-1",bytes)),v=>v.toString(16).padStart(2,"0")).join("");
  if(hash!==row.hash)throw Error("音源のハッシュが一致しません。");
 }
 return bytes;
}
function definitionTextures(path,data){
 if(!definitionPath.test(path)||!safePath(path)||!data||typeof data!=="object"||!Array.isArray(data.textures)||!data.textures.length||data.textures.length>32)throw Error("粒子定義が不正、または未対応です。");
 return data.textures.map(value=>{
  if(typeof value!=="string"||value.length>200||!/^(?:[a-z0-9_.-]+:)?(?:[a-z0-9_.-]+\/)*[a-z0-9_.-]+$/.test(value))throw Error("粒子テクスチャ参照が不正です。");
  const [ns,name]=value.includes(":")?value.split(":"):["minecraft",value],p="assets/"+ns+"/textures/particle/"+name+".png";
  if(!safePath(p)||!particlePath.test(p))throw Error("粒子テクスチャ参照が不正です。");return p;
 });
}
const motionGroups={
  "flame": "flame copper_fire_flame soul_fire_flame small_flame",
  "smoke": "smoke large_smoke white_smoke campfire_cosy_smoke campfire_signal_smoke cloud sneeze dragon_breath noxious_gas geyser_poof",
  "heart": "heart note angry_villager",
  "portal": "portal enchant nautilus vault_connection",
  "float": "ambient_entity_effect entity_effect effect instant_effect ash white_ash mycelium spore_blossom_air crimson_spore warped_spore underwater dolphin happy_villager soul sculk_soul glow infested witch firefly glow_squid_ink squid_ink freezing sulfur_cube_goo",
  "spark": "crit enchanted_hit electric_spark end_rod firework damage_indicator totem_of_undying wax_on wax_off scrape egg_crack composter sculk_charge_pop",
  "burst": "poof explosion flash geyser_base sweep_attack sonic_boom gust small_gust bubble_pop sculk_charge",
  "fall": "falling_dust dust_plume dust dust_color_transition snowflake falling_spore_blossom",
  "leaf": "cherry_leaves orange_poplar_leaves pale_oak_leaves red_poplar_leaves tinted_leaves yellow_poplar_leaves",
  "drip": "dripping_dripstone_lava dripping_dripstone_water dripping_honey dripping_lava dripping_obsidian_tear dripping_water",
  "drop": "falling_dripstone_lava falling_dripstone_water falling_honey falling_lava falling_nectar falling_obsidian_tear falling_water rain",
  "land": "landing_honey landing_lava landing_obsidian_tear",
  "bubble": "bubble bubble_column_up sulfur_bubbles",
  "splash": "splash fishing lava spit geyser_plume",
  "down": "current_down",
  "reverse": "reverse_portal",
  "travel": "vibration trail",
  "wave": "shriek",
  "orbit": "ominous_spawning trial_spawner_detection trial_spawner_detection_ominous raid_omen trial_omen pause_mob_growth reset_mob_growth"
};
const motionNames=Object.fromEntries(Object.entries(motionGroups).flatMap(([motion,names])=>names.split(" ").map(name=>[name,motion])));
const motionDefaults={"flame":[1,-80,0,100,100],"smoke":[1.2,-100,0,160,160],"heart":[0.8,-130,0,75,75],"portal":[2,-25,0,300,300],"float":[2.5,-35,0,150,150],"spark":[0.8,-35,120,250,250],"burst":[0.7,-30,50,300,300],"fall":[1.7,25,180,130,130],"leaf":[4,45,25,240,240],"drip":[1,0,0,120,120],"drop":[1.4,40,280,120,120],"land":[0.5,0,0,100,100],"bubble":[1.5,-95,0,100,100],"splash":[0.9,-180,400,220,220],"down":[2,100,0,100,100],"reverse":[1.6,-15,0,300,300],"travel":[1.5,-30,0,300,300],"wave":[1.2,-35,0,100,100],"orbit":[2,-45,0,200,200]};
function motionProfile(path,expanded=true){
 const name=path.match(/^assets\/minecraft\/particles\/([^/]+)\.json$/)?.[1];
 if(!Object.hasOwn(motionNames,name)||!expanded&&!["flame","smoke","heart","portal"].includes(name))return {motion:"generic"};
 const motion=motionNames[name], [lifetime,speed,gravity,spread,depth]=motionDefaults[motion];
 return {motion,lifetime,speed,gravity,spread,depth,...(["travel","wave"].includes(motion)?{count:1,loop:0}:{}),...(name==="campfire_signal_smoke"?{lifetime:4,spread:80,depth:80}:{}),...(name==="small_flame"?{size:14}:{}),...(name==="small_gust"?{size:16}:{}),...(name==="explosion"||name==="sonic_boom"?{size:96,count:1,loop:0}:{})};
}
async function loadDefinition(buffer,rows,row,expanded=false){
 const data=JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(await extract(buffer,row))),paths=definitionTextures(row.path,data),map=new Map(rows.map(r=>[r.path,r])),frames=[];
 let total=0;
 for(const path of paths){const r=map.get(path);if(!r)throw Error("粒子テクスチャが見つかりません: "+path);const bytes=await extract(buffer,r);const sprites=await spritesFromFile(new Blob([bytes],{type:"image/png"}),expanded&&row.path==="assets/minecraft/particles/vibration.json");for(const sprite of sprites){total+=sprite.length;if(total>262144||frames.length>=32)throw Error("粒子フレームの合計サイズ上限");frames.push(sprite);}}
 return {sprite:frames[0],spriteFrames:frames,...motionProfile(row.path,expanded),...(expanded?{motionVersion:5}:{})};
}
async function spriteFromFile(file){return (await spritesFromFile(file,false))[0];}
async function spritesFromFile(file,strip){
 const url=URL.createObjectURL(file);
 try{
  const img=new Image();await new Promise((resolve,reject)=>{img.onload=resolve;img.onerror=()=>reject(Error("粒子画像を読み込めません。"));img.src=url;});
  const w=img.naturalWidth,h=img.naturalHeight,split=strip&&w>0&&w<=64&&h>w&&h%w===0&&h/w<=32,fh=split?w:h;
  if(w>64||fh>64||!w||!fh)throw Error("粒子画像は64×64以内の単体スプライトを選択してください。");
  const c=document.createElement("canvas");c.width=w;c.height=fh;const ctx=c.getContext("2d"),frames=[];
  for(let y=0;y<h;y+=fh){ctx.clearRect(0,0,w,fh);ctx.drawImage(img,0,y,w,fh,0,0,w,fh);frames.push(w+"x"+fh+":"+Array.from(ctx.getImageData(0,0,w,fh).data,x=>x.toString(16).padStart(2,"0")).join(""));}
  return frames;
 }finally{URL.revokeObjectURL(url);}
}
// Only generated item models; block-state and block texture references are excluded.
function itemCandidates(rows){
 const paths=new Set(rows.map(r=>r.path));
 return rows.filter(r=>itemDefPath.test(r.path)&&!paths.has(r.path.replace("/items/","/blockstates/")));
}
function itemResource(value,kind){
 if(typeof value!=="string"||value.length>200||!/^(?:[a-z0-9_.-]+:)?item\/(?:[a-z0-9_.-]+\/)*[a-z0-9_.-]+$/.test(value))throw Error("ブロック系・特殊モデルは未対応です。");
 const [ns,name]=value.includes(":")?value.split(":"):["minecraft",value],path="assets/"+ns+"/"+(kind==="model"?"models/"+name+".json":"textures/"+name+".png");
 if(!safePath(path)||!(kind==="model"?itemModelPath:itemTexturePath).test(path))throw Error("アイテム参照が不正です。");return path;
}
async function itemLayers(path,read){
 if(!itemDefPath.test(path)||!safePath(path))throw Error("アイテム定義が不正です。");
 if(await read(path.replace("/items/","/blockstates/"),true)!==null)throw Error("ブロック系アイテムは対象外です。");
 const def=await read(path);let node=def?.model;
 for(let n=0;n<8&&node?.type?.replace(/^minecraft:/,"")==="condition"&&node.property?.replace(/^minecraft:/,"")==="using_item";n++)node=node.on_false;
 if(node?.type?.replace(/^minecraft:/,"")!=="model"||node.tints?.length)throw Error("特殊・動的・着色モデルは未対応です。");
 let next=itemResource(node.model,"model"),layers=Object.create(null),seen=new Set(),generated=false;
 for(let n=0;n<16;n++){
  if(seen.has(next))throw Error("モデル親参照が循環しています。");seen.add(next);const model=await read(next);
  if(!model||typeof model!=="object"||model.elements!==undefined||model.overrides!==undefined)throw Error("立体ブロック・特殊モデルは対象外です。");
  if(model.textures!==undefined){if(!model.textures||typeof model.textures!=="object"||Array.isArray(model.textures))throw Error("テクスチャ定義が不正です。");for(const [k,v] of Object.entries(model.textures))if(/^[a-zA-Z0-9_]{1,40}$/.test(k)&&!Object.hasOwn(layers,k))layers[k]=v;}
  if(["builtin/generated","minecraft:builtin/generated"].includes(model.parent)){generated=true;break;}
  next=itemResource(model.parent,"model");
 }
 if(!generated||!Object.hasOwn(layers,"layer0"))throw Error("生成式アイテムモデルのみ対応します。");
 const result=[];for(let n=0;n<5;n++){const key="layer"+n;if(!Object.hasOwn(layers,key))break;let value=layers[key];const visited=new Set();
  while(typeof value==="string"&&value.startsWith("#")){const alias=value.slice(1);if(visited.has(alias)||!Object.hasOwn(layers,alias))throw Error("テクスチャ参照が不正です。");visited.add(alias);value=layers[alias];}
  result.push(itemResource(value,"texture"));
 }return result;
}
function itemMesh(w,h,rgba){
 if(!Number.isInteger(w)||!Number.isInteger(h)||w<1||h<1||w>64||h>64||rgba.length!==w*h*4)throw Error("アイテム画像は64×64以内です。");
 const position=[],normal=[],color=[],unit=16/Math.max(w,h),z=.5;
 const solid=(x,y)=>x>=0&&y>=0&&x<w&&y<h&&rgba[(y*w+x)*4+3]>=128;
 const linear=n=>{const c=n/255;return c<=.04045?c/12.92:((c+.055)/1.055)**2.4;};
 function quad(a,b,c,d,n,col){for(const v of [a,b,c,a,c,d]){position.push(...v);normal.push(...n);color.push(...col);}}
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){
  if(!solid(x,y))continue;const off=(y*w+x)*4,col=[linear(rgba[off]),linear(rgba[off+1]),linear(rgba[off+2])],l=(x-w/2)*unit,r=l+unit,t=(h/2-y)*unit,b=t-unit;
  const A=[l,b,z],B=[r,b,z],C=[r,t,z],D=[l,t,z],E=[l,b,-z],F=[r,b,-z],G=[r,t,-z],H=[l,t,-z];
  quad(A,B,C,D,[0,0,1],col);quad(F,E,H,G,[0,0,-1],col);
  if(!solid(x-1,y))quad(E,A,D,H,[-1,0,0],col);if(!solid(x+1,y))quad(B,F,G,C,[1,0,0],col);
  if(!solid(x,y-1))quad(D,C,G,H,[0,1,0],col);if(!solid(x,y+1))quad(E,F,B,A,[0,-1,0],col);
 }if(!position.length)throw Error("アイテム画像に不透明ピクセルがありません。");return {position:new Float32Array(position),normal:new Float32Array(normal),color:new Float32Array(color)};
}
function itemGLB(mesh){
 const arrays=[mesh.position,mesh.normal,mesh.color],views=[],accessors=[];let size=0;
 for(let k=0;k<arrays.length;k++){const a=arrays[k];views.push({buffer:0,byteOffset:size,byteLength:a.byteLength,target:34962});size+=a.byteLength;const acc={bufferView:k,componentType:5126,count:a.length/3,type:"VEC3"};
  if(k===0){acc.min=[Infinity,Infinity,Infinity];acc.max=[-Infinity,-Infinity,-Infinity];for(let n=0;n<a.length;n++){const axis=n%3;acc.min[axis]=Math.min(acc.min[axis],a[n]);acc.max[axis]=Math.max(acc.max[axis],a[n]);}}accessors.push(acc);
 }
 const doc={asset:{version:"2.0",generator:"Tokie Minecraft Item Importer"},scene:0,scenes:[{nodes:[0]}],nodes:[{mesh:0}],meshes:[{primitives:[{attributes:{POSITION:0,NORMAL:1,COLOR_0:2},material:0,mode:4}]}],materials:[{pbrMetallicRoughness:{baseColorFactor:[1,1,1,1],metallicFactor:0,roughnessFactor:1}}],buffers:[{byteLength:size}],bufferViews:views,accessors};
 // JSON is ASCII (fixed keys and numeric arrays only).
 const json=Uint8Array.from(JSON.stringify(doc),x=>x.charCodeAt(0)),pad=(json.length+3)&~3,total=28+pad+size,out=new ArrayBuffer(total),v=new DataView(out),b=new Uint8Array(out);
 v.setUint32(0,0x46546c67,true);v.setUint32(4,2,true);v.setUint32(8,total,true);v.setUint32(12,pad,true);v.setUint32(16,0x4e4f534a,true);b.fill(32,20,20+pad);b.set(json,20);v.setUint32(20+pad,size,true);v.setUint32(24+pad,0x004e4942,true);
 let at=28+pad;for(const arr of arrays){for(let n=0;n<arr.length;n++)v.setFloat32(at+n*4,arr[n],true);at+=arr.byteLength;}return out;
}
async function loadItem(buffer,rows,row){
 const map=new Map(rows.map(r=>[r.path,r])),read=async(path,optional=false)=>{const r=map.get(path);if(!r){if(optional)return null;throw Error("定義が見つかりません: "+path);}return JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(await extract(buffer,r)));};
 const paths=await itemLayers(row.path,read),canvas=document.createElement("canvas");let ctx=null;
 for(const path of paths){const r=map.get(path);if(!r)throw Error("画像が見つかりません: "+path);const bytes=await extract(buffer,r),url=URL.createObjectURL(new Blob([bytes],{type:"image/png"}));
  try{const img=new Image();await new Promise((resolve,reject)=>{img.onload=resolve;img.onerror=()=>reject(Error("アイテム画像を読み込めません。"));img.src=url;});const w=img.naturalWidth,h=img.naturalHeight;
   if(!w||w!==h||w>64)throw Error("64×64以内の正方形・静止画像のみ対応します。");
   if(!ctx){canvas.width=w;canvas.height=h;ctx=canvas.getContext("2d");ctx.imageSmoothingEnabled=false;}if(canvas.width!==w||canvas.height!==h)throw Error("異なる解像度のレイヤーは未対応です。");ctx.drawImage(img,0,0);
  }finally{URL.revokeObjectURL(url);}
 }
 const mesh=itemMesh(canvas.width,canvas.height,ctx.getImageData(0,0,canvas.width,canvas.height).data),png=await new Promise((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(Error("プレビュー生成失敗")),"image/png")),name=row.path.replace(/^assets\//,"").replaceAll("/","__").replace(/\.json$/,"");
 return {png,file:new File([itemGLB(mesh)],name+".glb",{type:"model/gltf-binary"})};
}
async function readGlintTexture(file,kind){
 if(!file||file.size>MAX_ARCHIVE||!Object.hasOwn(glintPaths,kind))throw Error("JAR/ZIPとグリント種類を選択してください。");
 const buffer=await file.arrayBuffer(),rows=index(buffer,true);
 const row=rows.find(r=>r.path===glintPaths[kind])||(kind==="item"?rows.find(r=>r.path===glintPaths.legacy):null);
 if(!row)throw Error("JARに指定のグリント画像がありません。");
 const bytes=await extract(buffer,row),url=URL.createObjectURL(new Blob([bytes],{type:"image/png"}));
 try{
  const img=new Image();await new Promise((resolve,reject)=>{img.onload=resolve;img.onerror=()=>reject(Error("グリント画像の読み込みに失敗しました。"));img.src=url;});
  const w=img.naturalWidth,h=img.naturalHeight;
  if(!w||!h||w>128||h>128)throw Error("グリント画像は128×128以内です。");
  const canvas=document.createElement("canvas");canvas.width=w;canvas.height=h;const ctx=canvas.getContext("2d");ctx.drawImage(img,0,0);
  const data=ctx.getImageData(0,0,w,h).data;
  return {kind:row.path===glintPaths.legacy?"legacy":kind,width:w,height:h,rgba:Array.from(data,v=>v.toString(16).padStart(2,"0")).join("")};
 }finally{URL.revokeObjectURL(url);}
}
// A full-cube block is exactly six textured faces. Resolve only bounded local JSON.
const blockFaces=["down","up","north","south","west","east"];
function blockResource(value,kind){
 if(typeof value!=="string"||value.length>200||!/^(?:[a-z0-9_.-]+:)?block\/(?:[a-z0-9_.-]+\/)*[a-z0-9_.-]+$/.test(value))throw Error("ブロックの参照形式が不正です。");
 const [ns,name]=value.includes(":")?value.split(":"):["minecraft",value],p="assets/"+ns+"/"+(kind==="model"?"models/"+name+".json":"textures/"+name+".png");
 if(!safePath(p)||!(kind==="model"?blockModelPath:blockTexturePath).test(p))throw Error("ブロックの参照形式が不正です。");return p;
}
function blockVariantKeys(data){
 if(!data||!data.variants||typeof data.variants!=="object"||Array.isArray(data.variants)||data.multipart!==undefined)throw Error("単純variantsの立方体のみ対応します。");
 const keys=Object.keys(data.variants);if(!keys.length||keys.length>1024||keys.some(k=>k.length>250))throw Error("ブロック状態が不正です。");
 return keys;
}
// Stable editor hash, not Minecraft's version-dependent random generator.
function blockHash(x,y,z){
 if(![x,y,z].every(v=>Number.isInteger(v)&&Math.abs(v)<=30000000))throw Error("ブロック座標は±30000000以内の整数です。");
 let n=(Math.imul(x,374761393)^Math.imul(y,668265263)^Math.imul(z,1274126177))|0;
 n=Math.imul(n^(n>>>16),0x7feb352d);n=Math.imul(n^(n>>>15),0x846ca68b);return (n^(n>>>16))>>>0;
}
function blockVariant(data,state,coords=[0,0,0]){
 const keys=blockVariantKeys(data),key=state==null?(keys.includes("")?"":keys.find(k=>k==="snowy=false")??keys.find(k=>k==="axis=y")??keys[0]):state;
 if(!Object.hasOwn(data.variants,key))throw Error("指定のブロック状態がありません。");
 const list=Array.isArray(data.variants[key])?data.variants[key]:[data.variants[key]];
 if(!list.length||list.length>256||list.some(v=>!v||typeof v!=="object"||typeof v.model!=="string"||![v.x??0,v.y??0].every(n=>[0,90,180,270].includes(n))||!Number.isInteger(v.weight??1)||(v.weight??1)<1||(v.weight??1)>1000000))throw Error("バリアント定義が不正です。");
 const total=list.reduce((n,v)=>n+(v.weight??1),0);let k=blockHash(...coords)%total;
 let index=0;for(;index<list.length-1;index++){const w=list[index].weight??1;if(k<w)break;k-=w;}
 const v=list[index];if(v.uvlock&&(v.x||v.y))throw Error("UVロック付きの回転は未対応です。");
 return {key,index,count:list.length,model:blockResource(v.model,"model"),x:v.x??0,y:v.y??0};
}
async function blockFacePlan(path,read,state,coords){
 if(!blockStatePath.test(path)||!safePath(path))throw Error("ブロック状態のパスが不正です。");
 const variant=blockVariant(await read(path),state,coords),textures=Object.create(null),seen=new Set();let elements=null,next=variant.model;
 for(let n=0;n<24;n++){
  if(seen.has(next))throw Error("モデルの親参照が循環しています。");seen.add(next);const model=await read(next);
  if(!model||typeof model!=="object"||Array.isArray(model))throw Error("モデルが不正です。");
  if(model.textures!==undefined){if(!model.textures||typeof model.textures!=="object"||Array.isArray(model.textures))throw Error("テクスチャ定義が不正です。");for(const [k,v] of Object.entries(model.textures))if(/^[a-zA-Z0-9_.-]{1,80}$/.test(k)&&!Object.hasOwn(textures,k))textures[k]=v;}
  if(elements===null&&model.elements!==undefined)elements=model.elements;
  if(!model.parent){next=null;break;}next=blockResource(model.parent,"model");
 }
 if(next!==null||!Array.isArray(elements)||!elements.length||elements.length>8)throw Error("6面立方体モデルではありません。");
 const faces=Object.fromEntries(blockFaces.map(k=>[k,[]]));
 function resolve(value){
  const visited=new Set();while(typeof value==="string"&&value.startsWith("#")){const k=value.slice(1);if(visited.has(k)||!Object.hasOwn(textures,k))throw Error("テクスチャ参照が不正です。");visited.add(k);value=textures[k];}
  const translucent=!!(value&&typeof value==="object"&&value.force_translucent===true);if(value&&typeof value==="object")value=value.sprite;
  return {path:blockResource(value,"texture"),translucent};
 }
 for(const el of elements){
  if(!el||JSON.stringify(el.from)!=="[0,0,0]"||JSON.stringify(el.to)!=="[16,16,16]"||el.rotation||!el.faces||typeof el.faces!=="object"||Array.isArray(el.faces))throw Error("立方体以外の形状は未対応です。");
  for(const [name,face] of Object.entries(el.faces)){
   if(!Object.hasOwn(faces,name)||!face||!([0,90,180,270].includes(face.rotation??0)))throw Error("面の定義が不正です。");
   const uv=face.uv??[0,0,16,16];if(!Array.isArray(uv)||uv.length!==4||!uv.every(v=>Number.isFinite(v)&&v>=0&&v<=16)||uv[0]===uv[2]||uv[1]===uv[3])throw Error("UV範囲が未対応です。");
   let tint=null;if(face.tintindex!==undefined&&face.tintindex>=0){
    if(path==="assets/minecraft/blockstates/grass_block.json"&&face.tintindex===0)tint="#91bd59";
    else throw Error("このブロックの色付けは未対応です。");
   }
   faces[name].push({...resolve(face.texture),uv:[...uv],rotation:face.rotation??0,tint});
  }
 }
 if(blockFaces.some(k=>!faces[k].length))throw Error("6面が揃っていません。");
 return {variant,faces};
}
function blockGeometry(face,x=0,y=0){
 const l=-8,r=8,b=-8,t=8,n=-8,f=8;
 // Four vertices are top-left, bottom-left, bottom-right, top-right from outside.
 const defs={south:[[l,t,f],[l,b,f],[r,b,f],[r,t,f]],north:[[r,t,n],[r,b,n],[l,b,n],[l,t,n]],east:[[r,t,f],[r,b,f],[r,b,n],[r,t,n]],west:[[l,t,n],[l,b,n],[l,b,f],[l,t,f]],up:[[l,t,n],[l,t,f],[r,t,f],[r,t,n]],down:[[l,b,f],[l,b,n],[r,b,n],[r,b,f]]};
 const normals={south:[0,0,1],north:[0,0,-1],east:[1,0,0],west:[-1,0,0],up:[0,1,0],down:[0,-1,0]};
 if(!Object.hasOwn(defs,face)||![x,y].every(v=>[0,90,180,270].includes(v)))throw Error("面回転が不正です。");
 function rotate([a,b,c]){for(let k=0;k<x/90;k++)[b,c]=[c,-b];for(let k=0;k<y/90;k++)[a,c]=[-c,a];return [a,b,c];}
 const verts=defs[face].map(rotate),normal=rotate(normals[face]),uv=[[0,0],[0,1],[1,1],[1,0]],order=[0,1,2,0,2,3];
 return {position:new Float32Array(order.flatMap(k=>verts[k])),normal:new Float32Array(order.flatMap(()=>normal)),uv:new Float32Array(order.flatMap(k=>uv[k]))};
}
function blockGLB(images,variant={x:0,y:0}){
 const doc={asset:{version:"2.0",generator:"Tokie Six Face Block"},scene:0,scenes:[{nodes:[0]}],nodes:[{mesh:0}],meshes:[{primitives:[]}],materials:[],textures:[],images:[],samplers:[{magFilter:9728,minFilter:9728,wrapS:33071,wrapT:33071}],buffers:[{byteLength:0}],bufferViews:[],accessors:[]};
 const chunks=[];let offset=0;const used=new Map();
 function view(bytes,target){const pad=(bytes.byteLength+3)&~3,index=doc.bufferViews.length;doc.bufferViews.push({buffer:0,byteOffset:offset,byteLength:bytes.byteLength,...(target?{target}:{})});chunks.push({bytes,offset});offset+=pad;return index;}
 function attribute(a,type,bounds=false){const bytes=new Uint8Array(a.length*4),dv=new DataView(bytes.buffer);for(let k=0;k<a.length;k++)dv.setFloat32(k*4,a[k],true);
  const v={bufferView:view(bytes,34962),componentType:5126,count:a.length/(type==="VEC2"?2:3),type};
  if(bounds){v.min=[0,1,2].map(k=>Math.min(...a.filter((_,i)=>i%3===k)));v.max=[0,1,2].map(k=>Math.max(...a.filter((_,i)=>i%3===k)));}
  doc.accessors.push(v);return doc.accessors.length-1;
 }
 for(const face of blockFaces){
  const image=images[face];if(!image||!(image.bytes instanceof Uint8Array)||image.bytes.length<33||image.bytes.length>1024*1024||!["OPAQUE","MASK","BLEND"].includes(image.alpha)||![137,80,78,71,13,10,26,10].every((v,k)=>image.bytes[k]===v))throw Error("6面のPNGが必要です。");
  let material=used.get(image);if(material===undefined){const id=doc.images.length;doc.images.push({bufferView:view(image.bytes),mimeType:"image/png"});doc.textures.push({source:id,sampler:0});material=doc.materials.length;doc.materials.push({pbrMetallicRoughness:{baseColorTexture:{index:id},metallicFactor:0,roughnessFactor:1},alphaMode:image.alpha,...(image.alpha==="MASK"?{alphaCutoff:.5}:{})});used.set(image,material);}
  const g=blockGeometry(face,variant.x,variant.y);doc.meshes[0].primitives.push({attributes:{POSITION:attribute(g.position,"VEC3",true),NORMAL:attribute(g.normal,"VEC3"),TEXCOORD_0:attribute(g.uv,"VEC2")},material,mode:4});
 }
 doc.buffers[0].byteLength=offset;
 const json=Uint8Array.from(JSON.stringify(doc),x=>x.charCodeAt(0)),pad=(json.length+3)&~3,total=28+pad+offset,out=new ArrayBuffer(total),v=new DataView(out),b=new Uint8Array(out);
 v.setUint32(0,0x46546c67,true);v.setUint32(4,2,true);v.setUint32(8,total,true);v.setUint32(12,pad,true);v.setUint32(16,0x4e4f534a,true);b.fill(32,20,20+pad);b.set(json,20);v.setUint32(20+pad,offset,true);v.setUint32(24+pad,0x004e4942,true);
 for(const c of chunks)b.set(c.bytes,28+pad+c.offset);return out;
}
async function loadBlock(buffer,rows,row,state,coords){
 const map=new Map(rows.map(r=>[r.path,r])),read=async path=>{const r=map.get(path);if(!r)throw Error("定義が見つかりません: "+path);return JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(await extract(buffer,r)));};
 const data=await read(row.path),keys=blockVariantKeys(data),plan=await blockFacePlan(row.path,read,state,coords),images={},cache=new Map(),textureCache=new Map(),net=document.createElement("canvas");net.width=256;net.height=192;const nc=net.getContext("2d");nc.imageSmoothingEnabled=false;
 const slots={up:[1,0],west:[0,1],south:[1,1],east:[2,1],north:[3,1],down:[1,2]};
 async function source(path){
  if(textureCache.has(path))return textureCache.get(path);const r=map.get(path);if(!r)throw Error("PNGが見つかりません: "+path);
  const bytes=await extract(buffer,r),header=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength),width=header.getUint32(16),height=header.getUint32(20);if(width!==height||width>128)throw Error("128×128以内の静止正方形PNGのみ対応します。");const url=URL.createObjectURL(new Blob([bytes],{type:"image/png"}));
  try{const img=new Image();await new Promise((resolve,reject)=>{img.onload=resolve;img.onerror=()=>reject(Error("PNGを読み込めません。"));img.src=url;});if(!img.naturalWidth||img.naturalWidth!==img.naturalHeight||img.naturalWidth>128)throw Error("128×128以内の静止正方形PNGのみ対応します。");textureCache.set(path,img);return img;}finally{URL.revokeObjectURL(url);}
 }
 for(const face of blockFaces){
  const layers=plan.faces[face],key=JSON.stringify(layers);let result=cache.get(key);
  if(!result){const src=await Promise.all(layers.map(l=>source(l.path))),size=Math.max(...src.map(img=>img.naturalWidth)),c=document.createElement("canvas");c.width=c.height=size;const ctx=c.getContext("2d");ctx.imageSmoothingEnabled=false;
   for(let j=0;j<layers.length;j++){const l=layers[j],img=src[j],q=document.createElement("canvas");q.width=q.height=size;const qc=q.getContext("2d");qc.imageSmoothingEnabled=false;const [u,v,U,V]=l.uv,unit=img.naturalWidth/16;
    qc.translate(size/2,size/2);qc.rotate(l.rotation*Math.PI/180);qc.scale(U<u?-1:1,V<v?-1:1);qc.drawImage(img,Math.min(u,U)*unit,Math.min(v,V)*unit,Math.abs(U-u)*unit,Math.abs(V-v)*unit,-size/2,-size/2,size,size);qc.setTransform(1,0,0,1,0,0);
    if(l.tint){const im=qc.getImageData(0,0,size,size),rgb=[1,3,5].map(n=>parseInt(l.tint.slice(n,n+2),16)/255);for(let k=0;k<im.data.length;k+=4)for(let ch=0;ch<3;ch++)im.data[k+ch]*=rgb[ch];qc.putImageData(im,0,0);}
    ctx.drawImage(q,0,0);
   }
   const px=ctx.getImageData(0,0,size,size).data;let alpha=layers.some(l=>l.translucent)?"BLEND":"OPAQUE";for(let k=3;k<px.length;k+=4){if(px[k]>0&&px[k]<255){alpha="BLEND";break;}if(px[k]===0&&alpha==="OPAQUE")alpha="MASK";}
   const png=await new Promise((resolve,reject)=>c.toBlob(b=>b?resolve(b):reject(Error("面PNG生成失敗")),"image/png"));result={bytes:new Uint8Array(await png.arrayBuffer()),alpha,canvas:c};cache.set(key,result);
  }
  images[face]=result;const [x,y]=slots[face];nc.drawImage(result.canvas,x*64,y*64,64,64);
 }
 const png=await new Promise((resolve,reject)=>net.toBlob(b=>b?resolve(b):reject(Error("展開図生成失敗")),"image/png")),name=row.path.replace(/^assets\//,"").replaceAll("/","__").replace(/\.json$/,"");
 return {png,file:new File([blockGLB(images,plan.variant)],name+"-v"+plan.variant.index+".glb",{type:"model/gltf-binary"}),variant:plan.variant,keys};
}
// Entity models are static cuboids with a shared PNG atlas. Coordinates: +Y up, +Z front.
// This is a local interchange format, not a Minecraft Java class or Bedrock geometry parser.
function entityPreset(path){
 const part=(name,pivot,from,size,uv)=>({name,pivot,cubes:[{from,size,uv}]});
 const head=part("head",[0,24,0],[-4,0,-4],[8,8,8],[0,0]);
 const body=part("body",[0,24,0],[-4,-12,-2],[8,12,4],[16,16]);
 if(path==="assets/minecraft/textures/entity/creeper/creeper.png"){
  return {schema:"tokie-entity-model/1",textureSize:[64,32],parts:[{...head,pivot:[0,18,0]},{...body,pivot:[0,18,0]},...[-1,1].flatMap(x=>[-1,1].map(z=>part("leg_"+(x<0?"left":"right")+"_"+(z<0?"back":"front"),[x*2,6,z*4],[-2,-6,-2],[4,6,4],[0,16])))]};
 }
 if(["assets/minecraft/textures/entity/zombie/zombie.png","assets/minecraft/textures/entity/zombie/husk.png"].includes(path)){
  return {schema:"tokie-entity-model/1",textureSize:[64,64],parts:[head,body,
   part("right_arm",[-5,22,0],[-3,-10,-2],[4,12,4],[40,16]),part("left_arm",[5,22,0],[-1,-10,-2],[4,12,4],[32,48]),
   part("right_leg",[-2,12,0],[-2,-12,-2],[4,12,4],[0,16]),part("left_leg",[2,12,0],[-2,-12,-2],[4,12,4],[16,48])]};
 }
 return null;
}
function entityModelPathFor(path){
 if(!entityTexturePath.test(path)||!safePath(path))throw Error("エンティティPNGのパスが不正です。");
 return path.replace("/textures/entity/","/models/entity/").replace(/\.png$/,".json");
}
function entityModel(data){
 const object=(v,keys)=>{if(!v||typeof v!=="object"||Array.isArray(v)||Object.keys(v).some(k=>!keys.includes(k)))throw Error("エンティティモデルの項目が不正です。");};
 const vec=(v,n,lo,hi,integer=false)=>Array.isArray(v)&&v.length===n&&v.every(x=>Number.isFinite(x)&&x>=lo&&x<=hi&&(!integer||Number.isInteger(x)));
 object(data,["schema","textureSize","parts","alphaMode"]);
 if(data.schema!=="tokie-entity-model/1"||!vec(data.textureSize,2,1,4096,true)||!Array.isArray(data.parts)||!data.parts.length||data.parts.length>64||!["OPAQUE","MASK","BLEND"].includes(data.alphaMode??"MASK"))throw Error("tokie-entity-model/1 のモデルが必要です。");
 const [tw,th]=data.textureSize,names=new Set();let count=0;
 const parts=data.parts.map(p=>{
  object(p,["name","parent","pivot","rotation","cubes"]);
  if(typeof p.name!=="string"||! /^[a-zA-Z0-9_-]{1,64}$/.test(p.name)||names.has(p.name)||p.parent!==undefined&&!names.has(p.parent)||!vec(p.pivot,3,-2048,2048)||!vec(p.rotation??[0,0,0],3,-360,360)||!Array.isArray(p.cubes)||p.cubes.length>64)throw Error("モデル部位が不正です。親は子より前に定義してください。");
  names.add(p.name);
  const cubes=p.cubes.map(c=>{
   object(c,["from","size","uv","inflate","mirror"]);
   if(++count>256||!vec(c.from,3,-2048,2048)||!vec(c.size,3,0,256,true)||c.size.filter(x=>x===0).length>1||c.mirror!==undefined&&typeof c.mirror!=="boolean"||!vec(c.uv,2,0,4096,true)||!Number.isFinite(c.inflate??0)||Math.abs(c.inflate??0)>16)throw Error("直方体が不正です。");
   const [w,h,d]=c.size,[u,v]=c.uv,inflate=c.inflate??0;
   if(u+2*(w+d)>tw||v+d+h>th||c.size.some(x=>x+2*inflate<0)||inflate<0&&c.size.some(x=>x+2*inflate===0))throw Error("UV範囲または膨張量が不正です。");
   return {from:[...c.from],size:[...c.size],uv:[...c.uv],inflate,...(c.mirror?{mirror:true}:{})};
  });
  return {name:p.name,...(p.parent!==undefined?{parent:p.parent}:{}),pivot:[...p.pivot],rotation:[...(p.rotation??[0,0,0])],cubes};
 });
 if(!count)throw Error("直方体がありません。");
 return {schema:data.schema,textureSize:[tw,th],alphaMode:data.alphaMode??"MASK",parts};
}
function entityCube(c,textureSize){
 const [w,h,d]=c.size,[u,v]=c.uv,[tw,th]=textureSize,inflate=c.inflate??0;
 const rects={south:[u+d,v+d,u+d+w,v+d+h],north:[u+2*d+w,v+d,u+2*d+2*w,v+d+h],west:[u,v+d,u+d,v+d+h],east:[u+d+w,v+d,u+2*d+w,v+d+h],up:[u+d,v,u+d+w,v+d],down:[u+d+w,v,u+d+2*w,v+d]};
 const position=[],normal=[],uv=[];
 for(const face of blockFaces){
  const g=blockGeometry(face),sourceFace=c.mirror?({west:"east",east:"west"}[face]||face):face,[u0,v0,u1,v1]=rects[sourceFace];
  if(u0===u1||v0===v1)continue;
  for(let i=0;i<g.position.length;i+=3){
   for(let k=0;k<3;k++){position.push(c.from[k]+c.size[k]/2+g.position[i+k]/16*(c.size[k]+2*inflate));normal.push(g.normal[i+k]);}
   const j=i/3*2;
   uv.push((u0+(c.mirror?1-g.uv[j]:g.uv[j])*(u1-u0))/tw,(v0+g.uv[j+1]*(v1-v0))/th);
  }
 }
 return {position,normal,uv};
}
function entityGLB(raw,png,warden=null){
 const model=entityModel(raw);
 if(!(png instanceof Uint8Array)||png.length<33||png.length>MAX_PNG||![137,80,78,71,13,10,26,10].every((v,i)=>png[i]===v)||ascii(png.subarray(12,16))!=="IHDR")throw Error("PNGが必要です。");
 const pv=new DataView(png.buffer,png.byteOffset,png.byteLength),pw=pv.getUint32(16),ph=pv.getUint32(20),[tw,th]=model.textureSize;
 if(!pw||!ph||pw>4096||ph>4096||pw/tw!==ph/th||!Number.isInteger(pw/tw)||pw<tw)throw Error("PNGサイズとモデルのテクスチャサイズが一致しません。");
 const doc={asset:{version:"2.0",generator:"Tokie Entity Cuboids"},scene:0,scenes:[{nodes:[]}],nodes:[],meshes:[],materials:[{pbrMetallicRoughness:{baseColorTexture:{index:0},metallicFactor:0,roughnessFactor:1},alphaMode:model.alphaMode,...(model.alphaMode==="MASK"?{alphaCutoff:.5}:{})}],textures:[{source:0,sampler:0}],images:[],samplers:[{magFilter:9728,minFilter:9728,wrapS:33071,wrapT:33071}],buffers:[{byteLength:0}],bufferViews:[],accessors:[]};
 const chunks=[];let offset=0;
 function view(bytes,target){const index=doc.bufferViews.length;doc.bufferViews.push({buffer:0,byteOffset:offset,byteLength:bytes.byteLength,...(target?{target}:{})});chunks.push({bytes,offset});offset+=(bytes.byteLength+3)&~3;return index;}
 function attribute(a,type,bounds=false){
  const bytes=new Uint8Array(a.length*4),dv=new DataView(bytes.buffer);a.forEach((x,i)=>dv.setFloat32(i*4,x,true));
  const row={bufferView:view(bytes,34962),componentType:5126,count:a.length/(type==="VEC2"?2:3),type};
  if(bounds){row.min=[0,1,2].map(k=>Math.min(...a.filter((_,i)=>i%3===k)));row.max=[0,1,2].map(k=>Math.max(...a.filter((_,i)=>i%3===k)));}
  doc.accessors.push(row);return doc.accessors.length-1;
 }
 doc.images.push({bufferView:view(png),mimeType:"image/png"});
 const layerMaterials=[];
 if(warden){
  doc.asset.extras={tokieEntity:"warden"};doc.extensionsUsed=["KHR_materials_unlit"];
  const limbs=["head","left_arm","right_arm","left_leg","right_leg"],spots=["body",...limbs],rules={bio:limbs,spot1:spots,spot2:spots,tendril:["left_tendril","right_tendril"],heart:["body"]};
  for(const [key,parts] of Object.entries(rules)){
   const bytes=warden[key];if(!bytes)continue;
   if(!(bytes instanceof Uint8Array)||bytes.length<33||bytes.length>MAX_PNG||![137,80,78,71,13,10,26,10].every((v,i)=>bytes[i]===v)||ascii(bytes.subarray(12,16))!=="IHDR")throw Error("発光レイヤーPNGが不正です。");
   const v=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);if(v.getUint32(16)!==pw||v.getUint32(20)!==ph)throw Error("発光レイヤー解像度不一致");
   const image=doc.images.length,texture=doc.textures.length,material=doc.materials.length;
   doc.images.push({bufferView:view(bytes),mimeType:"image/png"});doc.textures.push({source:image,sampler:0});
   doc.materials.push({name:"tokie_warden_"+key,pbrMetallicRoughness:{baseColorTexture:{index:texture},baseColorFactor:[1,1,1,0],metallicFactor:0,roughnessFactor:1},extensions:{KHR_materials_unlit:{}},alphaMode:"BLEND"});
   layerMaterials.push({parts,material});
  }
 }
 const names=new Map();
 for(const p of model.parts){
  const node={name:p.name,translation:p.pivot},i=doc.nodes.length;
  const [x,y,z]=p.rotation.map(a=>a*Math.PI/360),sx=Math.sin(x),cx=Math.cos(x),sy=Math.sin(y),cy=Math.cos(y),sz=Math.sin(z),cz=Math.cos(z);
  node.rotation=[sx*cy*cz+cx*sy*sz,cx*sy*cz-sx*cy*sz,cx*cy*sz+sx*sy*cz,cx*cy*cz-sx*sy*sz];
  if(p.cubes.length){
   const mesh={primitives:p.cubes.map(c=>{const g=entityCube(c,model.textureSize);return {attributes:{POSITION:attribute(g.position,"VEC3",true),NORMAL:attribute(g.normal,"VEC3"),TEXCOORD_0:attribute(g.uv,"VEC2")},material:0,mode:4};})};
   const base=[...mesh.primitives];for(const layer of layerMaterials)if(layer.parts.includes(p.name))mesh.primitives.push(...base.map(prim=>({...prim,material:layer.material})));
 node.mesh=doc.meshes.length;doc.meshes.push(mesh);
  }
  doc.nodes.push(node);names.set(p.name,i);
  if(p.parent!==undefined)(doc.nodes[names.get(p.parent)].children??=[]).push(i);else doc.scenes[0].nodes.push(i);
 }
 doc.buffers[0].byteLength=offset;
 const json=new TextEncoder().encode(JSON.stringify(doc)),pad=(json.length+3)&~3,total=28+pad+offset,out=new ArrayBuffer(total),v=new DataView(out),b=new Uint8Array(out);
 v.setUint32(0,0x46546c67,true);v.setUint32(4,2,true);v.setUint32(8,total,true);v.setUint32(12,pad,true);v.setUint32(16,0x4e4f534a,true);b.fill(32,20,20+pad);b.set(json,20);v.setUint32(20+pad,offset,true);v.setUint32(24+pad,0x004e4942,true);
 for(const c of chunks)b.set(c.bytes,28+pad+c.offset);return out;
}
async function loadEntity(buffer,rows,row,external,includeWardenLayers=false){
 const path=entityModelPathFor(row.path),match=rows.find(r=>r.path===path);
 let raw=external,source="外部モデルJSON";
 if(!raw&&match){raw=JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(await extract(buffer,match)));source="JAR/ZIP内モデルJSON";}
 if(!raw){
  const expected=javaModelForTexture(row.path),model=rows.find(r=>expected.includes(r.path));if(model){raw=javaExtractor().readModel(await extract(buffer,model));source="Javaクラス静的抽出";}
 }
 if(!raw){raw=entityPreset(row.path);source="内蔵近似モデル";}
 if(!raw)throw Error("このエンティティの形状定義がありません。対応する tokie-entity-model/1 JSON を選択してください。");
 const png=await extract(buffer,row);let warden=null;
 if(includeWardenLayers&&row.path==="assets/minecraft/textures/entity/warden/warden.png"){
  warden={tendril:png};const prefix="assets/minecraft/textures/entity/warden/warden_";
  for(const [key,suffix] of Object.entries({bio:"bioluminescent_layer",heart:"heart",spot1:"pulsating_spots_1",spot2:"pulsating_spots_2"})){
   const layer=rows.find(r=>r.path===prefix+suffix+".png");if(layer)warden[key]=await extract(buffer,layer);
  }
 }
 const glb=entityGLB(raw,png,warden),name=row.path.replace(/^assets\//,"").replaceAll("/","__").replace(/\.png$/,".glb");
 return {file:new File([glb],name,{type:"model/gltf-binary"}),png:new Blob([png],{type:"image/png"}),source,parts:raw.parts.length};
}
function entityMotionRows(buffer){return index(buffer,false,false,false,true).filter(r=>entityMotionPath.test(r.path));}
async function javaMotionRows(buffer,includeMulti=false,parts=null){
 const rows=index(buffer,false,false,false,false,true,includeMulti).filter(r=>javaAnimationPath.test(r.path)),out=[],errors=[];
 for(const row of rows){
  try{const motions=javaExtractor().readAnimations(await extract(buffer,row));
   for(const motion of motions)if(!parts||motion.tracks.every(t=>parts.includes(t.part)))out.push({path:row.path+"#"+motion.name,motion});
  }catch(err){errors.push(row.path+": "+err.message);}
 }
 if(!out.length&&errors.length)throw Error(errors.join(" / "));
 return out;
}
async function readEntityMotion(buffer,row){
 if(row?.motion)return row.motion;
 if(!row||!entityMotionPath.test(row.path)||!safePath(row.path))throw Error("モーションJSONのパスが不正です。");
 return JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(await extract(buffer,row)));
}
function open({blocked,insert,insertParticle,insertItem,allowed}){
 if(!allowed?.("ui"))throw Error("Minecraftプラグインを有効にしてください。");
 const available=row=>allowed("ui")&&(javaClassPath(row.path)||entityModelPath.test(row.path)?false:entityTexturePath.test(row.path)?allowed("entity"):blockStatePath.test(row.path)?allowed("block"):blockModelPath.test(row.path)||blockTexturePath.test(row.path)?false:itemDefPath.test(row.path)?allowed("item")&&!blockItems.has(row.path):itemJson(row.path)||itemTexturePath.test(row.path)?false:oggPath.test(row.path)?allowed("audio"):definitionPath.test(row.path)?allowed("behavior"):particlePath.test(row.path)?allowed("particle"):true);
 const dialog=document.createElement("dialog");dialog.className="codeDialog";dialog.setAttribute("aria-label","Minecraft UI Importer");
 const head=document.createElement("div");head.className="codeHead";
 const title=document.createElement("strong");title.textContent="Minecraft UI / Audio / Particle Importer";
 const close=document.createElement("button");close.textContent="閉じる";head.append(title,close);
 const body=document.createElement("div");body.className="codeBody";
 const file=document.createElement("input");file.type="file";file.accept=".jar,.zip";file.setAttribute("aria-label","Minecraft JAR / ZIP");
 const folder=document.createElement("input");folder.type="file";folder.setAttribute("webkitdirectory","");folder.multiple=true;folder.setAttribute("aria-label","Minecraft assetsフォルダ");
 const folderLabel=document.createElement("label");folderLabel.textContent="Minecraft assetsフォルダ（音源） ";folderLabel.append(folder);folderLabel.hidden=!allowed("audio");
 const indexes=document.createElement("select");indexes.setAttribute("aria-label","アセットインデックス");indexes.hidden=true;
 const filter=document.createElement("select");filter.setAttribute("aria-label","素材種類");for(const [v,t] of [["all","すべて"],["image","GUI画像"],["audio","音源（SE・BGM）"],["particle","3Dパーティクル"],["behavior","粒子定義・モーション"],["item","3Dアイテム（非ブロック）"],["block","3Dブロック（6面PNG）"],["entity","3Dエンティティ"]])if(!["audio","particle","behavior","item","block","entity"].includes(v)||allowed(v))filter.append(new Option(t,v));
 const search=document.createElement("input");search.type="search";search.placeholder="素材名で検索";search.setAttribute("aria-label","素材検索");
 const select=document.createElement("select");select.size=8;select.style.width="100%";select.setAttribute("aria-label","Minecraft素材");
 const blockOptions=document.createElement("div");blockOptions.hidden=true;
 const blockState=document.createElement("select");blockState.setAttribute("aria-label","ブロック状態");blockState.append(new Option("自動（通常状態）",""));
 const coordInputs=["X","Y","Z"].map(axis=>{const l=document.createElement("label");l.textContent=" "+axis+" ";const el=document.createElement("input");el.type="number";el.min="-30000000";el.max="30000000";el.step="1";el.value="0";el.style.width="90px";el.setAttribute("aria-label","ブロック座標 "+axis);l.append(el);blockOptions.append(l);return el;});
 blockOptions.prepend(blockState);
 const entityOptions=document.createElement("label");entityOptions.hidden=true;entityOptions.textContent="外部モデルJSON（任意・選択PNG専用） ";const entityFile=document.createElement("input");entityFile.type="file";entityFile.accept=".json";entityFile.setAttribute("aria-label","エンティティモデルJSON");entityOptions.append(entityFile);
 const preview=document.createElement("img");preview.alt="選択素材のプレビュー";preview.style.cssText="display:block;max-width:100%;max-height:25vh;object-fit:contain;image-rendering:pixelated";
 const audio=document.createElement("audio");audio.controls=true;audio.preload="metadata";audio.hidden=true;audio.style.width="100%";
 const status=document.createElement("p");status.setAttribute("role","status");status.setAttribute("aria-live","polite");
 const button=document.createElement("button");button.textContent="選択素材をタイムラインに追加";button.disabled=true;
 body.append(file,folderLabel,indexes,filter,search,select,blockOptions,entityOptions,preview,audio,button,status);dialog.append(head,body);document.body.append(dialog);
 let buffer=null,rows=[],archiveToken=0,previewToken=0,url=null,chosen=null,chosenParticle=false,chosenDefinition=null,chosenItem=null,chosenBlock=false,chosenEntity=false,blockItems=new Set(),adding=false,closed=false,local=null,missing=0;
 function clear(){previewToken++;chosen=null;chosenParticle=false;chosenDefinition=null;chosenItem=null;chosenBlock=false;chosenEntity=false;blockOptions.hidden=true;entityOptions.hidden=true;button.textContent="選択素材をタイムラインに追加";button.disabled=true;preview.removeAttribute("src");preview.hidden=true;audio.onloadedmetadata=audio.onerror=null;audio.pause();audio.removeAttribute("src");audio.load();audio.hidden=true;if(url){URL.revokeObjectURL(url);url=null;}}
 function fill(){clear();select.replaceChildren();const q=search.value.toLowerCase();for(const row of rows.filter(r=>available(r)&&r.path.includes(q)&&(filter.value==="all"||filter.value==="audio"&&oggPath.test(r.path)||filter.value==="particle"&&particlePath.test(r.path)||filter.value==="behavior"&&definitionPath.test(r.path)||filter.value==="item"&&itemDefPath.test(r.path)||filter.value==="block"&&blockStatePath.test(r.path)||filter.value==="entity"&&entityTexturePath.test(r.path)||filter.value==="image"&&pngPath.test(r.path)))){const opt=new Option(row.path.replace(/^assets\/[^/]+\/(?:textures\/gui|textures\/particle|sounds|particles|items|blockstates)\//,""),row.path);select.append(opt);}select.selectedIndex=-1;status.textContent=select.options.length+" 件の素材"+(missing?" / 未ダウンロード・不一致 "+missing+" 件":"");}
 function reset(){const token=++archiveToken;clear();buffer=null;rows=[];missing=0;select.replaceChildren();return token;}
 file.onchange=async()=>{const token=reset();local=null;folder.value="";indexes.hidden=true;indexes.replaceChildren();const f=file.files?.[0];if(!f)return;try{if(f.size>MAX_ARCHIVE)throw Error("JAR/ZIPの上限は128MiBです。");status.textContent="読み込み中…";const data=await f.arrayBuffer();if(closed||token!==archiveToken)return;rows=index(data,false,allowed("block"),allowed("entity"),false,allowed("javaEntity"),allowed("multiEntity"));const candidates=new Set(itemCandidates(rows).map(r=>r.path));blockItems=new Set(rows.filter(r=>itemDefPath.test(r.path)&&!candidates.has(r.path)).map(r=>r.path));buffer=data;fill();}catch(e){if(!closed&&token===archiveToken)status.textContent=e.message;}};
 async function loadIndex(){const token=reset(),f=local?.indexes.get(indexes.value);if(!f)return;try{status.textContent="音源一覧を読み込み中…";const data=JSON.parse(await f.text());if(closed||token!==archiveToken)return;const result=assetIndex(data,local.objects);rows=result.rows;missing=result.missing;fill();}catch(e){if(!closed&&token===archiveToken)status.textContent=e.message;}}
 folder.onchange=()=>{if(!allowed("audio"))return;reset();file.value="";local=null;indexes.hidden=true;indexes.replaceChildren();try{local=assetFolder(folder.files||[]);for(const name of [...local.indexes.keys()].sort((a,b)=>b.localeCompare(a,undefined,{numeric:true})))indexes.append(new Option(name,name));indexes.hidden=false;filter.value="audio";void loadIndex();}catch(e){status.textContent=e.message;}};
 indexes.onchange=loadIndex;search.oninput=filter.onchange=fill;
 async function chooseBlockOrMaterial(reselect=false){const previous=blockState.value;clear();const token=previewToken,row=rows.find(r=>r.path===select.value);if(!row||!available(row))return;try{if(entityTexturePath.test(row.path)){entityOptions.hidden=false;status.textContent="エンティティモデルを組み立て中…";let raw=null;const f=entityFile.files?.[0];if(f){if(f.size>65536)throw Error("モデルJSONは64KiB以内です。");raw=entityModel(JSON.parse(await f.text()));}const item=await loadEntity(buffer,rows,row,raw,allowed("wardenDynamics"));if(closed||token!==previewToken||!available(row))return;chosenItem=item.file;chosenEntity=true;url=URL.createObjectURL(item.png);preview.src=url;preview.hidden=false;button.textContent="3Dエンティティとして追加";button.disabled=false;status.textContent=row.path+" / "+item.source+" / "+item.parts+"部位 / 静止モデル（PNGアトラス表示）";return;}if(blockStatePath.test(row.path)){blockOptions.hidden=false;status.textContent="6面のPNGを解析中…";const data=JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(await extract(buffer,row)));if(closed||token!==previewToken)return;const keys=blockVariantKeys(data);blockState.replaceChildren(new Option("自動（通常状態）",""));for(const k of keys)blockState.append(new Option(k||"状態なし","s:"+k));blockState.value=reselect&&[...blockState.options].some(o=>o.value===previous)?previous:"";const coords=coordInputs.map(el=>el.value.trim()===""?NaN:Number(el.value));const item=await loadBlock(buffer,rows,row,blockState.value?blockState.value.slice(2):null,coords);if(closed||token!==previewToken||!available(row))return;chosenItem=item.file;chosenBlock=true;url=URL.createObjectURL(item.png);preview.src=url;preview.hidden=false;button.textContent="3Dブロックとして追加";button.disabled=false;status.textContent=row.path+" / 6面展開図 / "+(item.variant.key||"通常")+" / バリアント "+(item.variant.index+1)+"/"+item.variant.count+" / X"+item.variant.x+"° Y"+item.variant.y+"°";return;}if(itemDefPath.test(row.path)){status.textContent="アイテムモデルを解析中…";const item=await loadItem(buffer,rows,row);if(closed||token!==previewToken||!available(row))return;chosenItem=item.file;url=URL.createObjectURL(item.png);preview.src=url;preview.hidden=false;button.textContent="3Dアイテムとして追加";button.disabled=false;status.textContent=row.path+" / ピクセル押し出し3Dモデル";return;}if(definitionPath.test(row.path)){status.textContent="粒子定義を読み込み中…";const def=await loadDefinition(buffer,rows,row,allowed("expanded"));if(closed||token!==previewToken||!available(row))return;chosenDefinition={def,name:row.path.split("/").pop().replace(/\.json$/,"")};button.textContent="粒子定義をタイムラインに追加";button.disabled=false;status.textContent=chosenDefinition.name+" / "+def.spriteFrames.length+"枚 / "+(def.motion==="generic"?"汎用モーション":def.motion+" 近似モーション");return;}const bytes=row.file?await extractAsset(row):await extract(buffer,row);if(closed||token!==previewToken||!available(row))return;const sound=oggPath.test(row.path);chosenParticle=particlePath.test(row.path);if(chosenParticle)button.textContent="3Dパーティクルとして追加";chosen=new File([bytes],row.path.replace(/^assets\//,"").replaceAll("/","__"),{type:sound?"audio/ogg":"image/png"});url=URL.createObjectURL(chosen);status.textContent=row.path;if(sound){audio.hidden=false;audio.onloadedmetadata=()=>{if(!closed&&token===previewToken){if(Number.isFinite(audio.duration)&&audio.duration>0){button.disabled=false;status.textContent=row.path+" / "+audio.duration.toFixed(2)+" 秒";}else status.textContent="音源の長さを取得できません。";}};audio.onerror=()=>{if(!closed&&token===previewToken){button.disabled=true;status.textContent="この環境ではOGG音源を再生できません。";}};audio.src=url;}else{preview.hidden=false;preview.src=url;button.disabled=false;}}catch(e){if(!closed&&token===previewToken)status.textContent=e.message;}}
 select.onchange=()=>{entityFile.value="";chooseBlockOrMaterial(false);};entityFile.onchange=()=>chooseBlockOrMaterial(false);blockState.onchange=()=>chooseBlockOrMaterial(true);for(const el of coordInputs)el.onchange=()=>chooseBlockOrMaterial(true);
 button.onclick=async()=>{if(adding||(!chosen&&!chosenDefinition&&!chosenItem)||button.disabled)return;try{if(blocked())throw Error("現在の編集状態では追加できません。");adding=true;button.disabled=true;close.disabled=file.disabled=folder.disabled=indexes.disabled=filter.disabled=search.disabled=select.disabled=blockState.disabled=entityFile.disabled=true;for(const el of coordInputs)el.disabled=true;audio.pause();if(chosenItem){const kind=chosenEntity?"entity":chosenBlock?"block":"item";if(!allowed(kind)||!insertItem)throw Error("対応するMinecraftプラグインを有効にしてください。");await insertItem(chosenItem,kind);}else if(chosenDefinition){if(!allowed("behavior")||!insertParticle)throw Error("Minecraftプラグイン v0.4.0以上を有効にしてください。");await insertParticle(chosenDefinition.def.sprite,chosenDefinition.name,chosenDefinition.def);}else if(chosenParticle){if(!insertParticle)throw Error("本体のパーティクル対応が必要です。");const sprite=await spriteFromFile(chosen);if(blocked())throw Error("編集状態が変わりました。");await insertParticle(sprite,chosen.name);}else await insert(chosen);if(!closed)dialog.close();}catch(e){if(!closed)status.textContent=e.message;}finally{adding=false;if(!closed){button.disabled=!chosen&&!chosenDefinition&&!chosenItem;close.disabled=file.disabled=folder.disabled=indexes.disabled=filter.disabled=search.disabled=select.disabled=blockState.disabled=entityFile.disabled=false;for(const el of coordInputs)el.disabled=false;}}};
 close.onclick=()=>{if(!adding)dialog.close();};dialog.addEventListener("cancel",e=>{if(adding)e.preventDefault();});dialog.addEventListener("close",()=>{closed=true;archiveToken++;clear();buffer=null;rows=[];local=null;dialog.remove();},{once:true});
 preview.hidden=true;
 dialog.showModal();
}
return Object.freeze({index,extract,crc32,validateOgg,assetFolder,assetIndex,extractAsset,definitionTextures,motionProfile,itemCandidates,itemLayers,itemMesh,itemGLB,readGlintTexture,glintPaths,blockHash,blockVariant,blockVariantKeys,blockFacePlan,blockGeometry,blockGLB,entityPreset,entityModelPathFor,entityModel,entityCube,entityGLB,loadEntity,entityMotionRows,javaModelForTexture,javaMotionRows,readEntityMotion,open});
})();
if(typeof module!=="undefined"&&module.exports)module.exports=TokieMinecraftUI;
