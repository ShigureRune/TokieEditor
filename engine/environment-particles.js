/* Deterministic environment particles. No dependencies. */
const EnvironmentParticles=(()=>{
"use strict";
const presets={
 fog:{"fogDensity":100,"color":"#aab5c5","fogVolume":1,"fogX":0,"fogY":0,"fogZ":500,"fogWidth":4000,"fogHeight":2400,"fogDepth":2000,"fogNoise":85,"fogNoiseScale":400,"fogEdge":15,"fogSeed":1,"fogWindX":0,"fogWindY":0,"fogWindZ":0,"fogQuality":2},
 snow:{count:180,speed:85,wind:18,size:5,opacity:85,turbulence:32,color:"#ffffff",seed:1},
 rain:{count:360,speed:900,wind:140,size:2,opacity:55,turbulence:12,color:"#b6d5f2",seed:1},
 dust:{count:100,speed:-14,wind:22,size:3,opacity:48,turbulence:24,color:"#f4dfb0",seed:1},
 leaves:{count:65,speed:105,wind:95,size:17,opacity:90,turbulence:80,color:"#d89739",seed:1},
 mist:{count:28,speed:-4,wind:38,size:310,opacity:35,turbulence:20,color:"#dce6ed",seed:1,density:65,softness:85},
 smoke:{count:55,speed:-95,wind:24,size:36,opacity:55,turbulence:30,color:"#aab1bb",seed:1,spread:140,sourceX:50,sourceY:95,lifetime:6,softness:80},
 petals:{count:70,speed:65,wind:50,size:14,opacity:90,turbulence:55,color:"#ffc1d9",seed:1,spin:95,flutter:65},
 fireflies:{count:65,speed:-8,wind:10,size:5,opacity:90,turbulence:22,color:"#e3ff88",seed:1,glow:75,blinkHz:.65,roam:90}
};
const names={snow:"雪",rain:"雨",dust:"埃",leaves:"落ち葉",mist:"霧（粒子）",fog:"霧（フォグ）",smoke:"煙",petals:"花びら",fireflies:"蛍"};

const effectDefs={
 explosion:["爆発",120,24,100,"#ff9a32",360,1.2],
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
 noise:["ノイズ",260,3,45,"#ffffff",500,.2],
 shatter3d:["3D破砕・爆散",96,34,90,"#b9e8ff",470,2],
 shatterFlutter:["3D破砕・落ち葉",80,37,90,"#e3c99f",340,4],
 shatterWind:["3D破砕・風に流される",100,30,90,"#d7edff",480,3],
 shatterCrumble:["3D破砕・下から崩壊",120,31,95,"#c5c1b8",360,3],
 shatterLight:["旧互換・破砕から光粒子化",120,27,95,"#b6eaff",380,3],
 shatterVortex:["3D破砕・渦に吸い込まれる",90,33,90,"#c9afff",440,3],
 shatterRebuild:["3D破砕・再集合",96,34,95,"#b9e8ff",430,4],
 shatterAsh:["旧互換・破砕から灰化",130,25,85,"#a9a5a4",350,3],
 shatterPeel:["3D破砕・層状剥離",75,42,90,"#d4e8ff",400,3],
 shatterBounce:["3D破砕・跳ね返り",90,34,95,"#e5e9ed",400,3],
 dissolveLight:["光粒子化",240,4,95,"#b6eaff",380,3],
 dissolveAsh:["灰化",300,3,85,"#a9a5a4",260,3],
 dissolveSand:["砂化",320,3,95,"#d7b37a",240,3],
 dissolveSmoke:["煙化",100,18,70,"#aab1bb",300,3],
 dissolveDigital:["デジタル粒子化",240,5,95,"#75e8ff",300,2],
 dissolveRebuild:["粒子の再集合",260,4,95,"#c0eeff",420,3],
 dissolveBurn:["燃焼・灰化（下から）",240,5,95,"#99918a",260,4]
};
const billboardType="minecraftBillboard",defaultSprite="1x1:ffffffff";
presets[billboardType]={count:80,size:28,opacity:100,color:"#ffffff",seed:1,spread:300,depth:300,lifetime:2,gravity:80,wind:0,speed:-90,loop:1,sprite:defaultSprite};names[billboardType]="Minecraft 3D ビルボード";
// Editor grouping only: keep all original particle type IDs and renderers.
const skyParticleTypes=Object.freeze({localFog:"fog",mist:"mist",rain:"rain",snow:"snow",lightning:"lightning",leaves:"leaves",petals:"petals",fireflies:"fireflies",dust:"dust",blackHole:"blackHole"});
function skyParticleId(type){return Object.hasOwn(skyParticleTypes,type)?skyParticleTypes[type]:null;}
function isSkyParticle(type){return Object.values(skyParticleTypes).includes(type);}
function isSkyExclusiveParticle(type){return isSkyParticle(type)&&type!=="lightning";}
function skyParticleLabel(type){return type==="localFog"?"局所3D霧":type==="lightning"?"雷（電撃）":names[skyParticleId(type)];}
function createSkyParticle(type,props={}){
 const id=skyParticleId(type);
 if(!id||!props||typeof props!=="object"||Array.isArray(props)||Object.hasOwn(props,"type"))throw Error("Sky粒子の設定が不正です。");
 return normalize({type:id,...props});
}
const isEffect=t=>Object.hasOwn(effectDefs,t);
const isShatter=t=>typeof t==="string"&&t.startsWith("shatter")&&isEffect(t);
const isDissolve=t=>typeof t==="string"&&t.startsWith("dissolve")&&isEffect(t);
const particleCategory=t=>["shatterLight","shatterAsh"].includes(t)?"legacy":isDissolve(t)?"dissolve":isShatter(t)||["glass","crack"].includes(t)?"shatter":isEffect(t)?"effect":"environment";
const dissolveDefaults={gravity:-100,wind:45,depth:300,glow:75,turbulence:45,sourceWidth:450,sourceHeight:300,direction:0,stagger:55};
const dissolveOverrides={dissolveBurn:{gravity:-55,wind:65,glow:0,turbulence:45,direction:1,stagger:72},dissolveAsh:{gravity:60,wind:100,glow:0,turbulence:70},dissolveSand:{gravity:460,wind:60,glow:0,turbulence:20,direction:1},dissolveSmoke:{gravity:-100,wind:55,glow:0,turbulence:85},dissolveDigital:{gravity:0,wind:120,glow:65,turbulence:0,direction:2},dissolveRebuild:{gravity:0,wind:0,glow:50,direction:4,stagger:0}};
const burnDefaults={applyBelow:1,flameHeight:85,flameIntensity:80,emberAmount:35,flameColor:"#ff7824"};
const burnLimits={applyBelow:[0,1,1],flameHeight:[5,500,1],flameIntensity:[0,100,1],emberAmount:[0,100,1]};
const dissolveLimits={gravity:[-1500,1500,5],wind:[-2000,2000,5],depth:[0,1500,5],glow:[0,100,1],turbulence:[0,300,1],sourceWidth:[1,3840,1],sourceHeight:[1,2160,1],direction:[0,4,1],stagger:[0,90,1]};
const shatterDefaults={gravity:300,wind:0,depth:450,spin:240,flutter:0,crackTime:20,glow:25,shape:0};
const shatterOverrides={shatterFlutter:{gravity:75,spin:100,flutter:85,wind:45},shatterWind:{gravity:85,wind:430,spin:190,flutter:45},shatterCrumble:{gravity:450,crackTime:30,spin:140},shatterLight:{gravity:-120,wind:80,glow:95,crackTime:12,depth:250},shatterVortex:{gravity:0,spin:260,glow:60},shatterRebuild:{gravity:0,crackTime:15},shatterAsh:{gravity:65,wind:100,flutter:55,glow:0},shatterPeel:{gravity:160,spin:95,crackTime:25,shape:1},shatterBounce:{gravity:750,spin:210}};
const shatterLimits={gravity:[-1500,1500,5],wind:[-2000,2000,5],depth:[0,1500,5],spin:[0,720,5],flutter:[0,100,1],crackTime:[0,80,1],glow:[0,100,1],shape:[0,1,1]};
for(const [type,[name,count,size,opacity,color,spread,lifetime]] of Object.entries(effectDefs)){
 names[type]=name;
 presets[type]={count,size,opacity,color,spread,lifetime,sourceX:50,sourceY:type==="flame"||type==="lightPillar"?85:50,seed:1,loop:isDissolve(type)||isShatter(type)||["explosion","shockwave","glass","crack"].includes(type)?0:1,...(isShatter(type)?{...shatterDefaults,...shatterOverrides[type]}:{}),...(isDissolve(type)?{...dissolveDefaults,...dissolveOverrides[type]}:{}),...(type==="dissolveBurn"?burnDefaults:{})};
}
const particleChainType="particleChain",particleChainStageTypes=Object.freeze(["shatter3d","flame","dissolveAsh","disappear"]);
function particleChainStage(type,duration,settings){
 if(!particleChainStageTypes.includes(type)||typeof duration!=="number"||!Number.isFinite(duration)||duration<.1||duration>30)throw Error("連鎖段の種類または時間が不正です。");
 if(type==="disappear"){
  if(settings!==undefined&&(!settings||typeof settings!=="object"||Array.isArray(settings)||Object.keys(settings).length))throw Error("消滅段に設定値は指定できません。");
  return {type,duration,settings:{}};
 }
 if(settings===undefined)settings={};
 if(!settings||typeof settings!=="object"||Array.isArray(settings)||Object.hasOwn(settings,"type"))throw Error("連鎖段の設定が不正です。");
 const normalized=normalize({type,...settings}),values={...normalized};delete values.type;
 return {type,duration,settings:values};
}
function defaultParticleChain(){return {type:particleChainType,stages:[particleChainStage("shatter3d",1.35),particleChainStage("flame",1.1),particleChainStage("dissolveAsh",1.25),particleChainStage("disappear",.55)]};}
function normalizeParticleChain(stages){
 if(stages===undefined)return defaultParticleChain().stages;
 if(!Array.isArray(stages)||stages.length<2||stages.length>8)throw Error("連鎖は2〜8段で設定してください。");
 const normalized=stages.map(stage=>{
  if(!stage||typeof stage!=="object"||Array.isArray(stage)||Object.keys(stage).some(k=>!["type","duration","settings"].includes(k))||!Object.hasOwn(stage,"type")||!Object.hasOwn(stage,"duration"))throw Error("連鎖段の形式が不正です。");
  return particleChainStage(stage.type,stage.duration,stage.settings);
 });
 if(normalized[0].type!=="shatter3d")throw Error("連鎖の先頭は破砕にしてください。");
 if(normalized.slice(1).some(stage=>stage.type==="shatter3d"))throw Error("破砕段は先頭に1つだけ置けます。");
 const disappear=normalized.flatMap((stage,index)=>stage.type==="disappear"?[index]:[]);
 if(disappear.length>1||disappear.length&&disappear[0]!==normalized.length-1)throw Error("消滅段は最後に1つだけ置けます。");
 if(normalized.reduce((sum,stage)=>sum+stage.duration,0)>120)throw Error("連鎖の合計時間は120秒以内にしてください。");
 return normalized;
}
function particleChainDuration(p){return p?.type===particleChainType?(p.stages||[]).reduce((sum,stage)=>sum+stage.duration,0):0;}
function particleChainRenderCount(p){return p?.type===particleChainType?Math.max(1,...(p.stages||[]).map(stage=>stage.settings?.count||1)):p?.count||1;}
function effectLimits(type){return {count:[1,type==="vignette"?1:400,1],size:[.5,600,.5],opacity:[0,100,1],spread:[0,1500,1],lifetime:[.1,30,.1],sourceX:[0,100,1],sourceY:[0,100,1],seed:[0,4294967295,1],loop:[0,1,1],...(isShatter(type)?shatterLimits:{}),...(isDissolve(type)?dissolveLimits:{}),...(type==="dissolveBurn"?burnLimits:{})};}
// Render-only parameters; never passed back into project normalization.
function withSkyWind(p,wind){
 if(!wind||(!wind.x&&!wind.y&&!wind.z&&!wind.turbulence))return p;
 return {...p,skyWindX:wind.x||0,skyWindY:wind.y||0,skyWindZ:wind.z||0,skyWindVariation:wind.variation||0,skyWindResponse:wind.response||0,skyWindTurbulence:wind.turbulence||0,skyWindFrequency:wind.frequency||1.1};
}
// Analytic response to a constant sampled wind. Per-particle seeded drag and
// smooth zero-mean gusts: no state, no frame-rate dependence, no Math.random.
function windMotion(p,axis,age,index){
 const v=p["skyWind"+axis]||0,turb=p.skyWindTurbulence||0;
 if(!v&&!turb)return [0,0];
 const seed=p.seed||0,variation=(p.skyWindVariation||0)/100;
 const sensitivity=1+variation*(2*random(seed,index,71)-1);
 const k=(p.skyWindResponse||0)*(.65+.7*random(seed,index,72));
 const kt=k*age;
 const travel=k===0?age:kt<.001?age*kt*(.5-kt/6+kt*kt/24):age+Math.expm1(-kt)/k;
 const velocity=v*sensitivity*(k===0?1:-Math.expm1(-kt));
 let displacement=v*sensitivity*travel,noiseVelocity=0;
 if(turb){
  const channel=axis==="X"?73:axis==="Y"?77:81;
  const omega=2*Math.PI*(p.skyWindFrequency||1.1)*(.7+.6*random(seed,index,channel));
  const phase=random(seed,index,channel+1)*2*Math.PI;
  const amplitude=turb*(.45+.55*random(seed,index,channel+2));
  const angle=omega*age+phase,angle2=omega*1.73*age+phase*1.31;
  displacement+=amplitude*((Math.cos(phase)-Math.cos(angle))/omega+.35*(Math.cos(phase*1.31)-Math.cos(angle2))/(omega*1.73));
  noiseVelocity=amplitude*(Math.sin(angle)+.35*Math.sin(angle2));
 }
 return [displacement,velocity+noiseVelocity];
}
const windDrift=(p,axis,age,unit=1,index=0)=>windMotion(p,axis,age,index)[0]*unit;
function drawEffect(ctx,p,t,w,h,count){
 if(p.type==="dissolveBurn")return drawBurn(ctx,p,t,w,h,count);
 if(isDissolve(p.type))return drawDissolve(ctx,p,t,w,h,count);
 if(isShatter(p.type))return drawShatter(ctx,p,t,w,h,count);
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
   case "flame":{const px=x+(r(i,2)-.5)*R*(1-q*.6)+Math.sin(q*8+a)*R*.12+windDrift(p,"X",q*p.lifetime,unit,i),py=y-q*R*1.8+windDrift(p,"Y",q*p.lifetime,unit,i);ctx.globalAlpha=A*fade;softDisc(ctx,px,py,s*(1-q*.7),i%3===0?"#ffdd72":p.color,85);break;}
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


/* Deterministic cinematic 3D shards. Local XYZ geometry, painter-sorted projection.
 * No simulation state: time scrubbing, loops and split offsets remain reproducible. */
const clamp01=x=>Math.max(0,Math.min(1,x));
const smooth=x=>{x=clamp01(x);return x*x*(3-2*x);};
const shardCache=new Map();
function shardMesh(seed,count,shape){
 const key=[seed,count,shape].join(":");
 if(shardCache.has(key))return shardCache.get(key);
 const result=[];
 // Recursively clip convex polygons against a seeded line; the children share their cut.
 function split(poly,n,id){
  if(n===1){const center=poly.reduce((a,v)=>[a[0]+v[0]/poly.length,a[1]+v[1]/poly.length],[0,0]);result.push({poly,center});return;}
  const xs=poly.map(v=>v[0]),ys=poly.map(v=>v[1]),dx=Math.max(...xs)-Math.min(...xs),dy=Math.max(...ys)-Math.min(...ys);
  const tilt=shape?0:(random(seed,id,31)-.5)*.95;
  const nx=dx>=dy?1:tilt,ny=dx>=dy?tilt:1;
  const dots=poly.map(v=>v[0]*nx+v[1]*ny),lo=Math.min(...dots),hi=Math.max(...dots);
  const left=Math.floor(n/2),fraction=left/n+(random(seed,id,32)-.5)*.12,cut=lo+(hi-lo)*fraction;
  const a=[],b=[];
  for(let i=0;i<poly.length;i++){
   const v=poly[i],next=poly[(i+1)%poly.length],d=dots[i]-cut,e=dots[(i+1)%poly.length]-cut;
   if(d<=0)a.push(v);if(d>=0)b.push(v);
   if(d*e<0){const f=d/(d-e),m=[v[0]+(next[0]-v[0])*f,v[1]+(next[1]-v[1])*f];a.push(m);b.push(m);}
  }
  split(a,left,id*2);split(b,n-left,id*2+1);
 }
 split([[-.5,-.5],[.5,-.5],[.5,.5],[-.5,.5]],count,1);
 if(shardCache.size>=12)shardCache.delete(shardCache.keys().next().value);
 shardCache.set(key,result);return result;
}
function shardPose(p,i,c,t,w,h){
 const r=k=>random(p.seed,i,k),unit=h/1080,R=p.spread*unit;
 const hold=p.crackTime/100,u=p.loop?wrap(Math.max(0,t),p.lifetime)/p.lifetime:clamp01(t/p.lifetime);
 const overall=clamp01((u-hold)/(1-hold));
 const [cx,cy]=c.center;
 let delay=0;
 switch(p.type){
 case "shatterCrumble":delay=(.5-cy)*.58;break;
 case "shatterLight":delay=(cy+.5)*.58;break;
 case "shatterPeel":delay=(cx+.5)*.58;break;
 case "shatterAsh":delay=(cy+.5)*.35;break;
 }
 const age=clamp01((overall-delay)/(1-delay)),rebuild=p.type==="shatterRebuild";
 const q=rebuild?Math.sin(Math.PI*age):age;
 const secs=q*p.lifetime*(1-hold)*(1-delay);
 const direction=Math.atan2(cy,cx)+(r(1)-.5)*.8;
 const impulse=(.3+.7*r(2))*(1-Math.exp(-3*q))/(1-Math.exp(-3));
 let x=Math.cos(direction)*R*impulse,y=Math.sin(direction)*R*impulse,z=(r(3)*2-1)*p.depth*unit*impulse;
 let size=1,alpha=rebuild?1:1-smooth((age-.7)/.3),light=0;
 const wind=p.wind*unit*secs,fall=.5*p.gravity*unit*secs*secs,flutter=p.flutter/100;
 switch(p.type){
 case "shatterFlutter":case "shatterWind":
  x*=.24;y*=.14;x+=Math.sin(secs*3+r(4)*6)*R*.14*flutter*q;break;
 case "shatterCrumble":x*=.23;y=Math.abs(y)*.18;break;
 case "shatterLight":x*=.32;y=-R*(.3+.7*r(5))*q;size=1-.88*smooth(age/.65);light=smooth(age/.35);break;
 case "shatterVortex":{const a=direction+q*Math.PI*3,rad=R*Math.sin(Math.PI*q)*(.35+.65*r(2));x=Math.cos(a)*rad;y=Math.sin(a)*rad-q*R*.5;z*=1-q;size=1-.75*q;break;}
 case "shatterAsh":x*=.3;y*=.22;size=1-.9*smooth(age/.7);break;
 case "shatterPeel":x*=.5;y*=.18;z=Math.abs(z);break;
 case "shatterBounce":{const floor=R*.8+Math.abs(cy)*R*.2;const g=p.gravity*unit;const hit=g>0?Math.sqrt(2*floor/g):Infinity;y=secs<hit?.5*g*secs*secs:floor-Math.abs(Math.sin((secs-hit)*5))*floor*.35*Math.exp(-(secs-hit)*2);break;}
 }
 x+=wind+windDrift(p,"X",secs,unit,i);if(p.type!=="shatterBounce")y+=fall+windDrift(p,"Y",secs,unit,i);z+=windDrift(p,"Z",secs,unit,i);
 const angular=p.spin*Math.PI/180*secs;
 const rx=(r(6)*2-1)*angular+flutter*Math.sin(secs*5+r(4)*6)*q;
 const ry=(r(7)*2-1)*angular+flutter*Math.sin(secs*4+r(5)*6)*q;
 const rz=(r(8)*2-1)*angular;
 return {x,y,z,rx,ry,rz,size,alpha,light,age,overall};
}
function drawShatter(ctx,p,t,w,h,count,pass="both"){
 ctx.clearRect(0,0,w,h);
 if(count<1||p.opacity===0||(!p.loop&&t>=p.lifetime&&p.type!=="shatterRebuild"))return;
 const unit=h/1080,cx=w*p.sourceX/100,cy=h*p.sourceY/100;
 const width=Math.min(w*1.5,p.size*unit*Math.sqrt(count)*1.65),height=width*.64,focal=Math.max(w,h)*1.6;
 const mesh=shardMesh(p.seed,count,p.shape),poses=mesh.map((c,i)=>({c,i,q:shardPose(p,i,c,t,w,h)})).sort((a,b)=>a.q.z-b.q.z||a.i-b.i);
 const u=p.loop?wrap(Math.max(0,t),p.lifetime)/p.lifetime:clamp01(t/p.lifetime),crack=p.crackTime?clamp01(u/(p.crackTime/100)):1;
 ctx.save();ctx.lineJoin="round";
 for(const {c,i,q} of poses){
  const ox=c.center[0]*width,oy=c.center[1]*height;
  const project=v=>{
   let x=(v[0]*width-ox)*q.size,y=(v[1]*height-oy)*q.size,z=0;
   [y,z]=[y*Math.cos(q.rx),y*Math.sin(q.rx)];
   [x,z]=[x*Math.cos(q.ry)+z*Math.sin(q.ry),-x*Math.sin(q.ry)+z*Math.cos(q.ry)];
   [x,y]=[x*Math.cos(q.rz)-y*Math.sin(q.rz),x*Math.sin(q.rz)+y*Math.cos(q.rz)];
   const zz=Math.min(focal*.72,z+q.z),perspective=focal/(focal-zz);
   return [cx+(ox+x+q.x)*perspective,cy+(oy+y+q.y)*perspective];
  };
  if(pass==="cracks"&&q.age>0||pass==="fragments"&&q.age<=0)continue;
  const center=project(c.center),alpha=p.opacity/100*q.alpha;
  if(alpha<=0)continue;
  if(q.light>.6||p.type==="shatterAsh"&&q.age>.55){
   const radius=Math.max(.45,p.size*unit*(q.light>.6?.15:.08)*q.size*2);
   ctx.globalAlpha=alpha;
   if(q.light>.6&&p.glow)softDisc(ctx,center[0],center[1],radius*(2+p.glow/20),p.color,100);
   ctx.fillStyle=q.light>.6?"#ffffff":p.color;ctx.beginPath();ctx.arc(center[0],center[1],radius,0,Math.PI*2);ctx.fill();continue;
  }
  const points=c.poly.map(project);
  ctx.beginPath();points.forEach(([x,y],j)=>j?ctx.lineTo(x,y):ctx.moveTo(x,y));ctx.closePath();
  const shade=.68+.32*Math.abs(Math.cos(q.rx)*Math.cos(q.ry));
  if(pass!=="cracks"){ctx.globalAlpha=alpha*shade;ctx.fillStyle=p.color;ctx.fill();}
  // Crack network appears before separation, with seeded propagation order.
  const reveal=q.age>0?1:smooth((crack-random(p.seed,i,41)*.7)*3);
  ctx.globalAlpha=alpha*reveal*.8;ctx.lineWidth=Math.max(.45,unit*1.4);ctx.strokeStyle="#24293a";ctx.stroke();
  if(p.glow&&reveal>0){
   ctx.globalAlpha=alpha*reveal*p.glow/100*.7;ctx.lineWidth=Math.max(.5,unit*.8);ctx.strokeStyle="#ffffff";ctx.stroke();
  }
 }
 ctx.restore();
}


/* Dissolve particles are independent points, never generated from shard polygons. */
function dissolvePose(p,i,t,w,h){
 const r=k=>random(p.seed,i,k),unit=h/1080,R=p.spread*unit;
 const cols=Math.max(1,Math.ceil(Math.sqrt(p.count*p.sourceWidth/p.sourceHeight))),rows=Math.ceil(p.count/cols);
 const nx=(i%cols+.15+.7*r(1))/cols,ny=(Math.floor(i/cols)+.15+.7*r(2))/rows;
 const delayFactor=[ny,1-ny,nx,1-nx,r(3)][p.direction];
 const delay=delayFactor*p.stagger/100;
 const u=p.loop?wrap(Math.max(0,t),p.lifetime)/p.lifetime:clamp01(t/p.lifetime);
 const age=clamp01((u-delay)/(1-delay)),rebuild=p.type==="dissolveRebuild";
 const q=rebuild?1-smooth(age):age,secs=q*p.lifetime*(1-delay);
 const angle=r(4)*Math.PI*2,dist=R*(.15+.85*r(5))*q;
 let dx=Math.cos(angle)*dist*.5+p.wind*unit*secs;
 let dy=Math.sin(angle)*dist*.32+.5*p.gravity*unit*secs*secs;
 let z=(r(6)*2-1)*p.depth*unit*q+windDrift(p,"Z",secs,unit,i);dx+=windDrift(p,"X",secs,unit,i);dy+=windDrift(p,"Y",secs,unit,i);
 const sway=p.turbulence*unit*q;
 dx+=sway*Math.sin(secs*4+r(7)*6);dy+=sway*.25*Math.cos(secs*3+r(8)*6);
 let size=p.size*unit*(.55+r(9)*.9);
 if(p.type==="dissolveSmoke")size*=1+q*3;
 else if(p.type!=="dissolveRebuild")size*=1-.6*smooth(q);
 if(p.type==="dissolveDigital"){const step=Math.max(1,4*unit);dx=Math.round(dx/step)*step;dy=Math.round(dy/step)*step;}
 const focal=Math.max(w,h)*1.6,perspective=focal/(focal-Math.min(focal*.72,z));
 const originX=(nx-.5)*p.sourceWidth*unit,originY=(ny-.5)*p.sourceHeight*unit;
 const alpha=p.opacity/100*(rebuild?(.35+.65*smooth(age+.2)):u<delay?0:Math.min(1,age*12)*(1-smooth((age-.65)/.35)));
 return {x:w*p.sourceX/100+(originX+dx)*perspective,y:h*p.sourceY/100+(originY+dy)*perspective,z,size:Math.max(.25,size*perspective),alpha};
}
function drawDissolve(ctx,p,t,w,h,count){
 ctx.clearRect(0,0,w,h);
 if(count<1||p.opacity===0||(!p.loop&&t>=p.lifetime&&p.type!=="dissolveRebuild"))return;
 const poses=Array.from({length:count},(_,j)=>dissolvePose(p,Math.floor(j*p.count/count),t,w,h)).sort((a,b)=>a.z-b.z);
 ctx.save();
 for(const q of poses){
  if(q.alpha<=0)continue;
  ctx.globalAlpha=q.alpha;
  if(p.type==="dissolveSmoke"){softDisc(ctx,q.x,q.y,q.size,p.color,95);continue;}
  if(p.glow>0){ctx.globalAlpha=q.alpha*p.glow/100*.65;softDisc(ctx,q.x,q.y,q.size*(1.6+p.glow/35),p.color,100);}
  ctx.globalAlpha=q.alpha;ctx.fillStyle=p.color;
  if(p.type==="dissolveDigital"){ctx.fillRect(q.x-q.size/2,q.y-q.size/2,q.size,q.size);}
  else{ctx.beginPath();ctx.arc(q.x,q.y,q.size*.5,0,Math.PI*2);ctx.fill();}
 }
 ctx.restore();
}


/* A moving burn front and independent seeded ash/embers in 2D. */
function burnProgress(t,duration,stagger=72){
 return clamp01(t/(duration*Math.max(.05,stagger/100)));
}
function burnEdge(seed,nx,progress){
 // Zero distortion at the beginning/end keeps the mask exactly closed/open.
 return 1-progress+Math.sin(Math.PI*progress)*(.025*Math.sin(nx*24+random(seed,0,61)*6.28)+.014*Math.sin(nx*57+random(seed,1,61)*6.28));
}
function burnClip(t,duration,seed,stagger=72){
 const u=burnProgress(t,duration,stagger);
 if(u<=0)return "none";
 if(u>=1)return "inset(0 0 100% 0)";
 const points=["0% 0%","100% 0%"];
 for(let j=32;j>=0;j--){const x=j/32;points.push((x*100).toFixed(3)+"% "+(clamp01(burnEdge(seed,x,u))*100).toFixed(3)+"%");}
 return "polygon("+points.join(",")+")";
}
function burnPose(p,i,t,w,h){
 const r=k=>random(p.seed,i,k),unit=h/1080;
 const u=p.loop?wrap(Math.max(0,t),p.lifetime):Math.max(0,t);
 const progress=burnProgress(u,p.lifetime,p.stagger);
 const width=p.sourceWidth*unit,height=p.sourceHeight*unit;
 const cx=w*p.sourceX/100,cy=h*p.sourceY/100;
 const nx=r(11),ny=r(12),dir=p.direction;
 const along=[ny,1-ny,nx,1-nx,r(13)][dir];
 const release=along*p.lifetime*Math.max(.05,p.stagger/100);
 const age=Math.max(0,u-release),life=Math.max(.05,p.lifetime-release),q=clamp01(age/life);
 const ember=r(14)<p.emberAmount/100;
 let x=cx+(nx-.5)*width+p.wind*unit*age+(r(15)-.5)*p.spread*unit*q*.7;
 let y=cy+(ny-.5)*height+(.5*p.gravity*age*age-(ember?95:30)*age)*unit;
 x+=Math.sin(age*5+r(16)*6.28)*p.turbulence*unit*q;
 y+=Math.cos(age*3+r(17)*6.28)*p.turbulence*unit*q*.3;
 const alpha=u<release?0:p.opacity/100*Math.min(1,q*15)*(1-smooth((q-.55)/.45));
 x+=windDrift(p,"X",age,unit,i);y+=windDrift(p,"Y",age,unit,i);const z=(r(18)-.5)*p.depth*unit*q+windDrift(p,"Z",age,unit,i),focal=Math.max(w,h)*1.6,scale=focal/(focal-Math.min(focal*.72,z));
 return {x:cx+(x-cx)*scale,y:cy+(y-cy)*scale,alpha,size:Math.max(.3,p.size*unit*(.45+r(19))*(1-.7*q)*scale),ember,angle:r(20)*6.28+age*(r(21)-.5)*5,progress};
}
function drawBurn(ctx,p,t,w,h,count,pass="both",acceptOrigin=null){
 ctx.clearRect(0,0,w,h);
 if(count<1||p.opacity===0||(!p.loop&&t>=p.lifetime))return;
 const elapsed=p.loop?wrap(Math.max(0,t),p.lifetime):Math.max(0,t),progress=burnProgress(elapsed,p.lifetime,p.stagger);
 const unit=h/1080,width=p.sourceWidth*unit,height=p.sourceHeight*unit,cx=w*p.sourceX/100,cy=h*p.sourceY/100;
 const a=p.opacity/100,flameCount=Math.min(48,Math.max(1,Math.floor(count/4)));
 ctx.save();
 // Flame follows the advancing edge. Ash has a separate lifetime and continues after the edge ends.
 if((pass==="both"||pass==="flame")&&progress<1&&p.flameIntensity>0){
  const strength=p.flameIntensity/100;
  for(let j=0;j<flameCount;j++){
   const nx=(j+.5)/flameCount,r=k=>random(p.seed,j,k);
   let x=cx+(nx-.5)*width,y=cy+(burnEdge(p.seed,nx,progress)-.5)*height;
   if(p.direction===0)y=cy-(burnEdge(p.seed,nx,progress)-.5)*height;
   if(p.direction===2||p.direction===3){x=cx+(burnEdge(p.seed,nx,progress)-.5)*width*(p.direction===2?-1:1);y=cy+(nx-.5)*height;}
   // Direction 4 uses the same bottom-up front; the ash release is scattered.
   const pulse=.72+.28*Math.sin(elapsed*(4+r(25)*5)+r(26)*6.28);
   const rise=p.flameHeight*unit*(.35+.65*r(27))*pulse;
   const base=Math.max(1,width/flameCount*(.6+r(28)*.5));
   const lean=(p.wind+(p.skyWindX||0))*unit*.08+Math.sin(elapsed*4+r(29)*6.28)*rise*.16;
   const grad=ctx.createLinearGradient(x,y-rise,x,y+base*.3);
   grad.addColorStop(0,p.flameColor+"00");grad.addColorStop(.38,p.flameColor);grad.addColorStop(.85,"#ffe3a0");grad.addColorStop(1,p.flameColor+"00");
   ctx.globalAlpha=a*strength*(.65+.35*pulse);ctx.fillStyle=grad;
   ctx.beginPath();ctx.moveTo(x-base,y);ctx.quadraticCurveTo(x-base*.7+lean,y-rise*.55,x+lean,y-rise);
   ctx.quadraticCurveTo(x+base*.8+lean,y-rise*.45,x+base,y);ctx.closePath();ctx.fill();
  }
 }
 if(pass!=="flame")for(let j=0;j<count;j++){
  const i=Math.floor(j*p.count/count);if(acceptOrigin&&!acceptOrigin(random(p.seed,i,11),random(p.seed,i,12)))continue;
  const q=burnPose(p,i,t,w,h);if(q.alpha<=0||pass==="ashOnly"&&q.ember||pass==="embers"&&!q.ember)continue;
  ctx.save();ctx.translate(q.x,q.y);ctx.rotate(q.angle);
  if(q.ember){ctx.globalAlpha=q.alpha*.6;softDisc(ctx,0,0,q.size*2.8,p.flameColor,100);}
  ctx.globalAlpha=q.alpha;ctx.fillStyle=q.ember?"#ffd493":p.color;
  ctx.fillRect(-q.size*.5,-q.size*.32,q.size,q.size*.64);ctx.restore();
 }
 ctx.restore();
}


// Exterior alpha feather, measured in mask pixels. Chamfer distance approximates circular dilation.
function expandAlphaMask(rgba,w,h,expand,feather){
 if(expand<=0&&feather<=0)return rgba;
 const n=w*h,dist=new Float32Array(n),far=w+h+1,diag=Math.SQRT2;
 for(let i=0;i<n;i++)dist[i]=rgba[i*4+3]>8?0:far;
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){
  const i=y*w+x;let v=dist[i];
  if(x)v=Math.min(v,dist[i-1]+1);
  if(y){v=Math.min(v,dist[i-w]+1);if(x)v=Math.min(v,dist[i-w-1]+diag);if(x+1<w)v=Math.min(v,dist[i-w+1]+diag);}
  dist[i]=v;
 }
 for(let y=h-1;y>=0;y--)for(let x=w-1;x>=0;x--){
  const i=y*w+x;let v=dist[i];
  if(x+1<w)v=Math.min(v,dist[i+1]+1);
  if(y+1<h){v=Math.min(v,dist[i+w]+1);if(x)v=Math.min(v,dist[i+w-1]+diag);if(x+1<w)v=Math.min(v,dist[i+w+1]+diag);}
  dist[i]=v;
  if(v===0)continue;
  const a=v<=expand?255:feather>0?Math.round(255*clamp01(1-(v-expand)/feather)):0;
  rgba[i*4+3]=Math.max(rgba[i*4+3],a);
 }
 return rgba;
}


// Direct-item clipping defaults, separate from independent timeline effect rendering.
const clipOn=new Set(["flame","glitch","noise","gloom","vignette","crack"]);
function clipParts(type){
 if(type==="dissolveBurn")return {flame:true,ashOnly:false,embers:false};
 if(isShatter(type))return {cracks:true,fragments:false};
 if(type==="lightning")return {surface:true,arcs:false};
 return {effect:clipOn.has(type)};
}
function normalizeClip(type,input={}){
 if(!input||typeof input!=="object"||Array.isArray(input)||Object.keys(input).some(k=>!["mode","expansion","feather","parts","inverse"].includes(k)))throw Error("クリッピング設定が不正です。");
 const defaults=clipParts(type),mode=input.mode??"auto",expansion=input.expansion??0,feather=input.feather??0,parts=input.parts??{},inverse=input.inverse??false;
 if(typeof inverse!=="boolean"||!["auto","all","none","custom"].includes(mode)||![expansion,feather].every(v=>typeof v==="number"&&Number.isFinite(v)&&v>=0&&v<=200))throw Error("クリッピング範囲が不正です。");
 if(!parts||typeof parts!=="object"||Array.isArray(parts)||Object.keys(parts).some(k=>!Object.hasOwn(defaults,k)||typeof parts[k]!=="boolean"))throw Error("構成要素設定が不正です。");
 return {mode,expansion,feather,inverse,parts:{...defaults,...parts}};
}
function clipEnabled(config,part){return config.mode==="all"||config.mode==="auto"&&!!config.defaults[part]||config.mode==="custom"&&!!config.parts[part];}
function clipComposite(config){return config.inverse?"destination-out":"destination-in";}
function burnSourceHidden(config){return !(config.inverse&&config.mode!=="none");}
function drawAttachedPass(ctx,p,t,w,h,count,part,accept){
 // Minecraft billboards are independent 3D items, not attached 2D effects.
 if(p.type===billboardType)return;
 if(p.type==="dissolveBurn")return drawBurn(ctx,p,t,w,h,count,part,accept);
 if(isShatter(p.type))return drawShatter(ctx,p,t,w,h,count,part);
 if(p.type==="lightning"){
  // Surface and longer arcs are independent deterministic draws.
  const q={...p,seed:part==="surface"?p.seed:(p.seed^0x6a09e667)>>>0,spread:p.spread*(part==="surface"?.65:1.2),count:Math.max(1,Math.ceil(p.count/2))};
  return draw(ctx,q,t,w,h,Math.min(count,q.count));
 }
 return draw(ctx,p,t,w,h,count);
}

const limits={count:[1,800,1],speed:[-2000,2000,1],wind:[-2000,2000,1],size:[0.5,80,0.5],opacity:[0,100,1],turbulence:[0,300,1],seed:[0,4294967295,1]};
const extras={
 mist:{size:[1,600,1],density:[0,100,1],softness:[0,100,1]},
 smoke:{size:[1,240,1],spread:[0,1000,1],sourceX:[0,100,1],sourceY:[0,100,1],lifetime:[.2,30,.1],softness:[0,100,1]},
 petals:{spin:[-720,720,5],flutter:[0,100,1]},
 fireflies:{glow:[0,100,1],blinkHz:[0,8,.05],roam:[0,500,1]}
};
const fogLimits={"fogDensity":[0,1000000000000,1],"fogVolume":[0,1,1],"fogX":[-1000000000000,1000000000000,1],"fogY":[-1000000000000,1000000000000,1],"fogZ":[-1000000000000,1000000000000,1],"fogWidth":[1,1000000000000,1],"fogHeight":[1,1000000000000,1],"fogDepth":[1,1000000000000,1],"fogNoise":[0,100,1],"fogNoiseScale":[1,1000000000000,1],"fogEdge":[0,50,1],"fogSeed":[0,4294967295,1],"fogWindX":[-1000000,1000000,1],"fogWindY":[-1000000,1000000,1],"fogWindZ":[-1000000,1000000,1],"fogQuality":[1,3,1]};
function limitsFor(type){if(type==="fog")return fogLimits;if(type===particleChainType)return {};if(type===billboardType)return {count:[1,400,1],size:[.5,600,.5],opacity:[0,100,1],spread:[0,1500,1],depth:[0,1500,1],lifetime:[.1,30,.1],gravity:[-1500,1500,5],wind:[-2000,2000,5],speed:[-2000,2000,1],seed:[0,4294967295,1],loop:[0,1,1]};return isEffect(type)?effectLimits(type):{...limits,...(Object.hasOwn(extras,type)?extras[type]:{})};}
const allLimits={...limits,...fogLimits,...extras.mist,...extras.smoke,...extras.petals,...extras.fireflies,...shatterLimits,...dissolveLimits,...burnLimits,size:[.5,600,.5],loop:[0,1,1]};
function cost(type){if(type===particleChainType||type===billboardType)return 12;if(type==="dissolveBurn")return 12;if(isDissolve(type))return ["dissolveSmoke","dissolveLight","dissolveRebuild"].includes(type)?8:4;if(isShatter(type))return 12;if(isEffect(type))return ["explosion","flame","aura","vignette","lightPillar"].includes(type)?12:4;return type==="mist"||type==="smoke"?12:type==="fireflies"?4:1;}
function normalize(input={},base){
 if(!input||typeof input!=="object"||Array.isArray(input))throw Error("particle は設定オブジェクトです。");
 const type=input.type===undefined?(base?.type??"snow"):input.type;
 if(type===particleChainType){if(Object.keys(input).some(k=>!["type","stages"].includes(k)))throw Error("連鎖エフェクトには種類と連鎖段だけ指定できます。");return {type,stages:normalizeParticleChain(input.stages??(base?.type===type?base.stages:undefined))};}
 if(type==="none"){if(Object.keys(input).some(k=>k!=="type"))throw Error("未設定エフェクトには追加設定を指定できません。");return {type:"none"};}if(typeof type!=="string"||!Object.hasOwn(presets,type))throw Error("粒子の種類が不正です。");
 const spec=limitsFor(type);
 for(const k of Object.keys(input))if(k!=="type"&&k!=="color"&&!(type===billboardType&&["sprite","spriteFrames","motion","motionVersion"].includes(k))&&!(type==="dissolveBurn"&&k==="flameColor")&&!Object.hasOwn(spec,k))throw Error("この種類では使えない粒子設定: "+k);
 const p={type,...presets[type],...(base?.type===type?base:{}),...input};
 for(const [k,[lo,hi]] of Object.entries(spec))if(typeof p[k]!=="number"||!Number.isFinite(p[k])||p[k]<lo||p[k]>hi||(["count","seed","loop","shape","direction","applyBelow","fogVolume","fogSeed","fogQuality"].includes(k)&&!Number.isInteger(p[k])))throw Error(k+" は "+lo+"〜"+hi+" の範囲で指定してください。");
 if(typeof p.color!=="string"||!/^#[0-9a-f]{6}$/i.test(p.color))throw Error("color は #RRGGBB 形式です。");
 if(type==="dissolveBurn"&&(typeof p.flameColor!=="string"||!/^#[0-9a-f]{6}$/i.test(p.flameColor)))throw Error("flameColor は #RRGGBB 形式です。");
 if(type===billboardType){parseSprite(p.sprite);if(p.motionVersion!==undefined&&p.motionVersion!==5)throw Error("粒子モーションバージョンが不正です。");if(p.motion!==undefined&&!["generic","flame","smoke","heart","portal","float","spark","burst","fall","leaf","drip","drop","land","bubble","splash","down","reverse","travel","wave","orbit"].includes(p.motion))throw Error("粒子モーションが不正です。");if(p.spriteFrames!==undefined){if(!Array.isArray(p.spriteFrames)||!p.spriteFrames.length||p.spriteFrames.length>32||p.spriteFrames.reduce((n,s)=>n+(typeof s==="string"?s.length:262145),0)>262144)throw Error("粒子フレームの上限を超えています。");p.spriteFrames.forEach(parseSprite);}}
 return p;
}
function random(seed,index,channel){let h=(seed^Math.imul(index+1,0x9e3779b1)^Math.imul(channel+1,0x85ebca6b))>>>0;h=Math.imul(h^(h>>>16),0x7feb352d);h=Math.imul(h^(h>>>15),0x846ca68b);return ((h^(h>>>16))>>>0)/4294967296;}
const wrap=(x,n)=>((x%n)+n)%n;
function sample(p,i,t,w,h){
 const r=k=>random(p.seed,i,k),unit=h/1080,depth=.35+.65*r(0),phase=r(1)*Math.PI*2,rate=.35+r(2)*1.4;
 const velocity=p.speed*unit*depth,wind=p.wind*unit*depth,sway=p.turbulence*unit*depth,sz=p.size*unit*(.5+depth*.8),margin=Math.max(8*unit,sz*3,p.type==="rain"?Math.abs(velocity)*.055:0);
 if(p.type==="smoke"){
  const age=wrap(t+r(3)*p.lifetime,p.lifetime),u=age/p.lifetime,spread=p.spread*unit;
  const fade=Math.min(1,u*12,(1-u)*3),wx=windMotion(p,"X",age,i),wy=windMotion(p,"Y",age,i);
  return {x:w*p.sourceX/100+wind*age+wx[0]*unit*depth+(r(4)*2-1)*spread*u+sway*Math.sin(age*rate+phase)*u,y:h*p.sourceY/100+velocity*age+wy[0]*unit*depth+(r(5)*2-1)*spread*.18*u,size:sz*(.5+2.6*u),alpha:p.opacity/100*depth*fade*(1-.65*u),angle:phase,dx:wind+wx[1]*unit*depth,dy:velocity+wy[1]*unit*depth,depth};
 }
 const wx=windMotion(p,"X",t,i),wy=windMotion(p,"Y",t,i);
 const x=wrap(r(3)*(w+2*margin)+wind*t+wx[0]*unit*depth+sway*Math.sin(t*rate+phase),w+2*margin)-margin;
 const y=wrap(r(4)*(h+2*margin)+velocity*t+wy[0]*unit*depth+(p.type==="dust"?sway*.45*Math.cos(t*rate+phase):0),h+2*margin)-margin;
 const q={x,y,size:sz,alpha:p.opacity/100*(.35+.65*depth),angle:phase+t*(.4+r(5)*1.3)*(r(6)<.5?-1:1),dx:wind+wx[1]*unit*depth+sway*rate*Math.cos(t*rate+phase),dy:velocity+wy[1]*unit*depth,depth};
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
function parseSprite(value){
 if(typeof value!=="string"||value.length>32780)throw Error("粒子画像の形式が不正です。");
 const m=/^([1-9]\d?)x([1-9]\d?):([a-f0-9]+)$/.exec(value);
 if(!m||+m[1]>64||+m[2]>64||m[3].length!==+m[1]*+m[2]*8)throw Error("粒子画像は64×64以内のRGBA形式です。");
 return {width:+m[1],height:+m[2],hex:m[3]};
}
function billboardPose(p,i,t){
 const r=k=>random(p.seed,i,k),age=p.loop?wrap(t+r(0)*p.lifetime,p.lifetime):t;
 if(age<0||age>=p.lifetime)return null;
 const u=age/p.lifetime,angle=r(1)*Math.PI*2,z=r(2)*2-1,rad=Math.sqrt(1-z*z),distance=p.spread*(.25+.75*r(3))*u;
 const motion=p.motion||"generic",frames=p.spriteFrames?.length||1,frame=["portal","generic","float","leaf","spark","fall","reverse","orbit","bubble","down","drip","drop","land","splash"].includes(motion)?Math.floor(r(6)*frames):Math.min(frames-1,Math.floor(u*frames));
 if(motion!=="generic"){
  // Original editor-space approximations, not JVM instructions. Analytic motion allows seeking.
  const damping={flame:1.0,smoke:1.6,heart:3.0,portal:0,float:1.1,spark:2.8,burst:2.4,fall:.2,leaf:.6,drip:0,drop:0,land:3,bubble:.8,splash:1,down:.5,reverse:0,travel:0,wave:0,orbit:0}[motion],travel=damping?(-Math.expm1(-damping*age))/damping:age;
  const vx=Math.cos(angle)*rad*p.spread/p.lifetime*.35,vy=Math.sin(angle)*rad*p.spread/p.lifetime*.18+p.speed,vz=z*p.depth/p.lifetime*.35;
  let x=vx*travel+p.wind*age,y=vy*travel+.5*p.gravity*age*age,zpos=vz*travel,size=p.size*(.65+.7*r(4)),alpha=p.opacity/100;
  if(motion==="portal"){const remain=(1-u)**2;x=Math.cos(angle)*rad*p.spread*remain+p.wind*age;y=Math.sin(angle)*rad*p.spread*remain+p.speed*age;zpos=z*p.depth*remain;size*=Math.min(1,u*6);}
  if(motion==="flame")size*=1-.5*u*u;
  if(motion==="smoke"){size*=.45+1.3*u;alpha*=Math.min(1,(1-u)*4);}
  if(motion==="heart")size*=Math.min(1,u*12);
  const fade=Math.min(1,u*12,(1-u)*5),sx=Math.cos(angle)*rad,sz=z;
  switch(motion){
   case "float":x+=sx*p.spread*.2*Math.sin(age*3+angle);zpos+=sz*p.depth*.2*Math.cos(age*2+angle);alpha*=fade;break;
   case "spark":x=sx*p.spread*(1-Math.exp(-4*u))+p.wind*age;y=Math.sin(angle)*rad*p.spread*.65*(1-Math.exp(-4*u))+p.speed*age+.5*p.gravity*age*age;zpos=sz*p.depth*(1-Math.exp(-4*u));size*=1-.8*u;alpha*=fade;break;
   case "burst":x=sx*p.spread*(1-Math.exp(-4*u))+p.wind*age;y=Math.sin(angle)*rad*p.spread*(1-Math.exp(-4*u))+p.speed*age+.5*p.gravity*age*age;zpos=sz*p.depth*(1-Math.exp(-4*u));size*=.4+1.5*u;alpha*=1-u;break;
   case "fall":x+=sx*p.spread*.3;zpos+=sz*p.depth*.3;size*=1-.35*u;alpha*=fade;break;
   case "leaf":x=sx*p.spread*.4+p.wind*age+Math.sin(age*4+angle)*p.spread*.15;y=p.speed*age+.5*p.gravity*age*age;zpos=sz*p.depth*.4+Math.cos(age*3+angle)*p.depth*.12;alpha*=fade;break;
   case "drip":x=sx*p.spread*.5;zpos=sz*p.depth*.5;y=0;size*=.2+.8*Math.min(1,u*2);alpha*=Math.min(1,u*8);break;
   case "drop":x=sx*p.spread*.5+p.wind*age;zpos=sz*p.depth*.5;y=p.speed*age+.5*p.gravity*age*age;alpha*=Math.min(1,(1-u)*8);break;
   case "land":x=sx*p.spread*.5;zpos=sz*p.depth*.5;y=0;size*=.7+u*.8;alpha*=1-u;break;
   case "bubble":x=sx*p.spread*.3+Math.sin(age*5+angle)*p.spread*.1+p.wind*age;zpos=sz*p.depth*.3+Math.cos(age*4+angle)*p.depth*.1;y=p.speed*age;size*=.7+.5*u;alpha*=fade;break;
   case "splash":x=sx*p.spread*u;zpos=sz*p.depth*u;y=p.speed*age+.5*p.gravity*age*age;size*=1-.6*u;alpha*=fade;break;
   case "down":x=sx*p.spread*.35;zpos=sz*p.depth*.35;y=Math.abs(p.speed)*age;alpha*=fade;break;
   case "reverse":x=sx*p.spread*u*u+p.wind*age;zpos=sz*p.depth*u*u;y=Math.sin(angle)*rad*p.spread*u*u+p.speed*age;size*=1-.6*u;alpha*=fade;break;
   case "travel":x=p.spread*u;y=p.speed*age;zpos=p.depth*u;alpha*=Math.min(1,u*12,(1-u)*12);break;
   case "wave":x=0;y=p.speed*age;zpos=0;size*=.5+3*u;alpha*=fade;break;
   case "orbit":{const a=angle+u*Math.PI*2;x=Math.cos(a)*p.spread*(.5+.5*(1-u))+p.wind*age;zpos=Math.sin(a)*p.depth*(.5+.5*(1-u));y=p.speed*age+Math.sin(a*2)*p.spread*.15;alpha*=fade;break;}
  }
  return {x:x+windDrift(p,"X",age,1,i),y:y+windDrift(p,"Y",age,1,i),z:zpos+windDrift(p,"Z",age,1,i),size,alpha,frame};
 }
 return {x:Math.cos(angle)*rad*distance+p.wind*age+windDrift(p,"X",age,1,i),y:Math.sin(angle)*rad*distance+p.speed*age+.5*p.gravity*age*age+windDrift(p,"Y",age,1,i),z:z*p.depth*u+windDrift(p,"Z",age,1,i),size:p.size*(.65+.7*r(4)),alpha:p.opacity/100*Math.min(1,u*10,(1-u)*5),frame};
}
function billboardRows(p,t,count,project,origin={x:0,y:0,z:0,scale:1}){
 const rows=[];
 for(let i=0;i<Math.min(count,p.count);i++){const q=billboardPose(p,i,t);if(!q||q.alpha<=0)continue;const k=origin.scale,point={x:origin.x+q.x*k,y:origin.y+q.y*k,z:origin.z+q.z*k},v=project(point);if(!v||!Number.isFinite(v.scale)||v.scale<=0)continue;rows.push({...v,size:q.size*k*v.scale,alpha:q.alpha,index:i,frame:q.frame});}
 return rows.sort((a,b)=>b.distance-a.distance||a.index-b.index);
}
const spriteCache=new Map();
function spriteCanvas(ctx,p){
 const key=p.sprite+"|"+p.color;if(spriteCache.has(key))return spriteCache.get(key);
 const {width,height,hex}=parseSprite(p.sprite),canvas=ctx.canvas.ownerDocument.createElement("canvas");canvas.width=width;canvas.height=height;
 const c=canvas.getContext("2d"),data=c.createImageData(width,height),tint=[1,3,5].map(i=>parseInt(p.color.slice(i,i+2),16)/255);
 for(let i=0;i<data.data.length;i++)data.data[i]=Math.round(parseInt(hex.slice(i*2,i*2+2),16)*(i%4===3?1:tint[i%4]));
 c.putImageData(data,0,0);if(spriteCache.size>=16)spriteCache.delete(spriteCache.keys().next().value);spriteCache.set(key,canvas);return canvas;
}
function drawBillboards(ctx,p,t,w,h,count,project,origin){
 ctx.clearRect(0,0,w,h);if(!count)return;
 const rows=billboardRows(p,t,count,project,origin),sprites=new Map();
 ctx.save();ctx.imageSmoothingEnabled=false;
 for(const q of rows){const frame=p.spriteFrames?.[q.frame]||p.sprite;let sprite=sprites.get(frame);if(!sprite){sprite=spriteCanvas(ctx,{sprite:frame,color:p.color});sprites.set(frame,sprite);}const size=q.size,sw=size*sprite.width/Math.max(sprite.width,sprite.height),sh=size*sprite.height/Math.max(sprite.width,sprite.height);if(q.x+sw<0||q.x-sw>w||q.y+sh<0||q.y-sh>h)continue;ctx.globalAlpha=q.alpha;ctx.drawImage(sprite,q.x-sw/2,q.y-sh/2,sw,sh);}
 ctx.restore();
}
const particleChainCaches=new WeakMap(),MAX_CHAIN_POINTS=240;
function chainCanvas(reference,width,height){
 const canvas=reference?.ownerDocument?.createElement("canvas")||(typeof OffscreenCanvas==="function"?new OffscreenCanvas(width,height):null);
 if(!canvas)throw Error("Canvasが連鎖エフェクトに対応していません。");
 canvas.width=width;canvas.height=height;return canvas;
}
function chainAlphaPoints(canvas,limit){
 const ctx=canvas.getContext("2d",{willReadFrequently:true}),image=ctx?.getImageData(0,0,canvas.width,canvas.height);if(!image)return [];
 const data=image.data,total=canvas.width*canvas.height,step=Math.max(1,Math.floor(Math.sqrt(total/(limit*8)))),found=[];
 for(let y=0;y<canvas.height;y+=step)for(let x=0;x<canvas.width;x+=step){const i=(y*canvas.width+x)*4,a=data[i+3];if(a>36)found.push({x:(x+.5)/canvas.width,y:(y+.5)/canvas.height,alpha:a/255,r:data[i],g:data[i+1],b:data[i+2]});}
 if(found.length<=limit)return found;
 const result=[];for(let i=0;i<limit;i++)result.push(found[Math.floor((i+.5)*found.length/limit)]);return result;
}
function chainStageSettings(stage){return stage.type==="disappear"?null:{type:stage.type,...stage.settings,lifetime:stage.duration,loop:0};}
function windChainStages(p){if(!p.skyWindX&&!p.skyWindY&&!p.skyWindZ&&!p.skyWindTurbulence)return p.stages;return p.stages.map(stage=>stage.type==="disappear"?stage:{...stage,settings:withSkyWind(stage.settings,{x:p.skyWindX,y:p.skyWindY,z:p.skyWindZ,variation:p.skyWindVariation,response:p.skyWindResponse,turbulence:p.skyWindTurbulence,frequency:p.skyWindFrequency})});}
function drawChainFlame(ctx,stage,input,time,width,height){
 ctx.clearRect(0,0,width,height);const p=stage.settings,progress=clamp01(time/stage.duration),unit=height/1080,points=input.points,n=Math.min(points.length,p.count);
 ctx.save();for(let i=0;i<n;i++){
  const point=points[Math.floor(i*points.length/n)],seed=(p.seed^Math.imul(i+1,0x9e3779b1))>>>0,r=k=>random(seed,i,k),x=point.x*width+(r(1)-.5)*p.size*unit*1.4+windDrift(p,"X",time,unit,i),y=point.y*height-progress*p.size*unit*(2.2+r(2)*1.7)+windDrift(p,"Y",time,unit,i),pulse=.72+.28*Math.sin((progress*stage.duration*7+r(3)*6.28)),radius=Math.max(.6,p.size*unit*(.45+r(4)*.7)*(1-progress*.24));
  ctx.globalAlpha=p.opacity/100*point.alpha*(.55+.45*pulse);softDisc(ctx,x,y,radius*2.5,p.color,95);ctx.globalAlpha*=.62;softDisc(ctx,x,y+radius*.25,radius*.65,"#fff0a0",95);
 }
 ctx.restore();
}
function drawChainAsh(ctx,stage,input,time,width,height){
 ctx.clearRect(0,0,width,height);const p=stage.settings,progress=clamp01(time/stage.duration),unit=height/1080,points=input.points,n=Math.min(points.length,p.count);
 ctx.save();for(let i=0;i<n;i++){
  const point=points[Math.floor(i*points.length/n)],seed=(p.seed^Math.imul(i+1,0x85ebca6b))>>>0,r=k=>random(seed,i,k),x=point.x*width+(r(1)-.5)*p.spread*unit*progress+p.wind*unit*progress*.25+windDrift(p,"X",time,unit,i),y=point.y*height-p.size*unit*progress*(1.3+r(2))+p.gravity*unit*progress*progress*.18+windDrift(p,"Y",time,unit,i),size=Math.max(.45,p.size*unit*(.55+r(3)*.75)*(1-progress*.4));
  ctx.globalAlpha=p.opacity/100*point.alpha*(.86-.18*progress);ctx.fillStyle=p.color;ctx.fillRect(x-size/2,y-size/2,size,size);
 }
 ctx.restore();
}
function drawParticleChainOperator(ctx,stage,input,time,width,height){
 if(stage.type==="flame")return drawChainFlame(ctx,stage,input,time,width,height);
 if(stage.type==="dissolveAsh")return drawChainAsh(ctx,stage,input,time,width,height);
 ctx.clearRect(0,0,width,height);if(stage.type!=="disappear"||!input)return;
 const progress=clamp01(time/stage.duration);ctx.save();ctx.globalAlpha=1-smooth(progress);ctx.drawImage(input.canvas,0,0,input.canvas.width,input.canvas.height,0,0,width,height);ctx.restore();
}
function particleChainSnapshots(ctx,p,width,height,count){
 const side=384,scale=Math.min(1,side/Math.max(width,height)),cw=Math.max(1,Math.round(width*scale)),ch=Math.max(1,Math.round(height*scale)),signature=JSON.stringify([p.stages,width,height,count]);
 let cache=particleChainCaches.get(ctx.canvas);
 if(cache?.signature===signature)return cache.snapshots;
 if(cache)for(const snapshot of cache.snapshots){snapshot.canvas.width=snapshot.canvas.height=1;}
 const snapshots=[];
 for(let index=0;index<p.stages.length;index++){
  const stage=p.stages[index],canvas=chainCanvas(ctx.canvas,cw,ch),stageCtx=canvas.getContext("2d",{willReadFrequently:true});
  if(index===0)draw(stageCtx,chainStageSettings(stage),stage.duration*.82,cw,ch,Math.min(count,stage.settings.count));
  else drawParticleChainOperator(stageCtx,stage,snapshots[index-1],stage.duration*.82,cw,ch);
  snapshots.push({canvas,points:chainAlphaPoints(canvas,MAX_CHAIN_POINTS)});
 }
 cache={signature,snapshots};particleChainCaches.set(ctx.canvas,cache);return snapshots;
}
function particleChainStageAt(stages,time){
 let remaining=Math.max(0,time);
 for(let index=0;index<stages.length;index++){if(remaining<stages[index].duration)return {index,time:remaining};remaining-=stages[index].duration;}
 return null;
}
function drawParticleChain(ctx,p,time,width,height,count){
 ctx.clearRect(0,0,width,height);const active=particleChainStageAt(p.stages,time);if(!active)return;
 const {index,time:local}=active,stage=p.stages[index];
 if(index===0)return draw(ctx,chainStageSettings(stage),local,width,height,Math.min(count,stage.settings.count));
 const input=particleChainSnapshots(ctx,p,width,height,count)[index-1];
 drawParticleChainOperator(ctx,stage,input,local,width,height);
}
function draw(ctx,p,t,w,h,count=p.type===particleChainType?particleChainRenderCount(p):p.count){
 if(p.type===particleChainType)return drawParticleChain(ctx,{...p,stages:windChainStages(p)},t,w,h,count);
 if(p.type===billboardType)return drawBillboards(ctx,p,t,w,h,count,v=>({x:w/2+v.x*h/1080,y:h/2+v.y*h/1080,scale:h/1080,distance:2000-v.z}));
 if(p.type==="none"){ctx.clearRect(0,0,w,h);return;}
 if(p.type==="fog"){ctx.clearRect(0,0,w,h);return;}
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
return Object.freeze({names:Object.freeze(names),limits:Object.freeze(limits),allLimits:Object.freeze(allLimits),skyParticleTypes,skyParticleId,isSkyParticle,isSkyExclusiveParticle,skyParticleLabel,createSkyParticle,limitsFor,cost,normalize,withSkyWind,sample,draw,isEffect,isShatter,isDissolve,particleCategory,shardMesh,shardPose,dissolvePose,burnProgress,burnEdge,burnClip,burnPose,drawBurn,expandAlphaMask,clipParts,normalizeClip,clipEnabled,clipComposite,burnSourceHidden,drawAttachedPass,billboardType,parseSprite,billboardPose,billboardRows,drawBillboards,particleChainType,particleChainStageTypes,defaultParticleChain,normalizeParticleChain,particleChainDuration,particleChainRenderCount,particleChainStageAt});
})();
