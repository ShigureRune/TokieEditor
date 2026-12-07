/* Deterministic commentary subtitle animation. No audio inference or DOM dependency. */
const SubtitleEffects=(()=>{
"use strict";
const groups=[
 ["笑い",[["tremble","プルプル"],["rattle","ガクガク"],["wave","波打ち"],["hop","跳ねる"],["multiply","笑い文字増殖"],["wilt","しなびる"]]],
 ["ツッコミ",[["impact","ドンッ"],["smear","瞬間ブレ"],["fracture","文字割れ風"],["redPulse","赤フラッシュ"],["squash","圧縮→解放"]]],
 ["驚き",[["startle","ビクッ"],["flip","反転ポップ"],["spot","スポット表示"],["aftershake","余韻揺れ"]]],
 ["恐怖・緊張",[["fearShake","小刻み震え"],["creep","徐々に拡大"],["haze","にじみ"],["flicker","点滅消失"],["sink","低位置沈み"]]],
 ["小声",[["softIn","ふわっと表示"],["small","小さめ固定"],["sway","ゆらゆら"],["fadeTail","フェード尾"]]],
 ["虚無",[["still","無振動固定"],["mono","白黒化"],["slowType","遅い文字登場"],["drain","スーッと消える"]]],
 ["困惑",[["bend","ぐにゃ"],["float","もやもや浮遊"],["ellipsis","省略点演出"],["spacing","文字間ゆらぎ"]]],
 ["喜び",[["glint","キラッ"],["bounce","バウンド"],["rainbow","虹色シフト"],["confetti","紙吹雪連動"]]]
];
const names=Object.fromEntries(groups.flatMap(([,items])=>items));
const emotions={
 laugh:["笑い",["tremble","wave"],80,"character"],
 big_laugh:["爆笑",["rattle","hop","multiply"],120,"character"],
 tsukkomi:["ツッコミ",["impact","smear","bold"],100,"line"],
 scream:["絶叫",["impact","redPulse","fracture"],120,"character"],
 whisper:["ひそひそ",["small","softIn","whisperAlpha"],70,"line"],
 fear:["恐怖",["fearShake","haze"],85,"character"],
 void:["虚無",["still","mono","drain"],100,"line"],
 surprise:["驚き",["startle","aftershake"],100,"line"],
 confusion:["困惑",["bend","float","ellipsis"],85,"character"],
 happy:["喜び",["bounce","glint","confetti"],100,"character"]
};
const tags=Object.fromEntries(Object.entries(emotions).map(([k,v])=>[k,v[0]]));
const charModes=new Set(["wave","multiply","fracture","slowType","ellipsis","rainbow","spacing","tremble","rattle","fearShake","bend"]);
const own=(o,k)=>Object.prototype.hasOwnProperty.call(o,k),clamp=(v,a=0,b=1)=>Math.min(b,Math.max(a,v)),ease=v=>{v=clamp(v);return v*v*(3-2*v);};
function defaults(id){
 if(own(emotions,id)){const e=emotions[id];return {preset:id,strength:e[2],speed:1,unit:e[3],seed:1};}
 if(!own(names,id))throw Error("字幕プリセットが不正です。");
 return {preset:id,strength:100,speed:1,unit:charModes.has(id)?"character":"line",seed:1};
}
function normalize(v){
 if(!v||typeof v!=="object"||Array.isArray(v)||Object.keys(v).some(k=>!["preset","strength","speed","unit","seed"].includes(k)))throw Error("字幕エフェクト設定が不正です。");
 const p={...defaults(v.preset),...v};
 for(const [k,a,b] of [["strength",0,200],["speed",.1,4],["seed",0,4294967295]])if(typeof p[k]!=="number"||!Number.isFinite(p[k])||p[k]<a||p[k]>b)throw Error("字幕エフェクト "+k+" が範囲外です。");
 if(!Number.isInteger(p.seed)||!["character","line"].includes(p.unit))throw Error("字幕エフェクトの単位・シードが不正です。");
 return p;
}
function split(text){
 if(typeof Intl!=="undefined"&&typeof Intl.Segmenter==="function")return Array.from(new Intl.Segmenter("ja",{granularity:"grapheme"}).segment(text),x=>x.segment);
 return Array.from(text);
}
function effects(p){return own(emotions,p.preset)?emotions[p.preset][1]:[p.preset];}
function activeParts(p,text){
 // Reveal uses graphemes even with line motion, preserving the original caption.
 return effects(p).some(k=>["multiply","slowType","ellipsis"].includes(k))||p.unit==="character";
}
function hash(seed,i){let x=(seed^Math.imul(i+1,0x9e3779b9))>>>0;x=Math.imul(x^(x>>>16),0x85ebca6b);return ((x^(x>>>13))>>>0)/4294967296;}
function sample(p,time,duration,index,total,glyph="",text=""){
 const a=p.strength/100,t=Math.max(0,time)*p.speed,len=Math.max(.001,duration)*p.speed,u=clamp(t/len),q=2*Math.PI,phase=p.unit==="character"?index*.57:0,r=hash(p.seed,index),s=(hz,offset=0)=>Math.sin(q*hz*t+phase+offset),dec=(d)=>Math.exp(-t*d),out={x:0,y:0,sx:1,sy:1,rotation:0,ry:0,skew:0,opacity:1,blur:0,gray:0,space:0,shadow:"none",hue:null,bold:false,clip:"none"};
 if(a===0)return out;
 for(const id of effects(p)){
  switch(id){
   case "tremble":out.x+=.045*a*s(9,r);out.y+=.035*a*s(11,r);break;
   case "rattle":out.x+=.13*a*s(7,r);out.y+=.10*a*s(9,r);out.rotation+=5*a*s(6);break;
   case "wave":out.y+=.14*a*s(2);out.rotation+=4*a*s(2,.6);break;
   case "hop":out.y-=.22*a*Math.abs(s(3));break;
   case "multiply":{const repeated=/^[wｗ𒉼]+$/u.test(glyph);if(repeated||!/[wｗ𒉼]/u.test(text))out.opacity*=clamp((u*1.6-index/Math.max(1,total))*12);break;}
   case "wilt":out.sy*=1-.38*a*ease(u);out.sx*=1+.12*a*ease(u);out.rotation+=9*a*ease(u)*Math.sin(index+1);break;
   case "impact":{const k=dec(9);out.sx*=1+.48*a*k;out.sy*=1+.48*a*k;break;}
   case "smear":out.x+=.22*a*s(12)*dec(10);out.shadow=t<.3?"0.10em 0 rgba(255,255,255,.35),-0.10em 0 rgba(255,255,255,.25)":"none";break;
   case "fracture":{const k=ease(u);out.x+=(r-.5)*.26*a*k;out.y+=(r-.3)*.3*a*k;out.rotation+=(r-.5)*24*a*k;out.shadow="0.025em 0 #24242b,-0.025em 0 #fff";if(p.unit==="character"&&k>.3)out.clip="polygon(0 0,100% 0,100% 46%,45% 52%,100% 59%,100% 100%,0 100%,0 59%,39% 51%,0 46%)";break;}
   case "redPulse":out.shadow=t<.45?"0 0 "+(.18*a*dec(3)).toFixed(3)+"em #ff3535,0 0 .03em #ff3535":"none";break;
   case "squash":{const k=Math.sin(Math.min(1,t/.42)*Math.PI*2)*dec(5);out.sx*=1-.28*a*k;out.sy*=1+.22*a*k;break;}
   case "startle":out.y-=.38*a*Math.sin(Math.min(1,t/.3)*Math.PI);break;
   case "flip":out.ry+=180*a*(1-ease(t/.42));break;
   case "spot":out.shadow="0 0 "+(.35*a*dec(2)).toFixed(3)+"em #fff1a3";break;
   case "aftershake":out.x+=.11*a*s(7)*dec(3);out.rotation+=3*a*s(5)*dec(3);break;
   case "fearShake":out.x+=.027*a*s(13,r);out.y+=.022*a*s(15,r);break;
   case "creep":out.sx*=1+.28*a*u;out.sy*=1+.28*a*u;break;
   case "haze":out.blur+=.045*a*(.5+.5*s(.8));break;
   case "flicker":out.opacity*=1-.45*a*(.5+.5*s(1.2,r));break;
   case "sink":out.y+=.45*a*ease(u);out.opacity*=1-.2*a*u;break;
   case "softIn":out.opacity*=1-clamp(a)*(1-ease(t/.45));out.y+=.12*a*(1-ease(t/.45));break;
   case "small":out.sx*=1-.25*a;out.sy*=1-.25*a;break;
   case "sway":out.x+=.07*a*s(.7);out.rotation+=2*a*s(.7);break;
   case "fadeTail":out.opacity*=1-clamp(a)*ease((u-.65)/.35);if(u>.65)out.shadow="0 .08em .14em rgba(255,255,255,.3)";break;
   case "still":break;
   case "mono":out.gray=clamp(a);break;
   case "slowType":out.opacity*=1-clamp(a)*(1-clamp((u*1.3-index/Math.max(1,total))*10));break;
   case "drain":out.opacity*=1-clamp(a)*ease((u-.45)/.55);break;
   case "bend":out.skew+=12*a*s(1.4);out.rotation+=5*a*s(1.1);break;
   case "float":out.y+=.13*a*s(.55);out.x+=.09*a*s(.37);break;
   case "ellipsis":if(/^[.…・。]+$/u.test(glyph))out.opacity*=clamp((u*1.5-index/Math.max(1,total))*10);break;
   case "spacing":out.space+=.10*a*(.5+.5*s(1.1));break;
   case "glint":out.shadow="0 0 "+(.25*a*Math.max(0,s(.9))).toFixed(3)+"em #fff0a4";break;
   case "bounce":out.y-=.34*a*Math.abs(s(3))*dec(3);out.sy*=1-.14*a*s(3)*dec(3);break;
   case "rainbow":out.hue=(t*100+index*27)%360;break;
   case "confetti":break;
   case "bold":out.bold=true;break;
   case "whisperAlpha":out.opacity*=1-.3*clamp(a);break;
  }
 }
 out.opacity=clamp(out.opacity);out.sx=clamp(out.sx,.15,4);out.sy=clamp(out.sy,.15,4);return out;
}
function confetti(p,time){
 if(!effects(p).includes("confetti")||p.strength===0)return [];
 const t=Math.max(0,time)*p.speed,a=p.strength/100;if(t>1.25)return [];
 return Array.from({length:16},(_,i)=>{const r=hash(p.seed,i),ang=i*2.39996;return {x:Math.cos(ang)*(1+t*3)*(.5+r)*a,y:(Math.sin(ang)*(1+t*3)+t*t*2)*a,rotation:i*37+t*180,opacity:clamp(1-t/1.25),color:["#ffce55","#ff83a7","#79d9ff","#adf28b"][i%4]};});
}
return Object.freeze({groups,names,tags,defaults,normalize,split,effects,activeParts,sample,confetti});
})();
if(typeof module!=="undefined"&&module.exports)module.exports=SubtitleEffects;
