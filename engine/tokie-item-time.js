/* Shared item-local clock. Timeline position/length remain timeline seconds. */
const TokieItemTime=(()=>{
"use strict";
const rate=c=>(c.playbackRate??100)/100;
const local=(c,at)=>Math.max(0,at-c.start)*rate(c);
const source=(c,at)=>(c.offset||0)+local(c,at);
function retime(c,percent,fps,maxTime,limit=Infinity){
 if(!Number.isFinite(percent)||percent<25||percent>400)throw Error("再生速度は25〜400%です。");
 const ratio=rate(c)/(percent/100),length=c.length*ratio;
 if(length<1/fps-1e-9||c.start+length>maxTime+1e-9||(c.offset||0)+length*percent/100>limit+.05)throw Error("再生速度変更後のアイテム長さが範囲外です。");
 return {playbackRate:percent,length,fadeIn:(c.fadeIn||0)*ratio,fadeOut:(c.fadeOut||0)*ratio};
}
return Object.freeze({rate,local,source,retime});
})();
if(typeof module!=="undefined"&&module.exports)module.exports=TokieItemTime;
