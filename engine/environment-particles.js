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

const effectDefs={
 explosion:["爆発",120,24,100,"#ff9a32",360,1.2],
 fireworks:["花火",160,5,95,"#ffd978",350,2.4],
 flame:["炎",110,64,90,"#ff7020",150,1.1],
 vignette:["暗闇（ビネット）",1,65,80,"#000000",80,1],
 focusLines:["集中線",72,8,85,"#171717",72,1],
 lightning:["雷・電撃",8,5,90,"#c0e6ff",350,.6],
 shockwave:["衝撃波",3,9,85,"#ffffff",550,.8],
 sparkle:["キラキラ",50,12,90,"#fff4ad",360,2],
 stars:["星",32,24,90,"#ffe36b",300,2],
 hearts:["ハート",30,24,90,"#ff80a8",260,2],
 sweat:["汗",8,24,90,"#8cdfff",130,1.2],
 tears:["涙",18,17,90,"#91dfff",90,1.1],
 anger:["怒りマーク",4,45,100,"#f44252",90,1],
 gloom:["青ざめ線",20,5,75,"#4773ba",250,1],
 worry:["モヤモヤ",12,35,65,"#a6a0b7",160,2],
 aura:["オーラ",65,30,75,"#a5a0ff",240,1.4],
 speedLines:["スピード線",60,5,85,"#ffffff",450,.7],
 confetti:["紙吹雪",110,15,95,"#ffd065",460,3],
 crack:["ひび割れ",12,4,90,"#e7efff",650,1],
 glass:["ガラス破砕",55,32,80,"#b9e8ff",450,1.2],
 glitch:["グリッチ",35,12,70,"#5fe5ff",650,.35],
 magicCircle:["魔法陣",12,4,90,"#ad8aff",240,3],
 lightPillar:["光の柱",12,45,70,"#fff4bc",180,1.5],
 blackHole:["ブラックホール",65,8,85,"#8b75d9",270,2],
 noise:["ノイズ",260,3,45,"#ffffff",500,.2]
};
const isEffect=t=>Object.hasOwn(effectDefs,t);
for(const [type,[name,count,size,opacity,color,spread,lifetime]] of Object.entries(effectDefs)){
 names[type]=name;
 presets[type]={count,size,opacity,color,spread,lifetime,sourceX:50,sourceY:type==="flame"||type==="lightPillar"?85:50,seed:1,loop:["explosion","shockwave","glass","crack","fireworks"].includes(type)?0:1};
}
function effectLimits(type){return {count:[1,type==="vignette"?1:400,1],size:[.5,600,.5],opacity:[0,100,1],spread:[0,1500,1],lifetime:[.1,30,.1],sourceX:[0,100,1],sourceY:[0,100,1],seed:[0,4294967295,1],loop:[0,1,1]};}
function drawEffect(ctx,p,t,w,h,count){
 ctx.clearRect(0,0,w,h);
 if(count<1||p.opacity===0||(!p.loop&&t>=p.lifetime&&p.type!=="crack"))return;
 const u=p.loop?wrap(t,p.lifetime)/p.lifetime:Math.min(1,t/p.lifetime),unit=h/1080,x=w*p.sourceX/100,y=h*p.sourceY/100,R=p.spread*unit,S=p.size*unit,A=p.opacity/100,T=Math.PI*2;
 const r=(i,k)=>random(p.seed,i,k),phase=(i)=>p.loop?wrap(t/p.lifetime+r(i,0),1):u;
 const line=(x1,y1,x2,y2)=>{ctx.beginPath();ctx.moveTo(x1,y1);ctx.lineTo(x2,y2);ctx.stroke();};
 const circle=(xx,yy,rr,fill=true)=>{ctx.beginPath();ctx.arc(xx,yy,Math.max(.1,rr),0,T);fill?ctx.fill():ctx.stroke();};
 const polygon=(n,rr,inner=1)=>{ctx.beginPath();for(let j=0;j<n;j++){const a=j*T/n-Math.PI/2,k=j%2?inner:1;const xx=Math.cos(a)*rr*k,yy=Math.sin(a)*rr*k;j?ctx.lineTo(xx,yy):ctx.moveTo(xx,yy);}ctx.closePath();ctx.fill();};
 ctx.save();ctx.fillStyle=p.color;ctx.strokeStyle=p.color;ctx.lineCap="round";ctx.globalAlpha=A;
 if(p.type==="vignette"){
  const far=Math.max(Math.hypot(x,y),Math.hypot(w-x,y),Math.hypot(x,h-y),Math.hypot(w-x,h-y)),inner=far*Math.min(.95,p.size/100);
  const g=ctx.createRadialGradient(x,y,inner,x,y,Math.max(inner+.1,far));g.addColorStop(0,p.color+"00");g.addColorStop(1,p.color);ctx.fillStyle=g;ctx.fillRect(0,0,w,h);
 }else if(p.type==="blackHole"){
  ctx.fillStyle="#05040a";circle(x,y,R*.28);ctx.strokeStyle=p.color;ctx.lineWidth=Math.max(1,S*.55);ctx.globalAlpha=A*.65;circle(x,y,R*.32,false);
 }
 if(p.type==="vignette"){ctx.restore();return;}
 for(let i=0;i<count;i++){
  const a=r(i,1)*T, q=phase(i), fade=Math.max(0,Math.min(1,q*8,(1-q)*4)),d=R*Math.sqrt(r(i,2)),s=Math.max(.3,S*(.45+r(i,3))),xx=x+Math.cos(a)*d,yy=y+Math.sin(a)*d;
  ctx.save();ctx.fillStyle=p.color;ctx.strokeStyle=p.color;ctx.globalAlpha=A;ctx.lineWidth=Math.max(.5,s*.25);
  switch(p.type){
   case "explosion":{const k=1-Math.pow(1-q,2),px=x+Math.cos(a)*d*k,py=y+Math.sin(a)*d*k+R*q*q*.18;ctx.globalAlpha=A*(1-q);softDisc(ctx,px,py,s*(1+q),i%4===0?"#fff2b0":p.color,90);break;}
   case "fireworks":{
    // Stylized screen-space animation; a shared phase keeps the luminous sphere coherent.
    const z=u,angle=i*T/count+(r(i,1)-.5)*.12, radius=R*(.75+.25*r(i,2)), ease=v=>1-(1-v)**2.4;
    const point=v=>[x+Math.cos(angle)*radius*ease(v),y+Math.sin(angle)*radius*ease(v)+R*.35*v*v];
    const [px,py]=point(z),[tx,ty]=point(Math.max(0,z-.09));
    const alpha=A*Math.min(1,(1-z)*3)*(.7+.3*Math.sin(r(i,4)*T+z*22)**2);
    ctx.globalAlpha=alpha*.7;ctx.lineWidth=Math.max(.35,s*.5);line(tx,ty,px,py);
    ctx.globalAlpha=alpha*.5;softDisc(ctx,px,py,s*3,p.color,100);
    ctx.globalAlpha=alpha;ctx.fillStyle=i%5===0?"#fff8e5":p.color;circle(px,py,s*.48);
    break;
   }
   case "flame":{const px=x+(r(i,2)-.5)*R*(1-q*.6)+Math.sin(q*8+a)*R*.12,py=y-q*R*1.8;ctx.globalAlpha=A*fade;softDisc(ctx,px,py,s*(1-q*.7),i%3===0?"#ffdd72":p.color,85);break;}
   case "focusLines":case "speedLines":{const far=Math.hypot(w,h),angle=(i+r(i,1)*.75)*T/count;ctx.lineWidth=Math.max(.5,s);if(p.type==="focusLines"){const inner=Math.min(far*.95,R+(Math.min(w,h)*.18)*(r(i,2)));line(x+Math.cos(angle)*inner,y+Math.sin(angle)*inner,x+Math.cos(angle)*far,y+Math.sin(angle)*far);}else{const py=r(i,2)*h,px=wrap(r(i,3)*w-t*w*.8,w+R);line(px,py,px-R*(.3+r(i,4)),py);}break;}
   case "lightning":{ctx.globalAlpha=A*fade;ctx.lineWidth=Math.max(.6,s*.7);ctx.beginPath();ctx.moveTo(x+(r(i,2)-.5)*R,y-R*.65);for(let j=1;j<=7;j++)ctx.lineTo(x+(r(i,j+7)-.5)*R*.7,y-R*.65+j*R*.2);ctx.stroke();break;}
   case "shockwave":{const z=p.loop?wrap(q+i/count,1):Math.max(0,u-i*.08);ctx.globalAlpha=A*(1-z);ctx.lineWidth=Math.max(.5,s*(1-z));if(z>0)circle(x,y,Math.max(.1,R*z),false);break;}
   case "sparkle":case "stars":case "hearts":{ctx.translate(xx,yy-q*R*.15);ctx.globalAlpha=A*fade;ctx.rotate((r(i,4)-.5)*.6);if(p.type==="hearts"){ctx.beginPath();ctx.moveTo(0,s*.8);ctx.bezierCurveTo(-s*2,-s*.4,-s*.6,-s*1.4,0,-s*.35);ctx.bezierCurveTo(s*.6,-s*1.4,s*2,-s*.4,0,s*.8);ctx.fill();}else polygon(p.type==="stars"?10:8,s*(.6+fade*.6),p.type==="stars"?.45:.22);break;}
   case "sweat":case "tears":{ctx.translate(x+(r(i,2)-.5)*R,y+q*R);ctx.globalAlpha=A*fade;ctx.beginPath();ctx.moveTo(0,-s);ctx.bezierCurveTo(-s*.8,0,-s*.8,s,0,s);ctx.bezierCurveTo(s*.8,s,s*.8,0,0,-s);ctx.fill();break;}
   case "anger":{ctx.translate(xx,yy);ctx.scale(s,s);ctx.lineWidth=.13;for(let j=0;j<4;j++){ctx.save();ctx.rotate(j*Math.PI/2);ctx.beginPath();ctx.moveTo(-.85,-.16);ctx.quadraticCurveTo(-.2,-.2,-.16,-.85);ctx.stroke();ctx.restore();}break;}
   case "gloom":{ctx.globalAlpha=A*(.5+.5*r(i,4));const px=x+(r(i,2)-.5)*R;line(px,y-R*.5,px,y+R*r(i,4)*.35);break;}
   case "worry":{ctx.translate(xx,yy);ctx.globalAlpha=A*fade;ctx.beginPath();for(let j=0;j<=42;j++){const b=j/42*T*2,rr=s*j/42;const px=Math.cos(b)*rr,py=Math.sin(b)*rr;j?ctx.lineTo(px,py):ctx.moveTo(px,py);}ctx.stroke();break;}
   case "aura":{const px=x+Math.cos(a)*R*(.65+r(i,2)*.35),py=y+Math.sin(a)*R*(.65+r(i,2)*.35)-q*R*.45;ctx.globalAlpha=A*fade*.6;softDisc(ctx,px,py,s*(1+q),p.color,95);break;}
   case "confetti":{ctx.translate(x+(r(i,2)-.5)*R*2+Math.sin(q*8+a)*R*.1,y-R*.7+q*R*1.7);ctx.rotate(a+q*T);ctx.globalAlpha=A*fade;ctx.fillStyle=[p.color,"#ef7193","#75d6ff","#a9df75"][i%4];ctx.fillRect(-s*.5,-s*.25,s,Math.max(.5,s*.5*Math.abs(Math.cos(q*T+a))));break;}
   case "crack":{ctx.lineWidth=Math.max(.5,s*.5);ctx.beginPath();ctx.moveTo(x,y);for(let j=1;j<=5;j++){const k=j/5*R*Math.min(1,u*5),b=a+(r(i,j+7)-.5)*.32;ctx.lineTo(x+Math.cos(b)*k,y+Math.sin(b)*k);}ctx.stroke();break;}
   case "glass":{ctx.translate(x+Math.cos(a)*d*q,y+Math.sin(a)*d*q+R*q*q*.5);ctx.rotate(a+q*5);ctx.globalAlpha=A*(1-q);polygon(3,s);break;}
   case "glitch":{ctx.globalAlpha=A*(.25+r(i,4)*.75);ctx.fillStyle=i%3===0?"#ff5499":p.color;ctx.fillRect(r(i,1)*w,r(i,2)*h,Math.max(1,r(i,3)*R),Math.max(.5,s*.5));break;}
   case "magicCircle":{ctx.translate(x,y);ctx.rotate(t*.5);ctx.lineWidth=Math.max(.5,S);if(i===0){circle(0,0,R,false);circle(0,0,R*.82,false);}const b=i*T/count;ctx.beginPath();ctx.moveTo(Math.cos(b)*R*.82,Math.sin(b)*R*.82);ctx.lineTo(Math.cos(b+T/3)*R*.82,Math.sin(b+T/3)*R*.82);ctx.stroke();break;}
   case "lightPillar":{const px=x+(r(i,2)-.5)*R;const g=ctx.createLinearGradient(px,y-R*2,px,y);g.addColorStop(0,p.color+"00");g.addColorStop(1,p.color);ctx.fillStyle=g;ctx.globalAlpha=A*(.2+.6*fade);ctx.fillRect(px-s*.5,y-R*2,s,R*2);break;}
   case "blackHole":{const rad=R*(.3+.7*(1-q)),b=a+q*T*1.5;ctx.globalAlpha=A*fade;circle(x+Math.cos(b)*rad,y+Math.sin(b)*rad,s*.4);break;}
   case "noise":{const tick=Math.floor(t*12);ctx.globalAlpha=A*(.2+.8*r(i,4));ctx.fillRect(random(p.seed,i,tick*2+8)*w,random(p.seed,i,tick*2+9)*h,s,s);break;}
  }
  ctx.restore();
 }
 ctx.restore();
}

const limits={count:[1,800,1],speed:[-2000,2000,1],wind:[-2000,2000,1],size:[0.5,80,0.5],opacity:[0,100,1],turbulence:[0,300,1],seed:[0,4294967295,1]};
const extras={
 mist:{size:[1,600,1],density:[0,100,1],softness:[0,100,1]},
 smoke:{size:[1,240,1],spread:[0,1000,1],sourceX:[0,100,1],sourceY:[0,100,1],lifetime:[.2,30,.1],softness:[0,100,1]},
 petals:{spin:[-720,720,5],flutter:[0,100,1]},
 fireflies:{glow:[0,100,1],blinkHz:[0,8,.05],roam:[0,500,1]}
};
function limitsFor(type){return isEffect(type)?effectLimits(type):{...limits,...(Object.hasOwn(extras,type)?extras[type]:{})};}
const allLimits={...limits,...extras.mist,...extras.smoke,...extras.petals,...extras.fireflies,size:[.5,600,.5],loop:[0,1,1]};
function cost(type){if(isEffect(type))return ["explosion","flame","aura","vignette","lightPillar","fireworks"].includes(type)?12:4;return type==="mist"||type==="smoke"?12:type==="fireflies"?4:1;}
function normalize(input={},base){
 if(!input||typeof input!=="object"||Array.isArray(input))throw Error("particle は設定オブジェクトです。");
 const type=input.type===undefined?(base?.type??"snow"):input.type;if(typeof type!=="string"||!Object.hasOwn(presets,type))throw Error("粒子の種類が不正です。");
 const spec=limitsFor(type);
 for(const k of Object.keys(input))if(k!=="type"&&k!=="color"&&!Object.hasOwn(spec,k))throw Error("この種類では使えない粒子設定: "+k);
 const p={type,...presets[type],...(base?.type===type?base:{}),...input};
 for(const [k,[lo,hi]] of Object.entries(spec))if(typeof p[k]!=="number"||!Number.isFinite(p[k])||p[k]<lo||p[k]>hi||(["count","seed","loop"].includes(k)&&!Number.isInteger(p[k])))throw Error(k+" は "+lo+"〜"+hi+" の範囲で指定してください。");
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
 if(isEffect(p.type))return drawEffect(ctx,p,t,w,h,Math.min(count,p.count));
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
return Object.freeze({names:Object.freeze(names),limits:Object.freeze(limits),allLimits:Object.freeze(allLimits),limitsFor,cost,normalize,sample,draw,isEffect});
})();
