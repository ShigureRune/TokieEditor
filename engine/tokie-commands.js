/* Tokie Command Language v2: parse only; never evaluate JavaScript or shell commands. */
const TokieCommands=(()=>{
"use strict";
const specs=Object.freeze({
 help:["/help [command]","コマンド一覧・使用方法",0,1],
 items:["/items","現在のアイテム一覧とID",0,0],
 analysis:["/analysis <item>","素材全体のAI相談用解析（動画・音声）",1,1],
 highlights:["/highlights <item>","選択区間の見どころ検索",1,1],
 pauses:["/pauses <item>","選択区間の余韻検索",1,1],
 select:["/select <item>","アイテムを選択",1,1],
 move:["/move <item> <seconds> <layer>","開始時刻・レイヤー変更",3,3],
 split:["/split <item> <seconds>","指定時刻で分割（通常分割・履歴対象外）",2,2],
 set:["/set <item> <property> <value>","アイテムの設定変更",3,3],
 seek:["/seek <seconds>","再生位置変更",1,1],
 resolution:["/resolution <width> <height>","画面サイズ変更（確認画面）",2,2],
 undo:["/undo","直前の一括編集を取り消す",0,0],
 redo:["/redo","一括編集をやり直す",0,0],
 save:["/save","プロジェクト保存（名前入力）",0,0],
 get:["/get <item>","アイテム設定をJSON出力",1,1],
 project:["/project","プロジェクト情報をJSON出力",0,0],
 timeline:["/timeline","現在のタイムラインをJSON出力",0,0],
 history:["/history","今回のコマンド履歴",0,0],
 batch:["/batch <quoted commands...>","move/setを一括編集（最大100件）",1,100],
 export:["/export analysis","最新の解析結果をJSON出力",1,1],
 clear:["/clear","コンソールログ・出力を消去",0,0],
 inspect:["/inspect","現在のシーンの編集診断（読み取り専用）",0,0],
 find:["/find <kind|all> [keyword]","種類と名前・字幕・素材名による検索",1,2],
 setkind:["/setkind <kind> <property> <value>","同じ種類のアイテムを一括変更（最大100件）",3,3],
 preview:["/preview <quoted commands...>","move/setの変更予定を検証してJSON表示",1,100],
 previewjson:["/previewjson <quoted JSON>","JSON編集の変更予定を検証して表示",1,1],
 plugin:["/plugin <list|show|enable|disable|remove|preview|run> [id]","登録済みプラグインを管理・実行",1,2],
 plugininstall:["/plugininstall <quoted JSON>","JSONプラグインを登録（初期状態は無効）",1,1],
 camera:["/camera <preview|bake> <x> <y> <z> <roll>","静的なカメラ逆変換の確認・焼き込み",5,5],
 light:["/light <item> <property> <value>","光源の基本設定を変更",3,3],
 lightkey:["/lightkey <item> <property> <local-seconds> <value> [linear|smooth|hold]","光源キーを追加・更新（アイテム内秒）",4,5],
 lightclear:["/lightclear <item> <property> <local-seconds>","光源キーを削除",3,3],
 material:["/material <item> <property|preset|clear> <value>","素材の材質設定",3,3],
 duplicate:["/duplicate <item>","同じレイヤーの直後にアイテムを複製",1,1],
 delete:["/delete <item>","確認してアイテムを削除（通常履歴・リップルなし）",1,1]
});
const itemCommands=new Set(["analysis","highlights","pauses","select","duplicate","delete","move","split","set","get","light","lightkey","lightclear","material"]);
const props=["x","y","z","scale","opacity","rotation","rotationX","rotationY","fontSize","color","font","bold","italic","underline","strike","wrap","maxWidth","strokeWidth","strokeColor","lineHeight","letterSpacing","align","basePoint"];
const fields=["start","length","layer","offset","fadeIn","fadeOut","visible","volume","text","name"];
const strings=new Set(["color","font","strokeColor","align","basePoint","text","name"]);
const bools=new Set(["bold","italic","underline","strike","wrap","visible"]);
function tokens(source){
 const out=[];let i=0;
 while(i<source.length){
  if(/\s/.test(source[i])){i++;continue;}
  if(source[i]==='"'){
   const start=i++;let closed=false;
   while(i<source.length){if(source[i]==="\\"){i+=2;continue;}if(source[i++]==='"'){closed=true;break;}}
   if(!closed)throw Error("引用符を閉じてください。");
   out.push(JSON.parse(source.slice(start,i)));
   if(i<source.length&&!/\s/.test(source[i]))throw Error("引数は空白で区切ってください。");
  }else{const start=i;while(i<source.length&&!/\s/.test(source[i]))i++;out.push(source.slice(start,i));}
 }
 return out;
}
function number(v,min,max,integer=false){
 if(!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(v))throw Error("数値を指定してください。");
 const n=Number(v);if(!Number.isFinite(n)||n<min||n>max||(integer&&!Number.isInteger(n)))throw Error("数値の範囲を確認してください（"+min+"〜"+max+"）。");return n;
}
function parse(source){
 if(typeof source!=="string"||source.length>1000000)throw Error("コマンドが長すぎます。");
 const trimmed=source.trim(),multiline=trimmed.match(/^\/(batch|preview|previewjson|plugininstall)[ \t]*\r?\n/i);
 const [head,...args]=multiline?[("/"+multiline[1].toLowerCase()),...(["previewjson","plugininstall"].includes(multiline[1].toLowerCase())?[trimmed.slice(multiline[0].length)]:trimmed.split(/\r?\n/).slice(1).map(l=>l.trim()).filter(Boolean))]:tokens(trimmed),name=head?.slice(1).toLowerCase();
 if(!head?.startsWith("/")||!Object.hasOwn(specs,name))throw Error("不明なコマンドです。/help を確認してください。");
 const [usage,,min,max]=specs[name];if(args.length<min||args.length>max)throw Error("使い方: "+usage);
 return {name,args};
}
const names=c=>[c.name,c.text,c.assetName].filter(v=>typeof v==="string"&&v).flatMap(v=>[v,v.replace(/\.[^.]+$/,"")]).flatMap(v=>[v,"Item_"+v]);
function resolve(ref,items,selected){
 if(ref==="@s"){const c=items.find(x=>x.id===selected);if(!c)throw Error("アイテムが選択されていません。");return c;}
 if(/^#\d+$/.test(ref)){const c=items.find(x=>String(x.id)===ref.slice(1));if(!c)throw Error("IDが見つかりません: "+ref);return c;}

 const matches=items.filter(c=>names(c).includes(ref));if(matches.length!==1)throw Error(matches.length?"名前が重複しています。IDを指定: "+matches.map(c=>"#"+c.id).join(", "):"アイテムが見つかりません: "+ref);return matches[0];
}
function edit(name,args,id,maxTime){
 let set;
 if(name==="move")set={start:number(args[1],0,maxTime),layer:number(args[2],0,511,true)};
 else if(name==="set"){
  const k=args[1],v=args[2];if(!props.includes(k)&&!fields.includes(k))throw Error("未対応の設定: "+k);
  let value;if(strings.has(k))value=v;else if(bools.has(k)){if(v!=="true"&&v!=="false")throw Error("true / false を指定してください。");value=v==="true";}else value=number(v,-Number.MAX_SAFE_INTEGER,Number.MAX_SAFE_INTEGER);
  set=props.includes(k)?{props:{[k]:value}}:{[k]:value};
 }else throw Error("編集コマンドではありません。");
 return JSON.stringify([{match:{id},set}]);
}
function batch(args,items,selected,maxTime){
 if(!Array.isArray(args)||args.length<1||args.length>100)throw Error("一括編集は1〜100件です。");
 const commands=args.flatMap((line,i)=>{try{const cmd=parse(line);if(!["move","set"].includes(cmd.name))throw Error("batchはmove/setのみ対応します。");const item=resolve(cmd.args[0],items,selected);return JSON.parse(edit(cmd.name,cmd.args,item.id,maxTime));}catch(e){throw Error((i+1)+"行目: "+e.message);}});
 return JSON.stringify(commands);
}
const kinds=["video","audio","image","text","psd","particle","unsupported","light"];
function findItems(items,kind,keyword=""){
 if(kind!=="all"&&!kinds.includes(kind))throw Error("未対応の種類: "+kind);
 const q=keyword.toLocaleLowerCase("ja");return items.filter(c=>(kind==="all"||c.kind===kind)&&(!q||[c.name,c.text,c.assetName].some(v=>String(v??"").toLocaleLowerCase("ja").includes(q))));
}
function setKind(args,items,maxTime){
 const [kind,key,value]=args;if(!kinds.includes(kind)||["unsupported","light"].includes(kind))throw Error("編集可能な種類を指定してください。");
 const found=findItems(items,kind);if(!found.length||found.length>100)throw Error("対象は1〜100件にしてください。");
 return JSON.stringify(found.flatMap(c=>JSON.parse(edit("set",["#"+c.id,key,value],c.id,maxTime))));
}
function inspect(items){
 const counts=Object.fromEntries(kinds.map(k=>[k,0])),missing=[],locked=[];
 let end=0;
 for(const c of items){if(Object.hasOwn(counts,c.kind))counts[c.kind]++;if(["video","audio","image","psd"].includes(c.kind)&&!c.linked)missing.push(c.id);if(c.locked)locked.push(c.id);end=Math.max(end,c.start+c.length);}
 return {itemCount:items.length,counts,duration:end,missingMediaCount:missing.length,missingMediaIds:missing.slice(0,100),lockedCount:locked.length,lockedIds:locked.slice(0,100),idsTruncated:missing.length>100||locked.length>100};
}
function previewPlan(plan,read){
 const keys=["start","length","layer","offset","fadeIn","fadeOut","visible","volume","pan","muted","name","text","props","workspaceAnimation","workspaceEffects","psdLayers","particle","screenItem","material","light","cameraItem","compression","lookAt"];
 const changes=plan.plans.slice(0,100).map(([before,after])=>{
  const a=read(before),b=read(after),diff={};
  for(const k of keys){if(JSON.stringify(a[k])!==JSON.stringify(b[k]))diff[k]={before:a[k]??null,after:b[k]??null};}
  return {id:before.id,changes:diff};
 });
 const additions=plan.additions.slice(0,100).map(c=>({kind:c.kind||"text",text:c.text,start:c.start,length:c.length,layer:c.layer,props:c.props,particle:c.particle,...(c.material?{material:c.material}:{}),...(c.light?{light:c.light}:{}),...(c.cameraItem?{cameraItem:c.cameraItem}:{}),...(c.compression?{compression:c.compression}:{}),...(c.lookAt?{lookAt:c.lookAt}:{}),...(c.model?{model:c.model}:{}),...(c.screenItem?{screenItem:c.screenItem}:{})}));
 return {schema:"tokie-edit-preview/1",applied:false,editCount:plan.plans.length,addCount:plan.additions.length,overlaps:plan.overlaps,maxLayer:plan.maxLayer,changes,additions,truncated:plan.plans.length>100||plan.additions.length>100};
}
function suggestions(source,items){
 if(typeof source!=="string"||!source.startsWith("/")||source.includes("\n"))return [];
 const m=source.match(/^\/([a-z]*)$/i);
 if(m)return Object.keys(specs).filter(k=>k.startsWith(m[1].toLowerCase())).map(k=>({value:"/"+k+" ",label:"/"+k,detail:specs[k][1]})).slice(0,12);
 const target=source.match(/^\/([a-z]+)\s+([^\s]*)$/i);
 if(target&&itemCommands.has(target[1].toLowerCase())){
  const q=target[2].toLowerCase();return [{id:"@s",name:"選択中"},...items.map(c=>({id:"#"+c.id,name:String(c.name||c.text||c.assetName||c.kind||"アイテム"),aliases:names(c)}))].filter(c=>(c.id+" "+c.name+" "+(c.aliases||[]).join(" ")).toLowerCase().includes(q)).slice(0,12).map(c=>({value:"/"+target[1]+" "+c.id+" ",label:c.id,detail:c.name}));
 }
 const prop=source.match(/^\/set\s+(#[0-9]+|@s)\s+([^\s]*)$/i);
 if(prop)return [...fields,...props].filter(k=>k.toLowerCase().startsWith(prop[2].toLowerCase())).slice(0,12).map(k=>({value:"/set "+prop[1]+" "+k+" ",label:k,detail:"設定項目"}));
 return [];
}
return Object.freeze({specs,parse,resolve,number,edit,batch,suggestions,itemCommands,findItems,setKind,inspect,previewPlan});
})();
if(typeof module!=="undefined"&&module.exports)module.exports=TokieCommands;
