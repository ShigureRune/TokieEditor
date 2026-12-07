/* Deterministic environment particles. No dependencies. */
const EnvironmentParticles=(()=>{
"use strict";
const presets={
 snow:{count:180,speed:85,wind:18,size:5,opacity:85,turbulence:32,color:"#ffffff",seed:1},
 rain:{count:360,speed:900,wind:140,size:2,opacity:55,turbulence:12,color:"#b6d5f2",seed:1},
 dust:{count:100,speed:-14,wind:22,size:3,opacity:48,turbulence:24,color:"#f4dfb0",seed:1},
 leaves:{count:65,speed:105,wind:95,size:17,opacity:90,turbulence:80,color:"#d89739",seed:1}
};
const names={snow:"雪",rain:"雨",dust:"埃",leaves:"落ち葉"};
const limits={count:[1,800,1],speed:[-2000,2000,1],wind:[-2000,2000,1],size:[0.5,80,0.5],opacity:[0,100,1],turbulence:[0,300,1],seed:[0,4294967295,1]};
function normalize(input={},base){
 if(!input||typeof input!=="object"||Array.isArray(input))throw Error("particle は設定オブジェクトです。");
 for(const k of Object.keys(input))if(k!=="type"&&k!=="color"&&!Object.hasOwn(limits,k))throw Error("未知の粒子設定: "+k);
 const type=input.type===undefined?(base?.type??"snow"):input.type;if(typeof type!=="string"||!Object.hasOwn(presets,type))throw Error("粒子の種類が不正です。");
 const p={type,...presets[type],...(base?.type===type?base:{}),...input};
 for(const [k,[lo,hi]] of Object.entries(limits))if(typeof p[k]!=="number"||!Number.isFinite(p[k])||p[k]<lo||p[k]>hi||(["count","seed"].includes(k)&&!Number.isInteger(p[k])))throw Error(k+" は "+lo+"〜"+hi+" の範囲で指定してください。");
 if(typeof p.color!=="string"||!/^#[0-9a-f]{6}$/i.test(p.color))throw Error("color は #RRGGBB 形式です。");
 return p;
}
function random(seed,index,channel){let h=(seed^Math.imul(index+1,0x9e3779b1)^Math.imul(channel+1,0x85ebca6b))>>>0;h=Math.imul(h^(h>>>16),0x7feb352d);h=Math.imul(h^(h>>>15),0x846ca68b);return ((h^(h>>>16))>>>0)/4294967296;}
const wrap=(x,n)=>((x%n)+n)%n;
function sample(p,i,t,w,h){
 const r=k=>random(p.seed,i,k),unit=h/1080,depth=.35+.65*r(0),phase=r(1)*Math.PI*2,rate=.35+r(2)*1.4;
 const velocity=p.speed*unit*depth,wind=p.wind*unit*depth,sway=p.turbulence*unit*depth,sz=p.size*unit*(.5+depth*.8),margin=Math.max(8*unit,sz*3,p.type==="rain"?Math.abs(velocity)*.055:0);
 const x=wrap(r(3)*(w+2*margin)+wind*t+sway*Math.sin(t*rate+phase),w+2*margin)-margin;
 const y=wrap(r(4)*(h+2*margin)+velocity*t+(p.type==="dust"?sway*.45*Math.cos(t*rate+phase):0),h+2*margin)-margin;
 return {x,y,size:sz,alpha:p.opacity/100*(.35+.65*depth),angle:phase+t*(.4+r(5)*1.3)*(r(6)<.5?-1:1),dx:wind+sway*rate*Math.cos(t*rate+phase),dy:velocity,depth};
}
function draw(ctx,p,t,w,h,count=p.count){
 ctx.clearRect(0,0,w,h);ctx.save();ctx.fillStyle=p.color;ctx.strokeStyle=p.color;ctx.lineCap="round";
 for(let i=0;i<Math.min(count,p.count);i++){const q=sample(p,i,t,w,h);ctx.globalAlpha=q.alpha;
  if(p.type==="rain"){ctx.lineWidth=Math.max(.6,q.size);ctx.beginPath();ctx.moveTo(q.x,q.y);ctx.lineTo(q.x-q.dx*.045,q.y-q.dy*.045);ctx.stroke();}
  else if(p.type==="leaves"){ctx.save();ctx.translate(q.x,q.y);ctx.rotate(q.angle);ctx.scale(.35+.65*Math.abs(Math.cos(q.angle*1.4)),1);ctx.beginPath();ctx.moveTo(-q.size,0);ctx.quadraticCurveTo(0,-q.size*.85,q.size,0);ctx.quadraticCurveTo(0,q.size*.85,-q.size,0);ctx.fill();ctx.restore();}
  else{ctx.beginPath();ctx.arc(q.x,q.y,Math.max(.35,q.size*.5),0,Math.PI*2);ctx.fill();}
 }
 ctx.restore();
}
return Object.freeze({names:Object.freeze(names),limits:Object.freeze(limits),normalize,sample,draw});
})();
