/* Tokie Command Language v1: parse only; never evaluate JavaScript or shell commands. */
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
 clear:["/clear","コンソールログ・出力を消去",0,0]
});
const itemCommands=new Set(["analysis","highlights","pauses","select","move","split","set","get"]);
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
 const trimmed=source.trim(),multiline=/^\/batch[ \t]*\r?\n/i.test(trimmed);
 const [head,...args]=multiline?["/batch",...trimmed.split(/\r?\n/).slice(1).map(l=>l.trim()).filter(Boolean)]:tokens(trimmed),name=head?.slice(1).toLowerCase();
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
return Object.freeze({specs,parse,resolve,number,edit,batch,suggestions,itemCommands});
})();
if(typeof module!=="undefined"&&module.exports)module.exports=TokieCommands;
