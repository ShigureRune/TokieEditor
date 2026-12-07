/* Deterministic environment particles. No dependencies. */
const EnvironmentParticles=(()=>{
"use strict";
const presets={
 snow:{count:180,speed:85,wind:18,size:5,opacity:85,turbulence:32,color:"#ffffff",seed:1},
 rain:{count:360,speed:900,wind:140,size:2,opacity:55,turbulence:12,color:"#b6d5f2",seed:1},
 dust:{count:100,speed:-14,wind:22,size:3,opacity:48,turbulence:24,color:"#f4dfb0",seed:1},
 leaves:{count:65,speed:105,wind:95,size:17,opacity:90,turbulence:80,color:"#d89739",seed:1},
 mist:{count:28,speed:-4,wind:38,size:310,opacity:35,turbulence:20,color:"#dce6ed",seed:1,density:65,softness:85},
 smoke:{count:55,speed:-95,wind:24,size:36,opacity:55,turbulence:30,color:"#aab1bb",seed:1,spread:140,sourceX:50,sourceY:95,lifetime:6,softness:80},
 petals:{count:70,speed:65,wind:50,size:14,opacity:90,turbulence:55,color:"#ffc1d9",seed:1,spin:95,flutter:65},
 fireflies:{count:65,speed:-8,wind:10,size:5,opacity:90,turbulence:22,color:"#e3ff88",seed:1,glow:75,blinkHz:.65,roam:90}
};
const names={snow:"雪",rain:"雨",dust:"埃",leaves:"落ち葉",mist:"霧",smoke:"煙",petals:"花びら",fireflies:"蛍"};
const limits={count:[1,800,1],speed:[-2000,2000,1],wind:[-2000,2000,1],size:[0.5,80,0.5],opacity:[0,100,1],turbulence:[0,300,1],seed:[0,4294967295,1]};
const extras={
 mist:{size:[1,600,1],density:[0,100,1],softness:[0,100,1]},
 smoke:{size:[1,240,1],spread:[0,1000,1],sourceX:[0,100,1],sourceY:[0,100,1],lifetime:[.2,30,.1],softness:[0,100,1]},
 petals:{spin:[-720,720,5],flutter:[0,100,1]},
 fireflies:{glow:[0,100,1],blinkHz:[0,8,.05],roam:[0,500,1]}
};
function limitsFor(type){return {...limits,...(Object.hasOwn(extras,type)?extras[type]:{})};}
const allLimits={...limits,...extras.mist,...extras.smoke,...extras.petals,...extras.fireflies,size:[.5,600,.5]};
function cost(type){return type==="mist"||type==="smoke"?12:type==="fireflies"?4:1;}
function normalize(input={},base){
 if(!input||typeof input!=="object"||Array.isArray(input))throw Error("particle は設定オブジェクトです。");
 const type=input.type===undefined?(base?.type??"snow"):input.type;if(typeof type!=="string"||!Object.hasOwn(presets,type))throw Error("粒子の種類が不正です。");
 const spec=limitsFor(type);
 for(const k of Object.keys(input))if(k!=="type"&&k!=="color"&&!Object.hasOwn(spec,k))throw Error("この種類では使えない粒子設定: "+k);
 const p={type,...presets[type],...(base?.type===type?base:{}),...input};
 for(const [k,[lo,hi]] of Object.entries(spec))if(typeof p[k]!=="number"||!Number.isFinite(p[k])||p[k]<lo||p[k]>hi||(["count","seed"].includes(k)&&!Number.isInteger(p[k])))throw Error(k+" は "+lo+"〜"+hi+" の範囲で指定してください。");
 if(typeof p.color!=="string"||!/^#[0-9a-f]{6}$/i.test(p.color))throw Error("color は #RRGGBB 形式です。");
 return p;
}
function random(seed,index,channel){let h=(seed^Math.imul(index+1,0x9e3779b1)^Math.imul(channel+1,0x85ebca6b))>>>0;h=Math.imul(h^(h>>>16),0x7feb352d);h=Math.imul(h^(h>>>15),0x846ca68b);return ((h^(h>>>16))>>>0)/4294967296;}
const wrap=(x,n)=>((x%n)+n)%n;
function sample(p,i,t,w,h){
 const r=k=>random(p.seed,i,k),unit=h/1080,depth=.35+.65*r(0),phase=r(1)*Math.PI*2,rate=.35+r(2)*1.4;
 const velocity=p.speed*unit*depth,wind=p.wind*unit*depth,sway=p.turbulence*unit*depth,sz=p.size*unit*(.5+depth*.8),margin=Math.max(8*unit,sz*3,p.type==="rain"?Math.abs(velocity)*.055:0);
 if(p.type==="smoke"){
  const age=wrap(t+r(3)*p.lifetime,p.lifetime),u=age/p.lifetime,spread=p.spread*unit;
  const fade=Math.min(1,u*12,(1-u)*3);
  return {x:w*p.sourceX/100+wind*age+(r(4)*2-1)*spread*u+sway*Math.sin(age*rate+phase)*u,y:h*p.sourceY/100+velocity*age+(r(5)*2-1)*spread*.18*u,size:sz*(.5+2.6*u),alpha:p.opacity/100*depth*fade*(1-.65*u),angle:phase,dx:wind,dy:velocity,depth};
 }
 const x=wrap(r(3)*(w+2*margin)+wind*t+sway*Math.sin(t*rate+phase),w+2*margin)-margin;
 const y=wrap(r(4)*(h+2*margin)+velocity*t+(p.type==="dust"?sway*.45*Math.cos(t*rate+phase):0),h+2*margin)-margin;
 const q={x,y,size:sz,alpha:p.opacity/100*(.35+.65*depth),angle:phase+t*(.4+r(5)*1.3)*(r(6)<.5?-1:1),dx:wind+sway*rate*Math.cos(t*rate+phase),dy:velocity,depth};
 if(p.type==="mist"){q.alpha*=p.density/100;q.size=sz*(.85+.5*r(7));}
 if(p.type==="petals"){q.angle=phase+t*p.spin*Math.PI/180*(.5+r(5))*(r(6)<.5?-1:1);q.x=wrap(x+Math.sin(t*rate*1.8+phase)*p.flutter*unit*.65+margin,w+2*margin)-margin;q.fold=.2+.8*Math.abs(Math.cos(q.angle*1.3));}
 if(p.type==="fireflies"){const roam=p.roam*unit*depth;q.x=wrap(x+roam*Math.sin(t*rate*.6+phase)+margin,w+2*margin)-margin;q.y=wrap(y+roam*.7*Math.sin(t*rate*.42+phase*2)+margin,h+2*margin)-margin;const pulse=p.blinkHz===0?1:.12+.88*Math.pow(.5+.5*Math.sin(t*p.blinkHz*2*Math.PI*(.65+r(7)*.7)+phase),2.5);q.alpha*=pulse;}
 return q;
}
function softDisc(ctx,x,y,r,color,softness){
 if(r<=0)return;
 const gradient=ctx.createRadialGradient(x,y,0,x,y,r),inner=Math.min(.96,1-softness/100);
 gradient.addColorStop(0,color);if(inner>0)gradient.addColorStop(inner,color);
 gradient.addColorStop(1,color+"00");ctx.fillStyle=gradient;ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2);ctx.fill();
}
function draw(ctx,p,t,w,h,count=p.count){
 ctx.clearRect(0,0,w,h);ctx.save();ctx.fillStyle=p.color;ctx.strokeStyle=p.color;ctx.lineCap="round";
 for(let i=0;i<Math.min(count,p.count);i++){const q=sample(p,i,t,w,h);ctx.globalAlpha=q.alpha;
  if(p.type==="rain"){ctx.lineWidth=Math.max(.6,q.size);ctx.beginPath();ctx.moveTo(q.x,q.y);ctx.lineTo(q.x-q.dx*.045,q.y-q.dy*.045);ctx.stroke();}
  else if(p.type==="mist"){ctx.save();ctx.translate(q.x,q.y);ctx.scale(1.8,.68);softDisc(ctx,0,0,q.size,p.color,p.softness);ctx.restore();}
  else if(p.type==="smoke"){softDisc(ctx,q.x,q.y,q.size,p.color,p.softness);}
  else if(p.type==="fireflies"){if(p.glow>0){ctx.globalAlpha=q.alpha*p.glow/100*.65;softDisc(ctx,q.x,q.y,q.size*(1.5+p.glow/18),p.color,100);}ctx.globalAlpha=q.alpha;ctx.fillStyle=p.color;ctx.beginPath();ctx.arc(q.x,q.y,Math.max(.4,q.size*.5),0,Math.PI*2);ctx.fill();}
  else if(p.type==="petals"){ctx.save();ctx.translate(q.x,q.y);ctx.rotate(q.angle);ctx.scale(q.fold,1);ctx.beginPath();ctx.moveTo(0,q.size*.8);ctx.bezierCurveTo(-q.size*.95,-q.size*.25,-q.size*.65,-q.size,q.size*.1,-q.size*.65);ctx.bezierCurveTo(q.size*.75,-q.size,q.size*.9,-q.size*.25,0,q.size*.8);ctx.fill();ctx.restore();}
  else if(p.type==="leaves"){ctx.save();ctx.translate(q.x,q.y);ctx.rotate(q.angle);ctx.scale(.35+.65*Math.abs(Math.cos(q.angle*1.4)),1);ctx.beginPath();ctx.moveTo(-q.size,0);ctx.quadraticCurveTo(0,-q.size*.85,q.size,0);ctx.quadraticCurveTo(0,q.size*.85,-q.size,0);ctx.fill();ctx.restore();}
  else{ctx.beginPath();ctx.arc(q.x,q.y,Math.max(.35,q.size*.5),0,Math.PI*2);ctx.fill();}
 }
 ctx.restore();
}
return Object.freeze({names:Object.freeze(names),limits:Object.freeze(limits),allLimits:Object.freeze(allLimits),limitsFor,cost,normalize,sample,draw});
})();
