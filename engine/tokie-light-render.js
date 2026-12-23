/* Screen-space light compositor for the planar preview (not a material/shadow engine). */
const TokieLightRender=(()=>{
"use strict";
const portalLight=typeof module==="object"&&module.exports?require("./tokie-portal-light.js"):globalThis.TokiePortalLight;
const weatherField=typeof module==="object"&&module.exports?require("./tokie-weather-field.js"):globalThis.TokieWeatherField;
const weatherMap=typeof module==="object"&&module.exports?require("./tokie-weather-map.js"):globalThis.TokieWeatherMap;
const cumulus=typeof module==="object"&&module.exports?require("./tokie-cumulus.js"):globalThis.TokieCumulus;
const radians=Math.PI/180, clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const strength=n=>1-Math.exp(-n/100);
// Volume radiance responds linearly to timeline intensity until a bounded
// editor exposure limit. Keep the old strength curve for legacy 2D effects.
const volumeLightStrength=(n,gain=100)=>Number.isFinite(n)&&Number.isFinite(gain)?clamp(n/100*clamp(gain/100,0,8),0,16):0;
// Square-root reach models the distance of a fixed illumination threshold.
// Keep base range in project JSON; derive only from the sampled intensity.
function effectiveRange(p){const base=Number(p.range)||0;return base>0?base*(p.autoRange===false?1:Math.sqrt(Math.max(0,p.intensity??100)/100)):0;}
// Bridge the independent fog effect to the existing fog compositor. The
// adapter never enters the list of direct illumination sources.
function fogEffectRow(clip,settings,position){
 if(clip?.kind!=="particle"||settings?.type!=="fog"||clip.props?.visible===false||position<clip.start||position>=clip.start+clip.length)return null;
 const elapsed=position-clip.start,remaining=clip.length-elapsed;
 const fade=clamp(Math.min(1,clip.fadeIn?elapsed/clip.fadeIn:1,clip.fadeOut?remaining/clip.fadeOut:1),0,1);
 const intensity=Math.max(0,settings.fogDensity)*fade;
 return intensity>0?{id:clip.id,layer:clip.layer,time:settings.fogVolume===1&&(settings.fogWindX||settings.fogWindY||settings.fogWindZ)?elapsed+(clip.offset||0):0,item:{lightType:"fog",props:{enabled:true,intensity,color:settings.color,fogCloudShadows:settings.fogCloudShadows===1}},...(settings.fogVolume===1?{volume:{...settings}}:{})}:null;
}
// Scope sky illumination to the fog receiver, not to the entire timeline.
// Keep the old veil untouched. Bounded fog consumes directional scattering
// in its own ray pass; global distance fog only receives a diffuse tint.
// Render-only cloud shadow descriptors. Each sun sees clouds from its own world.
function withCloudShadows(rows,worldFor,weatherFor){
 const clouds=rows.filter(r=>r.item.lightType==="ambient"&&r.item.props.ambientMode==="cloud"&&r.item.props.enabled&&r.item.props.skyCloudGroundShadows);
 if(!clouds.length)return rows;
 const winners=new Map();
 for(const row of rows){
  const p=row.item.props;
  if(row.item.lightType!=="directional"||p.directionalMode!=="sun"&&!row.skySunlight||!p.enabled||!(p.intensity>0))continue;
  const d=direction3(p);if(d[1]<=.0001)continue;
  const world=row.fogWorld??worldFor(row.layer),best=winners.get(world);
  if(!best||p.intensity>best.item.props.intensity||p.intensity===best.item.props.intensity&&row.layer>best.layer)winners.set(world,row);
 }
 return rows.map(row=>{
  const world=row.fogWorld??worldFor(row.layer);
  if(winners.get(world)!==row)return row;
  const d=direction3(row.item.props),direction=[-d[0],d[1],-d[2]];
  const selected=clouds.filter(c=>(c.fogWorld??worldFor(c.layer))===world);
  const sources=cumulus.shadowSources(selected,weatherFor);
  return sources.length?{...row,cloudShadow:{sources,direction}}:row;
 });
}
function skyFogRows(fogs,lights){
 const sky=lights.filter(row=>!row.skyPreviewOnly&&!customVolume(row.item.props)&&(row.skyAutoLight||["sun","moon"].includes(row.item.props.directionalMode)||["atmosphere","stars"].includes(row.item.props.ambientMode)));
 return fogs.map(row=>{
  if(!row.volume&&row.item.props.fogMode!=="volume")return row;
  const sameWorld=light=>!row.item.props.fogCloudShadows||row.fogWorld==null||light.fogWorld==null||row.fogWorld===light.fogWorld;
  const selected=sky.filter(light=>sameWorld(light)&&affectsRow(light,row.id,row.layer)&&light.item.props.enabled&&light.item.props.intensity>0);
  if(!selected.length)return row;
  const ambient=[0,0,0],direct=[];
  for(const light of selected){
   const p=light.item.props,gain=clamp(p.intensity/100,0,4),c=rgb(p.color).map(x=>Math.pow(x/255,2.2)*gain);
   if(light.item.lightType==="ambient"){for(let k=0;k<3;k++)ambient[k]+=c[k];}
   else if(light.item.lightType==="directional"){
    const d=direction3(p);
    direct.push({direction:[-d[0],d[1],-d[2]],color:c,gain});
   }
  }
  direct.sort((a,b)=>b.gain-a.gain);
  const illumination={ambient,direct:direct.slice(0,2).map(({direction,color})=>({direction,color}))};
  if(row.volume&&row.item.props.fogCloudShadows){
   const cloudRows=lights.filter(light=>sameWorld(light)&&light.item.props.enabled&&light.item.props.ambientMode==="cloud"
    &&affectsRow(light,row.id,row.layer));
   const weatherFor=(r,p,t)=>r.weatherCondensation?weatherField.condensedCloud(r,p,t):weatherField.cloudPosition(lights,r,p,t);
   return {...row,skyIllumination:illumination,cloudShadows:cumulus.shadowSources(cloudRows,weatherFor)};
  }
  if(row.volume||row.item.props.fogProfile==="height")return {...row,skyIllumination:illumination};
  const p=row.item.props,base=rgb(p.color);
  const color="#"+base.map((x,k)=>{
   const energy=ambient[k]+illumination.direct.reduce((s,l)=>s+l.color[k]*.25,0);
   return Math.round(clamp(x*Math.pow(Math.max(0,energy),1/2.2),0,255)).toString(16).padStart(2,"0");
  }).join("");
  return {...row,item:{...row.item,props:{...p,color}}};
 });
}
// Local particle fog uses world Y-up; ordinary light positions/directions use legacy Y-down.
// Select at most two overlapping tubes per receiver; no new direct lights or global fog veil.
function fluorescentFogRows(fogs,lights){
 return fogs.map(row=>{
  if(!row.volume||!row.item.props.enabled||!(row.item.props.intensity>0))return row;
  const v=row.volume,center=[v.fogX,v.fogY,v.fogZ],half=[v.fogWidth/2,v.fogHeight/2,v.fogDepth/2],sources=[];
  for(const light of lights){
   const p=light.item.props;
   if(light.item.lightType!=="fluorescent"||customVolume(p)||!p.enabled||!(p.intensity>0)||!(p.tubeFogStrength>0)||!affectsRow(light,row.id,row.layer))continue;
   const range=effectiveRange(p),gain=clamp(p.intensity/100*p.tubeFogStrength/100,0,4);
   if(!(range>0&&Number.isFinite(range)&&gain>0))continue;
   const d=direction3(p),axis=[d[0],-d[1],d[2]],origin=[p.x,-p.y,p.z],length=p.tubeLength/2;
   if(center.some((x,i)=>Math.abs(x-origin[i])>half[i]+Math.abs(axis[i])*length+range))continue;
   sources.push({id:light.id,origin,axis,halfLength:length,range,falloff:clamp(p.falloff,.1,8),gain,color:rgb(p.color).map(x=>Math.pow(x/255,2.2))});
  }
  if(!sources.length)return row;
  sources.sort((a,b)=>b.gain-a.gain||a.id-b.id);
  return {...row,tubeIllumination:sources.slice(0,2)};
 });
}
// Global fog uses the existing native volume pass, not the local particle fog overlay.
// Bounds are in tube-local units. A tube's visual geometry is independent of scattering.
function fluorescentVolume(row,fogs){
 const p=row.item.props;
 if(row.item.lightType!=="fluorescent"||customVolume(p)||!p.enabled||!(p.intensity>0)||!(p.tubeGlobalFogStrength>0))return null;
 const medium=volumetricFog(fogs.filter(f=>!f.volume&&affectsRow(row,f.id,f.layer)));
 const radius=effectiveRange(p),half=p.tubeLength/2,range=2*(half+radius);
 if(!medium||!(radius>0&&Number.isFinite(range)&&half>0))return null;
 return {...volumeMediumForRange(medium,radius),range,tubeRadius:radius,tubeHalfLength:half,
  tubeFalloff:clamp(p.falloff,.1,8),strength:volumeLightStrength(p.intensity,p.tubeGlobalFogStrength),shadowStrength:0};
}
function fogDensity(rows){return 1-rows.reduce((remain,row)=>row.item.lightType==="fog"&&row.item.props.enabled?remain*Math.exp(-Math.max(0,row.item.props.intensity)/450):remain,1);}
// Volume mode is opt-in. Combine active media using optical-depth weights.
function volumetricFog(rows){
 let weight=0,anisotropy=0,multipleScattering=0,worldWeight=0,inverseReference=0;
 for(const {item} of rows){
  const p=item.props;
  if(item.lightType!=="fog"||!p.enabled||p.fogMode!=="volume"||!(p.intensity>0))continue;
  const w=Math.min(1e6,p.intensity)/450;
  weight+=w;anisotropy+=w*Math.max(-.8,Math.min(.8,p.fogAnisotropy??.35));
   if(Number.isFinite(p.fogVolumeReference)&&p.fogVolumeReference>0){worldWeight+=w;inverseReference+=w/clamp(p.fogVolumeReference,100,100000);}
  multipleScattering+=w*clamp(Number.isFinite(p.fogMultipleScattering)?p.fogMultipleScattering/100:0,0,1);
 }
 return weight>0?{density:1-Math.exp(-weight),anisotropy:anisotropy/weight,multipleScattering:multipleScattering/weight,...(worldWeight>0?{worldFraction:worldWeight/weight,worldInverseReference:inverseReference/weight}:{})}:null;
}
// Convert the opt-in world component to the existing beam-normalized metric.
 // The normalized segment ds times the beam range equals project-space length.
 // Mixed legacy/world fog retains the legacy fraction; cap extreme optical depth.
 function volumeMediumForRange(medium,range){
  if(!medium||!(medium.worldFraction>0)||!Number.isFinite(range)||range<=0)return medium;
  const scale=1-medium.worldFraction+range*medium.worldInverseReference;
  return {...medium,density:clamp(medium.density*scale,0,32)};
 }
 // Exponential-squared distance haze; reference distance in project units.
const usesBeam=p=>["medium","air","both"].includes(p.volumeMode);
const customVolume=p=>usesBeam(p)||p.volumeMode==="off";
const qualitySteps={draft:8,standard:16,fine:32};
function beamSettings(row,fixed){
 const p=row.item.props;
 const density=p.volumeMode==="medium"?0:(p.volumeDensity??100)/100000;
 return {scene:p.volumeMode!=="air",density,g:p.volumeAnisotropy||0,haze:row.mask?0:density*(p.volumeHaze||0)/100,
  albedo:1-(p.volumeAbsorption??10)/100,edge:(p.volumeEdge||0)/100,spread:(p.volumeSpread||0)/100,
  profile:({smooth:1,focus:2})[p.volumeProfile]||0,shadows:p.volumeShadows!==false,
  steps:qualitySteps[fixed?p.volumeExport:p.volumePreview]||16,
  radius:Math.max(0,(p.emitterSize||0)/2),
  ...(row.mask?{paths:[row.mask,...(row.extraMasks||[])]}:{})};
}
// Convert editor lights to finite source geometry in world space. A line uses
// a continuous segment here so a single tube cannot consume five light slots.
function beamSource(row,fixed){
 const {lightType:type,props:p}=row.item,beam=beamSettings(row,fixed);
 const kind={point:0,spot:1,directional:2,area:3,mirrorBall:5,fluorescent:6}[type];
 const d=direction3(p),angle=axis(p)-Math.PI/2,reach=effectiveRange(p);
 const half=type==="area"?Math.hypot(p.width,p.height)/2:kind===6?p.tubeLength/2:0;
 const shape=kind===3?[p.width/2,p.height/2,Math.cos(angle),Math.sin(angle)]:
  kind===5?[p.dotSize,Math.min(32,p.dotCount),mirrorPhase(p,row.time||0),p.dotCount]:[half,0,0,0];
 const tint=rgb(p.volumeTint||"#ffffff");
 return {id:row.id,layer:row.layer,world:row.fogWorld||0,scope:p.targetMode,ids:p.targetIds,beam,
  pos:[p.x||0,-(p.y||0),p.z||0],range:kind===2?1e8:reach+half,reach,kind,shape,
  aim:[d[0],-d[1],d[2]],cone:Math.cos((p.angle||45)*radians/2),
  inner:Math.cos((p.angle||45)*radians/2*(1-(p.softness||0)/100)),
  mirror:kind===5?[p.colorMode==="rainbow"?2:p.colorMode==="multi"?1:0,(row.time||0)*p.colorSpeed*60,0,0]:[0,0,0,0],
  color:rgb(p.color).map((v,i)=>v*tint[i]/65025),gain:volumeLightStrength(p.intensity,p.volumeStrength),
  legacy:0,falloff:(p.falloff??2)*(p.volumeDecay??1),rank:p.intensity*p.volumeStrength/100};
}
function beamReceiver(light,layers){
 const b=light.beam;
 let best=-1;
 for(let i=0;i<Math.min(8,layers.length);i++){
  const layer=layers[i],scope=layer.pointScope;
  if(light.world&&layer.world&&light.world!==layer.world)continue;
  if(!layer.density&&!b.density)continue;
  if(!scope)continue;
  if(layer.density&&(light.scope==="selected"&&!String(light.ids).split(",").includes(String(scope.id))||
    light.scope==="items"&&light.layer<=scope.layer))continue;
  if(best<0||layer.density>layers[best].density)best=i;
 }
 return best;
}
function depthFog(rows,lights=[],occluders=[],fixed=false){
 let extinction=0,color=[0,0,0];const layers=[];
 const explicit=lights.some(r=>usesBeam(r.item.props));
 for(const row of rows){
  const {item}=row;
  const p=item.props;
  if(item.lightType!=="fog"||!p.enabled||p.fogMode!=="volume"||!(p.intensity>0))continue;
  const distance=Math.max(100,Math.min(100000,p.fogDistance??3000));
  // Scale the optical thickness, not the fog color or the beam density.
  const surface=clamp(Number.isFinite(p.fogSurfaceStrength)?p.fogSurfaceStrength/100:1,0,1);
  const w=Math.min(1e6,p.intensity)/450/(distance*distance)*surface;
  const rgbValue=rgb(p.color);
  extinction+=w;color=color.map((v,i)=>v+rgbValue[i]*w);
  const height=p.fogProfile==="height",illum=row.skyIllumination,source=illum?.direct?.[0];
  layers.push({world:row.fogWorld||0,density:Math.sqrt(w),base:height?(p.fogBaseHeight??0):0,
   lightGain:clamp((p.fogLightGain??100)/100,0,8),scale:height?Math.max(1,p.fogHeightScale??1400):0,variation:height?clamp((p.fogVariation??35)/100,0,1):0,
   noiseScale:Math.max(1,p.fogVariationScale??700),
   offset:[(p.fogDriftX??0)*(row.time||0),(p.fogDriftZ??0)*(row.time||0)],color:rgbValue,
   ...((height||explicit)?{pointScope:{id:row.id,layer:row.layer,g:clamp(p.fogAnisotropy??.35,-.8,.8),world:row.fogWorld||0,universal:height&&!!p.fogSceneLights,shadows:!!p.fogSceneShadows,external:row.fogExternal||[]}}:{}),
   ...(illum?{ambient:illum.ambient,...(source?{sun:{direction:source.direction,color:source.color,g:clamp(p.fogAnisotropy??.35,-.8,.8)}}:{})}:{})});
 }
 const beams=lights.filter(r=>!r.skyPreviewOnly&&usesBeam(r.item.props)&&r.item.props.enabled&&
  r.item.props.intensity>0&&r.item.props.volumeStrength>0).map(r=>beamSource(r,fixed));
 if(!extinction){
  if(!beams.some(b=>b.beam.density>0))return null;
  layers.length=0;
  layers.push({density:0,scale:1e9,base:1e9,variation:0,noiseScale:1,offset:[0,0],color:[0,0,0],
   world:beams[0].world,pointScope:{world:beams[0].world,g:0,shadows:true}});
 }
 const result={density:Math.sqrt(extinction),color:!extinction?"#000000":"#"+color.map(v=>Math.min(255,Math.round(v/extinction+1e-10)).toString(16).padStart(2,"0")).join("")};
 if(layers.some(l=>l.scale>0)||beams.length){
  // Scene point lights can scatter through height fog regardless of timeline
  // ordering. Explicit target lists still restrict the receiving fog item.
  const universal=layers.some(l=>l.pointScope?.universal);
  const points=lights.flatMap(r=>{
   const p=r.item.props,type=r.item.lightType;
   if(r.skyPreviewOnly||r.mask||customVolume(p))return [];
   if(!p.enabled||!(p.intensity>0))return [];
   if(!["point","spot","directional","area","fluorescent","ambient","mirrorBall"].includes(type))return [];
   if(type==="ambient"&&p.ambientMode!=="normal")return [];
   const legacy=type==="point"&&p.volumeStrength>0;
   if(!universal&&!legacy)return [];
   const samples=type==="fluorescent"?fluorescentSamples(r):[r];
   return samples.map(sample=>{
    const v=sample.item.props,t=sample.item.lightType,d=direction3(v);
    const reach=effectiveRange(v),angle=axis(v)-Math.PI/2;
    const range=t==="directional"||t==="ambient"?1e8:t==="area"?reach+Math.hypot(v.width,v.height)/2:reach;
    return {id:r.id,layer:r.layer,world:r.fogWorld||0,scope:p.targetMode,ids:p.targetIds,
     pos:[v.x||0,-(v.y||0),v.z||0],range,color:rgb(v.color).map(n=>n/255),
     gain:universal?strength(v.intensity):volumeLightStrength(v.intensity,v.volumeStrength),
     legacy:t==="point"&&type==="point"?volumeLightStrength(v.intensity,v.volumeStrength):0,
     kind:t==="spot"?1:t==="directional"?2:t==="area"?3:t==="ambient"?4:t==="mirrorBall"?5:0,
     shape:t==="area"?[v.width/2,v.height/2,Math.cos(angle),Math.sin(angle)]:
      t==="mirrorBall"?[v.dotSize,Math.min(32,v.dotCount),mirrorPhase(v,r.time||0),v.dotCount]:[0,0,0,0],
     mirror:t==="mirrorBall"?[v.colorMode==="rainbow"?2:v.colorMode==="multi"?1:0,(r.time||0)*v.colorSpeed*60,0,0]:[0,0,0,0],
     reach,
     aim:[d[0],-d[1],d[2]],cone:Math.cos((v.angle||45)*radians/2),
     inner:Math.cos((v.angle||45)*radians/2*(1-(v.softness||0)/100)),
     falloff:Math.max(.1,v.falloff||2),rank:p.intensity/samples.length};
   });
  });
  if(universal){
   for(const l of layers)for(const v of l.pointScope?.external||[]){
    if(!["point","spot","directional"].includes(v.type))continue;
    points.push({world:l.pointScope.world,id:"glb:"+v.position.join(","),layer:l.pointScope.layer,scope:"selected",ids:String(l.pointScope.id),
     pos:v.position,range:v.type==="directional"?1e8:Math.min(v.range,1000000),
     color:v.color,gain:clamp((v.sourceGain||0)*65536,0,16),legacy:0,
     kind:v.type==="spot"?1:v.type==="directional"?2:0,aim:v.aim||[0,0,-1],
     cone:Math.cos(v.cone||Math.PI/4),inner:Math.cos((v.cone||Math.PI/4)*(1-(v.penumbra||0))),
     falloff:Math.max(.1,v.decay||2),rank:clamp((v.sourceGain||0)*65536,0,16)});
   }
  }
  for(const light of beams){
   const i=beamReceiver(light,layers);
   if(i<0)continue;
   light.beam.layer=i;points.push(light);
  }
  points.sort((a,b)=>Number(!!b.beam)-Number(!!a.beam)||b.rank-a.rank||String(a.id).localeCompare(String(b.id)));
  points.splice(universal||beams.length?8:4);
  // The dedicated medium is per beam. Its optional veil is shared by maximum
  // density, so adding more lamps cannot repeatedly fog the background.
  if(points.some(p=>p.beam)){
   result.beams=true;result.haze=Math.max(...points.map(p=>p.beam?.haze||0));
   result.resolution=Math.max(...points.map(p=>p.beam?.steps===32?256:p.beam?.steps===8?96:128));
  }
  for(const l of layers){
   if(!l.pointScope)continue;
   l.points=points.map(p=>p.beam?Number(p.beam.layer===layers.indexOf(l)):(!l.pointScope.world||!p.world||l.pointScope.world===p.world)&&(l.pointScope.universal||p.legacy>0)&&(p.scope==="scene"||p.scope==="items"&&p.layer>l.pointScope.layer||
    p.scope==="selected"&&String(p.ids||"").split(",").includes(String(l.pointScope.id)))?1:0);
   l.allowShadows=l.pointScope.shadows!==false;l.universal=l.pointScope.universal;l.world=l.pointScope.world;l.lightG=l.pointScope.g;l.shadows=!!l.pointScope.universal&&!!l.pointScope.shadows;delete l.pointScope;
  }
  if(points.length)result.points=points;
  if(occluders.length&&(layers.some(l=>l.shadows)||points.some(p=>p.beam?.shadows)))
   result.occluders=occluders.filter(t=>!t.world||layers.some(l=>!l.world||l.world===t.world)).slice(0,256);
  // Bound shader work. Additional media retain their integrated homogeneous
  // extinction and color in the last slot.
  if(layers.length>8){
   const rest=layers.splice(7),weight=rest.reduce((s,l)=>s+l.density*l.density,0);
   const tint=[0,1,2].map(i=>rest.reduce((s,l)=>s+l.color[i]*l.density*l.density,0)/(weight||1));
   layers.push({...rest[0],density:Math.sqrt(weight),base:0,scale:0,variation:0,noiseScale:1,offset:[0,0],color:tint});
  }
  result.layers=layers;
 }
 return result;
}
function fogAppearance(rows){
 let alpha=0,color=[0,0,0];
 for(const {item} of rows){if(item.lightType!=="fog"||!item.props.enabled)continue;const a=1-Math.exp(-Math.max(0,item.props.intensity)/450),next=alpha+(1-alpha)*a,c=rgb(item.props.color);
  if(next>0)color=color.map((v,i)=>(v*alpha*(1-a)+c[i]*a)/next);alpha=next;}
 return {color:color.map(Math.round),alpha};
}
// Volume light haze and bounded fog must not also get a flat veil.
function legacyFogAppearance(rows){return fogAppearance(rows.filter(row=>!row.volume&&row.item.props.fogMode!=="volume"));}
function rgb(hex){return [1,3,5].map(i=>parseInt(hex.slice(i,i+2),16));}
function rgba(c,a){return "rgba("+c.join(",")+","+clamp(a,0,1)+")";}
function hsv(h){const f=n=>{const k=(n+h/60)%6;return Math.round(255*(1-Math.max(0,Math.min(k,4-k,1))));};return [f(5),f(3),f(1)];}
// A fixed silver mosaic: dark grout, alternating reflective-looking tiles.
function mirrorTileColor(u,v){
 const x=((u%1)+1)%1*32,y=clamp(v,0,.999999)*16,i=Math.floor(x),j=Math.floor(y);
 if(x-i<.065||y-j<.065)return [43,50,61];
 const n=((i*73+j*151+i*j*31)%101)/100;
 const shade=Math.round(90+165*n);
 return [shade,Math.min(255,shade+7),Math.min(255,shade+15)];
}
let ballCanvas;
function drawMirrorBall(ctx,x,y,diameter,p,t,opacity,viewYaw=0){
 if(!(diameter>0&&opacity>0))return;
 const size=96;
 ballCanvas??=document.createElement("canvas");
 if(ballCanvas.width!==size||ballCanvas.height!==size){ballCanvas.width=ballCanvas.height=size;}
 const c=ballCanvas.getContext("2d"),image=c.createImageData(size,size),data=image.data;
 const yaw=(((p.rotationY||0)+t*p.spinSpeed-viewYaw)%360)*radians,pitch=((p.rotationX||0)%360)*radians,roll=((p.rotationZ||0)%360)*radians;
 for(let j=0;j<size;j++)for(let i=0;i<size;i++){
  const nx=2*(i+.5)/size-1,ny=1-2*(j+.5)/size,r2=nx*nx+ny*ny;if(r2>=1)continue;
  const nz=Math.sqrt(1-r2),xx=nx*Math.cos(roll)+ny*Math.sin(roll),yy=-nx*Math.sin(roll)+ny*Math.cos(roll);
  const y1=yy*Math.cos(pitch)+nz*Math.sin(pitch),z1=-yy*Math.sin(pitch)+nz*Math.cos(pitch);
  const x2=xx*Math.cos(yaw)-z1*Math.sin(yaw),z2=xx*Math.sin(yaw)+z1*Math.cos(yaw);
  const tile=mirrorTileColor(Math.atan2(z2,x2)/(2*Math.PI)+.5,Math.acos(clamp(y1,-1,1))/Math.PI);
  const shade=.55+.45*Math.max(0,(-nx+ny+nz)/Math.sqrt(3)),k=(j*size+i)*4;
  for(let ch=0;ch<3;ch++)data[k+ch]=Math.round(tile[ch]*shade);
  data[k+3]=255;
 }
 c.putImageData(image,0,0);
 ctx.save();ctx.globalCompositeOperation="source-over";ctx.globalAlpha=clamp(opacity,0,1);
 ctx.drawImage(ballCanvas,x-diameter/2,y-diameter/2,diameter,diameter);ctx.restore();
}
function mirrorPhase(p,t){return axis(p)+(t*p.spinSpeed%360)*radians;}
function mirrorDepthGain(dz,r,falloff){return Math.pow(clamp(1-(dz/r)**2,0,1),Math.max(.1,falloff)*.5);}
function radial(ctx,x,y,r,c,a,falloff){
 const g=ctx.createRadialGradient(x,y,0,x,y,r);
 for(let i=0;i<=8;i++){const u=i/8;g.addColorStop(u,rgba(c,a*Math.pow(1-u,Math.max(.1,falloff))));}
 ctx.fillStyle=g;ctx.fillRect(x-r,y-r,2*r,2*r);
}
function axis(p){
 const a=((p.rotationZ||0)%360)*radians,b=((p.rotationX||0)%360)*radians,c=((p.rotationY||0)%360)*radians;
 // Local +Y direction, rotated about X/Y/Z.
 const x=Math.sin(c)*Math.sin(b),y=Math.cos(b);
 const dx=x*Math.cos(a)-y*Math.sin(a),dy=x*Math.sin(a)+y*Math.cos(a);
 return Math.hypot(dx,dy)<1e-6?a+Math.PI/2:Math.atan2(dy,dx);
}
// Shared visual-only glow along the tube. Bounded independently of the five illumination samples.
// Endpoint samples have half weight. Do not modify the illumination range or stored intensity.
function fluorescentBloom(p,opacity){
 if(!p.enabled||!p.emitterVisible||!(opacity>0)||!(p.tubeBloomStrength>0)||!(p.tubeLength>0)||!(p.emitterSize>0))return [];
 const radius=p.emitterSize*clamp(p.tubeBloomRadius??250,75,600)/100;
 const count=Math.max(2,Math.min(24,Math.ceil(p.tubeLength/(radius*.65))+1));
 const spacing=p.tubeLength/(count-1),gain=Math.min(1,opacity)*clamp(p.tubeBloomStrength/100,0,1)*Math.min(1,spacing/radius);
 return Array.from({length:count},(_,i)=>({offset:(i/(count-1)-.5)*p.tubeLength,radius,opacity:gain*(i===0||i===count-1?.5:1)}));
}
// Camera-controlled emission-only glow. Radius is measured in output pixels,
// converted to world units at the emitter center; two bounded radial lobes.
// Preserve spatial sampling first, then spend spare sprite budget on additive
// radiance. Short tubes must not lose all their energy as radius increases.
// Camera-only emission multiplier; direct illumination is unchanged.
function bloomExposure(rig){return Number.isFinite(rig?.bloomExposure)?clamp(rig.bloomExposure/100,1,16):1;}
function cameraBloomActive(type,rig){return ["point","spot","area","fluorescent"].includes(type)&&rig.bloomStrength>0;}
// Bare tube surface bloom uses the actual projected cylinder. Keep the
// legacy analytic samples for unsupported scenes; radius remains output px.
function tubeSurfaceBloomPlan(p,rig){
 if(!rig||!cameraBloomActive("fluorescent",rig)||!p.enabled||!p.emitterVisible||
    !(p.intensity>0)||!(p.emitterStrength>0)||!(p.tubeLength>0)||!(p.emitterSize>0)||
    p.fixtureType!=="none"||p.glassMaterial&&p.glassOpacity<100||
    ![rig.bloomStrength,rig.bloomRadius,rig.bloomThreshold].every(Number.isFinite))return null;
 const threshold=clamp(rig.bloomThreshold/100,0,1),exposure=bloomExposure(rig);
 const radiance=strength(p.intensity),gain=clamp(rig.bloomStrength/100,0,4)*clamp((p.bloomContribution??100)/100,0,2);
 if(threshold>=1||!(gain>0)||!(radiance*exposure>threshold))return null;
 return {radius:clamp(rig.bloomRadius,4,400),gain,threshold,exposure,radiance,color:p.color};
}
function cameraBloomSamples(type,p,rig,scale,linear=false){
 if(!cameraBloomActive(type,rig)||!p.enabled||!p.emitterVisible||!(p.intensity>0)||!(scale>0&&Number.isFinite(scale)))return [];
 const luminance=strength(p.intensity)*bloomExposure(rig),threshold=clamp(rig.bloomThreshold/100,0,1);
 const excess=threshold>=1?0:Math.max(0,(luminance-threshold)/(1-threshold));
 const gain=excess*clamp(rig.bloomStrength/100,0,4)*clamp((p.bloomContribution??100)/100,0,2);
 if(!(gain>0))return [];
 const length=type==="fluorescent"?p.tubeLength:0,outer=clamp(rig.bloomRadius,4,400)/scale;
 if(!Number.isFinite(outer)||!(outer>0))return [];
 const samples=[];
 for(const [factor,weight] of [[.4,1],[1,.65]]){
  const radius=outer*factor;
  const count=length>radius*.55?Math.max(2,Math.min(16,Math.ceil(length/(radius*.55))+1)):1;
  const spacing=count>1?length/(count-1):radius;
  // Trapezoidal endpoints sum to count-1. Keep at least one point's
  // worth of energy for a tube shorter than the halo radius.
  const density=count===1?1:Math.min(1,Math.max(spacing/radius,1/(count-1)));
  const peak=gain*weight*density;
  const passes=Math.min(Math.floor(16/count),Math.max(1,Math.ceil(peak)));
  for(let i=0;i<count;i++){
   const offset=count===1?0:(i/(count-1)-.5)*length;
   const energy=peak*(count>1&&(i===0||i===count-1)?.5:1);
   if(linear){samples.push({offset,radius,energy});continue;}
   const opacity=Math.min(1,energy/passes);
   // Keep the legacy profile at 100% exposure. Above that, preserve excess
   // energy as a bounded soft-knee radial profile instead of extra sprites.
   const profile=bloomExposure(rig)>1&&energy>passes?clamp(Math.floor(4*Math.log2(energy/passes)),0,28):0;
   for(let pass=0;pass<passes;pass++)samples.push({offset,radius,opacity,...(profile?{profile}:{})});
  }
 }
 return samples;
}
// Only explicitly luminous effect families enter the camera particle bloom.
// Bright snow, smoke, paper and generic sprite textures are not emission.
function particleBloomPlan(p,rig){
 if(!p||!(p.opacity>0)||!rig||![rig.bloomStrength,rig.bloomRadius,rig.bloomThreshold].every(Number.isFinite)||!(rig.bloomStrength>0)||rig.bloomThreshold>=100)return null;
 const luminous=["explosion","flame","lightning","sparkle","stars","aura","magicCircle","lightPillar"].includes(p.type)||
  p.type==="minecraftBillboard"&&["flame","spark","portal"].includes(p.motion);
 const controlled=["fireflies","dissolveLight","dissolveDigital","dissolveRebuild"].includes(p.type);
 const contribution=luminous?1:controlled&&Number.isFinite(p.glow)?clamp(p.glow/100,0,1):0;
 if(!(contribution>0))return null;
 const exposure=bloomExposure(rig);
 return {radius:clamp(rig.bloomRadius,4,400),gain:clamp(rig.bloomStrength/100,0,4)*contribution,threshold:clamp(rig.bloomThreshold/100,0,1),...(exposure!==1?{exposure}:{})};
}
// First material path: a uniformly emissive, opaque V6 silhouette.
// Do not mistake mixed emissive faces or existing decorative pixels for emission.
function materialBloomPlan(p,rig){
 if(!p||!(p.emission>0)||p.opacity!==100||p.transmission>0||
    !/^#[0-9a-f]{6}$/i.test(p.emissionColor)||!Number.isFinite(rig?.bloomRadius)||!(rig.bloomStrength>0))return null;
 const exposure=bloomExposure(rig),threshold=clamp(rig.bloomThreshold/100,0,1),emission=clamp(p.emission/100,0,1)*exposure;
 const radiance=threshold<1?Math.max(0,(emission-threshold)/(1-threshold)):0,gain=clamp(rig.bloomStrength/100,0,4);
 if(!(gain*radiance>0))return null;
 // Uniform emission is a scalar linear radiance times silhouette alpha.
 return {color:p.emissionColor,radius:clamp(rig.bloomRadius,4,400),gain:exposure===1?gain*radiance:gain,...(exposure!==1?{radiance}:{})};
}
function captionBloomPlan(p,rig){
 if(!p?.text3D||p.outerGlowStrength>0||p.shadowStrength>0||p.highlightStrength>0||
    (p.faceMaterialMode!=="common"&&(p.sidePbrOverride||p.bevelPbrOverride)))return null;
 return materialBloomPlan(p,rig);
}
// Uniform planar material emission, independent of the media texture.
function imageBloomPlan(p,rig){
 if(!p||p.text3D||p.reflectionStrength>0)return null;
 return materialBloomPlan(p,rig);
}
// Called only after existing native-plane eligibility and readiness checks.
// Keep shadow/refraction passes and unsupported plane kinds unchanged.
function nativePlaneBloomPlan(kind,p,rig,exposure,shadows,nativeRefraction=false){
 if(!["image","video","caption","canvas"].includes(kind)||nativeRefraction||
    !Array.isArray(exposure)||exposure.some(e=>e.shadow)||shadows?.shadowScope?.length)return null;
 return imageBloomPlan(p,rig);
}
function fluorescentBloomAlpha(r){return r>=1?0:.42*Math.exp(-r*r*5.5)*(1-Math.pow(r,8));}
// Quarter-octave profiles share one kernel between Canvas and native sprites.
// Fixed radius/support and a soft knee; 0 is exactly the legacy profile.
function cameraBloomAlpha(r,profile=0){
 const alpha=fluorescentBloomAlpha(r);
 return profile>0?-Math.expm1(Math.pow(2,clamp(profile,0,28)/4)*Math.log1p(-alpha)):alpha;
}
// Bounded line source approximation shared by CPU and native point-light paths.
function fluorescentSamples(row){
 if(row.item.lightType!=="fluorescent")return [row];
 const p=row.item.props;
 if(!p.enabled||!(p.intensity>0))return [];
 const d=direction3(p),range=effectiveRange(p),count=5;
 return Array.from({length:count},(_,i)=>{
  const k=(i/(count-1)-.5)*p.tubeLength;
  return {...row,item:{lightType:"point",props:{...p,x:p.x+k*d[0],y:p.y+k*d[1],z:p.z+k*d[2],intensity:p.intensity/count,range,autoRange:false,emitterVisible:false,shadows:!!p.shadows&&i===2,giStrength:p.giStrength??0}}};
 });
}
function drawOne(ctx,item,t,w,h,scale=1,budget=512){
 if(item.lightType==="fluorescent"){for(const row of fluorescentSamples({item,time:t}))drawOne(ctx,row.item,t,w,h,scale,budget);return 0;}
 const p=item.props,c=rgb(p.color),a=strength(p.intensity);if(!p.enabled||a===0)return 0;
 const x=w/2+(p.x||0)*scale,y=h/2+(p.y||0)*scale,r=Math.max(1,(effectiveRange(p)||1)*scale),dir=axis(p);
 ctx.save();try{
 switch(item.lightType){
 case "ambient":ctx.fillStyle=rgba(c,a);ctx.fillRect(0,0,w,h);break;
 case "point":radial(ctx,x,y,r,c,a,p.falloff);break;
 case "spot":{
  const half=p.angle*radians/2,soft=p.softness/100,n=24;
  // Disjoint angular strips avoid over-brightening feathered edges.
  for(let i=0;i<n;i++){
   const lo=-half+2*half*i/n,hi=-half+2*half*(i+1)/n,u=Math.abs((lo+hi)/2)/half;
   const feather=soft?clamp((1-u)/soft,0,1):1;
   ctx.save();ctx.beginPath();ctx.moveTo(x,y);ctx.arc(x,y,r,dir+lo,dir+hi);ctx.closePath();ctx.clip();radial(ctx,x,y,r,c,a*feather,p.falloff);ctx.restore();
  }break;}
 case "directional":{
  const dx=Math.cos(dir),dy=Math.sin(dir),extent=Math.abs(dx)*w/2+Math.abs(dy)*h/2;
  const g=ctx.createLinearGradient(w/2-dx*extent,h/2-dy*extent,w/2+dx*extent,h/2+dy*extent);
  g.addColorStop(0,rgba(c,a));g.addColorStop(1,rgba(c,a*.25));ctx.fillStyle=g;ctx.fillRect(0,0,w,h);break;}
 case "area":{
  const rx=Math.max(1,p.width*scale/2+r),ry=Math.max(1,p.height*scale/2+r);
  ctx.translate(x,y);ctx.rotate(dir-Math.PI/2);ctx.scale(rx,ry);radial(ctx,0,0,1,c,a,p.falloff);break;}
 case "mirrorBall":{
  const n=Math.min(p.dotCount,Math.max(0,budget)),base=mirrorPhase(p,t);
  for(let j=0;j<n;j++){
   const i=Math.floor(j*p.dotCount/n),q=(i+.5)/p.dotCount,theta=i*2.399963229728653+base,dist=r*Math.sqrt(q);
   const dot=Math.max(.7,p.dotSize*scale),shade=a*Math.pow(1-q,Math.max(.1,p.falloff)*.5);
   const col=p.colorMode==="single"?c:hsv((i*137.508+(p.colorMode==="rainbow"?t*p.colorSpeed*60:0))%360).map((v,j)=>Math.round(v*c[j]/255));
   radial(ctx,x+Math.cos(theta)*dist,y+Math.sin(theta)*dist,dot,col,shade,1);
  }return n;}
 }
 return 0;
 }finally{ctx.restore();}
}
function draw(ctx,lights,w,h,projectWidth){
 ctx.clearRect(0,0,w,h);ctx.save();try{
  ctx.globalCompositeOperation="screen";let budget=1024;
  for(const row of lights){const item=row.item;if(!item.props.enabled||!item.props.intensity)continue;budget-=drawOne(ctx,item,row.time,w,h,w/projectWidth,budget);}
 }finally{ctx.restore();}
}
function direction3(p){
 const a=((p.rotationZ||0)%360)*radians,b=((p.rotationX||0)%360)*radians,c=((p.rotationY||0)%360)*radians;
 const x=Math.sin(c)*Math.sin(b),y=Math.cos(b);
 return [x*Math.cos(a)-y*Math.sin(a),x*Math.sin(a)+y*Math.cos(a),Math.cos(c)*Math.sin(b)];
}
// The celestial source lies opposite the direction of incoming light.
// Transform a direction (not a world point), canceling camera translation.
// For orthographic scenes use a virtual sky FOV; the disk is at infinity.
function celestialProjection(p,rig,width,height,viewPoint){
 if(!p?.enabled||!(p.intensity>0)||p.celestialVisible===false||!["sun","moon"].includes(p.directionalMode)||!(p.celestialOpacity>0)||![width,height].every(n=>Number.isFinite(n)&&n>0))return null;
 const d=direction3(p),origin={x:rig.x,y:-rig.y,z:rig.z},a=viewPoint(origin,rig),b=viewPoint({x:origin.x-d[0],y:origin.y-d[1],z:origin.z-d[2]},rig);
 const dx=b.x-a.x,dy=b.y-a.y,dz=b.distance-a.distance;
 if(!(dz>.001))return null;
 const f=height/(2*Math.tan(rig.fov*radians/2))*rig.zoom/100;
 const r=f*Math.tan(clamp(p.celestialSize,.1,30)*radians/2),x=width/2+f*dx/dz,y=height/2+f*dy/dz;
 if(![x,y,r].every(Number.isFinite)||!(r>0)||x+r*4<0||x-r*4>width||y+r*4<0||y-r*4>height)return null;
 return {x,y,r};
}
// Shared camera kernel: visual opacity and illuminated fraction only.
function celestialBloomSamples(p,rig,linear=false){
 if(!p?.enabled||p.celestialVisible===false||!["sun","moon"].includes(p.directionalMode)||!(p.intensity>0)||!(p.celestialOpacity>0))return [];
 const phase=p.directionalMode==="moon"?(1-Math.cos(clamp(p.moonPhase,0,100)*2*Math.PI/100))/2:1;
 const visible=clamp(p.celestialOpacity/100,0,1)*phase;
 if(!(visible>0))return [];
 return cameraBloomSamples("point",{...p,emitterVisible:true},{...rig,bloomStrength:rig.bloomStrength*visible},1,linear);
}
function paintCelestialBloom(ctx,p,rig,q,scale,tint){
 if(!q)return false;
 const samples=celestialBloomSamples(p,rig);
 if(!samples.length)return false;
 const x=q.x*scale,y=q.y*scale;
 ctx.save();ctx.globalCompositeOperation="lighter";
 for(const sample of samples){
  const radius=sample.radius*scale,g=ctx.createRadialGradient(x,y,0,x,y,radius),stops=sample.profile?16:8;
  for(let i=0;i<=stops;i++){const u=i/stops;g.addColorStop(u,tint+Math.round(255*cameraBloomAlpha(u,sample.profile)).toString(16).padStart(2,"0"));}
  ctx.fillStyle=g;ctx.globalAlpha=sample.opacity;ctx.fillRect(x-radius,y-radius,2*radius,2*radius);
 }
 ctx.restore();return true;
}
const moonTextures=new Map();
function moonLight(x,y,phase){
 const z=Math.sqrt(Math.max(0,1-x*x-y*y)),angle=2*Math.PI*clamp(phase,0,100)/100;
 return Math.max(0,x*Math.sin(angle)-z*Math.cos(angle));
}
function moonTexture(doc,phase,daylight=0){
 const phaseKey=Math.round(phase*2)/2,day=Math.round(clamp(daylight,0,1)*16)/16,key=phaseKey+":"+day;
 if(moonTextures.has(key))return moonTextures.get(key);
 const c=doc.createElement("canvas");c.width=c.height=160;
 const ctx=c.getContext("2d");if(!ctx)return null;
 const img=ctx.createImageData(160,160);
 const craters=[[-.39,-.31,.25,.24],[.30,.20,.30,.21],[.34,-.48,.13,.18],[-.15,.46,.16,.21],[-.66,.12,.12,.16],[.06,-.16,.10,.14]];
 for(let iy=0;iy<160;iy++)for(let ix=0;ix<160;ix++){
  const x=(ix+.5)/80-1,y=(iy+.5)/80-1,r=Math.hypot(x,y);
  if(r>1)continue;
  const z=Math.sqrt(Math.max(0,1-r*r)),light=moonLight(x,y,phaseKey);
  let albedo=.88+.045*Math.sin(x*71+y*29)*Math.sin(y*53-x*17)+.05*Math.sin(x*13+y*19);
  for(const [cx,cy,cr,depth] of craters){
   const q=Math.hypot(x-cx,y-cy)/cr;
   albedo-=depth*Math.exp(-3*q*q);
   albedo+=.07*Math.exp(-90*(q-1)*(q-1));
  }
  const value=clamp(albedo*(.025+.975*Math.pow(light,.45))*(.80+.20*z),0,1);
  const i=(iy*160+ix)*4;
  const lit=Math.pow(light,.45),alpha=1-day+day*lit,dayValue=clamp(albedo*(.80+.20*z),0,1);
  const blend=((1-day)*value+day*lit*dayValue)/Math.max(alpha,1e-8);
  img.data[i]=Math.round(235*blend);img.data[i+1]=Math.round(242*blend);img.data[i+2]=Math.round(255*blend);
  img.data[i+3]=Math.round(255*clamp((1-r)*80,0,1)*alpha);
 }
 ctx.putImageData(img,0,0);
 if(moonTextures.size>=8)moonTextures.delete(moonTextures.keys().next().value);
 moonTextures.set(key,c);return c;
}
// Seeded full-sphere catalog. Stable prefixes permit density animation without
// changing existing star positions. No per-frame random calls or external assets.
const starCatalog=[];
function starHash(i,salt){
 let n=(Math.imul(i+1,0x9e3779b1)^Math.imul(salt+1,0x85ebca6b))|0;
 n=Math.imul(n^(n>>>16),0x7feb352d);
 n=Math.imul(n^(n>>>15),0x846ca68b);
 return ((n^(n>>>16))>>>0)/4294967296;
}
function skyStars(density){
 const count=Math.round(clamp(density,0,600)*16);
 while(starCatalog.length<count){
  const i=starCatalog.length,y=2*starHash(i,0)-1,az=2*Math.PI*starHash(i,1),r=Math.sqrt(Math.max(0,1-y*y));
  starCatalog.push(Object.freeze({x:r*Math.cos(az),y,z:r*Math.sin(az),brightness:.15+.85*Math.pow(starHash(i,2),3),color:starHash(i,3),phase:2*Math.PI*starHash(i,4),rate:1.5+3*starHash(i,5)}));
 }
 return starCatalog.slice(0,count);
}
function hasAtmosphere(row){
 const {lightType,props:p}=row.item;
 return lightType==="ambient"&&p.enabled&&p.ambientMode==="atmosphere"&&p.skyVisible&&p.skyOpacity>0;
}
function hasCelestialSystem(row){const p=row.item.props;return row.item.lightType==="ambient"&&p.enabled&&p.ambientMode==="system"&&p.systemOpacity>0;}
function hasSkyVisual(row){
 const {lightType,props:p}=row.item;
 if(lightType==="ambient"&&p.ambientMode==="weather")return !!p.enabled&&p.skyWeatherOpacity>0&&(row.envFade??1)>0;
 if(lightType==="ambient"&&p.ambientMode==="cloud")return !!p.enabled&&p.skyCloudDensity>0&&(row.envFade??1)>0;
 return hasCelestialSystem(row)||hasAtmosphere(row)||!!p.enabled&&p.intensity>0&&((lightType==="ambient"&&p.ambientMode==="stars"&&p.starVisible&&(p.starDensity>0||p.starMapMode==="catalog"||p.starMapMode==="hdr")&&p.starOpacity>0)||(lightType==="directional"&&["sun","moon"].includes(p.directionalMode)&&p.celestialVisible&&p.celestialOpacity>0));
}
function skyBasis(rig,viewPoint){
 const pose={...rig,x:0,y:0,z:0};
 return [[1,0,0],[0,1,0],[0,0,1]].map(([x,y,z])=>viewPoint({x,y,z},pose));
}
// Invert the orthonormal camera basis. Legacy scene Y is down, so world up is -Y.
function atmosphereRay(basis,x,y,f){
 const n=Math.hypot(x,y,f)||1;
 return basis.map(b=>(x*b.x+y*b.y+f*b.distance)/n);
}
function skyRGB(hex){return [1,3,5].map(i=>parseInt(hex.slice(i,i+2),16));}
function atmospherePalette(p){
 return {zenith:skyRGB(p.skyZenith),horizon:skyRGB(p.skyHorizon),ground:skyRGB(p.skyGround),haze:clamp(p.skyHaze/100,0,1),glow:clamp(p.skySunGlow/100,0,1),twilight:clamp((p.skyTwilight??85)/100,0,1),dawn:skyRGB(p.skyDawnColor||"#ffb483"),dusk:skyRGB(p.skyDuskColor||"#ff773c"),antisolar:skyRGB(p.skyAntisolarColor||"#a38ac4")};
}
function twilightStrength(sun){
 if(!sun)return 0;
 const altitude=Math.asin(clamp(-sun[1],-1,1))/radians;
 const smooth=t=>{t=clamp(t,0,1);return t*t*(3-2*t);};
 return smooth((altitude+18)/14)*(1-smooth((altitude-2)/16));
}
function isSkyDawn(sun,geographic=false){return !!sun&&(geographic?sun[0]<0:sun[2]>=0);}
function skySmooth(t){t=clamp(t,0,1);return t*t*(3-2*t);}
function twilightState(palette,sun,geographic=false){
 const altitude=sun?Math.asin(clamp(-sun[1],-1,1))/radians:90;
 const groundMix=palette.twilight*(1-skySmooth((altitude+2)/14));
 return {strength:twilightStrength(sun)*palette.twilight,warm:isSkyDawn(sun,geographic)?palette.dawn:palette.dusk,cool:palette.antisolar,
  groundMix,groundGain:1-.92*groundMix,warmFade:skySmooth((altitude+12)/7),roseGain:.36*Math.exp(-(((altitude+2)/6)**2)),roseBrightness:clamp((altitude+10)/12,0,1)*.65+.12};
}
function solarTint(color,sun,amount=1,geographic=false){
 const t=twilightStrength(sun)*clamp(amount,0,1),warm=isSkyDawn(sun,geographic)?[255,194,139]:[255,150,91];
 const rgb=skyRGB(color);
 return "#"+rgb.map((c,i)=>Math.round(c*(1-t)+c*warm[i]/255*t).toString(16).padStart(2,"0")).join("");
}
function atmosphereSun(row,rows){
 if(row.skySunDirection)return row.skySunDirection;
 const source=rows.find(r=>r.item.lightType==="directional"&&r.item.props.directionalMode==="sun"&&r.item.props.enabled);
 return source?direction3(source.item.props).map(v=>-v):null;
}
// A shared sky sample for water and aerial perspective. Directions use the
// legacy sky convention (negative Y is up), just like atmosphereRGB.
function worldSky(rows){
 const sky=rows.filter(hasAtmosphere).sort((a,b)=>b.layer-a.layer||b.id-a.id)[0];
 if(!sky)return null;
 const palette=atmospherePalette(sky.item.props),sun=atmosphereSun(sky,rows),tw=twilightState(palette,sun,!!sky.skyGeographic);
 const source=rows.filter(r=>r.item.lightType==="directional"&&r.item.props.enabled&&r.item.props.directionalMode==="sun"&&r.item.props.intensity>0)
  .sort((a,b)=>b.layer-a.layer||b.id-a.id)[0];
 const direct=sun&&sun[1]<0&&source?{direction:[sun[0],-sun[1],sun[2]],color:skyRGB(source.item.props.color),
  strength:clamp(source.item.props.intensity/100,0,10)}:null;
 return {horizon:atmosphereRGB([0,0,1],palette,sun,tw),zenith:atmosphereRGB([0,-1,0],palette,sun,tw),sun:direct};
}
// Cloud scattering is evaluated with the same dominant celestial direction
// as the sky. Keep legacy standalone clouds unchanged without a sky.
function cloudIllumination(rows){
 const sky=rows.filter(hasAtmosphere).sort((a,b)=>b.layer-a.layer||b.id-a.id)[0];
 if(!sky)return null;
 const source=type=>rows.filter(r=>r.item.lightType==="directional"&&r.item.props.enabled&&r.item.props.directionalMode===type)
  .sort((a,b)=>b.layer-a.layer||b.id-a.id)[0];
 const sun=source("sun"),moon=source("moon"),dir=r=>direction3(r.item.props).map(v=>-v);
 const smooth=x=>{x=clamp(x,0,1);return x*x*(3-2*x);};
 const daylight=sun?clamp(sun.item.props.intensity/100,0,1)*smooth((Math.asin(clamp(-dir(sun)[1],-1,1))/radians+18)/18):0;
 const mp=moon?.item.props,phase=mp?(1-Math.cos(clamp(mp.moonPhase,0,100)*2*Math.PI/100))/2:0;
 const moonlight=mp?clamp(mp.intensity/100,0,1)*phase*smooth(-dir(moon)[1]*8)*.18:0;
 const skyColor=sky.item.props.skyHorizon,rgb=skyRGB(skyColor).map(v=>Math.pow(v/255,2.2));
 const ambient=clamp(Math.max(...rgb)/.55,.025,1);
 const dominant=daylight>=moonlight?sun:moon,gain=!sun&&!moon?ambient:Math.max(daylight,moonlight);
 const color=dominant?skyRGB(dominant.item.props.color).map(v=>Math.pow(v/255,2.2)): [1,1,1];
 return {direction:dominant?dir(dominant):null,direct:gain,ambient:Math.max(ambient,daylight),color};
}
function tintAtmosphereLights(rows){
 const atmosphere=rows.filter(hasAtmosphere).sort((a,b)=>b.layer-a.layer||b.id-a.id)[0];
 if(!atmosphere)return rows;
 const sun=atmosphereSun(atmosphere,rows),amount=(atmosphere.item.props.skyTwilight??85)/100;
 if(!sun||!amount)return rows;
 return rows.map(row=>{
  if(hasAtmosphere(row)&&!row.skyPreviewOnly){
   const p=row.item.props,estimate=skyAmbientEstimate(atmospherePalette(p),sun,!!row.skyGeographic);
   const rgb=skyRGB(p.color),tint=skyRGB(estimate.color);
   const color="#"+rgb.map((v,k)=>Math.round(v*(1-amount)+v*tint[k]/255*amount).toString(16).padStart(2,"0")).join("");
   return {...row,item:{...row.item,props:{...p,color}}};
  }
  if(row.item.lightType!=="directional"||row.item.props.directionalMode!=="sun")return row;
  const p=row.item.props,dir=direction3(p).map(v=>-v);
  return {...row,skyGeographic:atmosphere.skyGeographic,twilightTint:twilightStrength(dir)*amount,item:{...row.item,props:{...p,color:solarTint(p.color,dir,amount,atmosphere.skyGeographic)}}};
 });
}
// Spherical Earth single scattering, in kilometres. LUT is observer-relative:
// elevation and cosine of relative solar azimuth, independent of camera rotation.
// Coefficients approximate RGB wavelengths (680/550/440 nm); ozone is absorption.
const SKY_R=6360,SKY_TOP=6460,SKY_W=40,SKY_H=28;
const SKY_RAY=[.0058,.0135,.0331],SKY_OZONE=[.00065,.00188,.000085];
const skyLuts=new Map();
function skyDens(h){return [Math.exp(-h/8),Math.exp(-h/1.2),Math.max(0,1-Math.abs(h-25)/15)];}
function skyExit(r,mu){return -r*mu+Math.sqrt(Math.max(0,r*r*(mu*mu-1)+SKY_TOP*SKY_TOP));}
function skyOptical(r,mu){
 if(mu<0&&r*r*(1-mu*mu)<SKY_R*SKY_R)return null;
 const len=skyExit(r,mu),out=[0,0,0];
 // Quadratic spacing resolves the dense low atmosphere on long grazing rays.
 for(let i=0;i<10;i++){
  const a=i/10,b=(i+1)/10,l=len*(a*a+b*b)/2,ds=len*(b*b-a*a);
  const h=Math.max(0,Math.sqrt(r*r+l*l+2*r*mu*l)-SKY_R),d=skyDens(h);
  for(let k=0;k<3;k++)out[k]+=d[k]*ds;
 }
 return out;
}
// Sun-path optical depth depends only on altitude and solar zenith, not
// camera or haze. Parameterize above the local geometric horizon so that
// interpolation never leaks sunlight through the solid Earth.
const SKY_OD_W=64,SKY_OD_H=48;
let skyDepthTable;
function skyTangent(r){return -Math.sqrt(Math.max(0,1-(SKY_R/r)**2));}
function skyDepthLut(){
 if(skyDepthTable)return skyDepthTable;
 const out=new Float32Array(SKY_OD_W*SKY_OD_H*3);
 for(let y=0;y<SKY_OD_H;y++){
  const h=100*(y/(SKY_OD_H-1))**2,r=SKY_R+h,min=skyTangent(r);
  for(let x=0;x<SKY_OD_W;x++){
   const u=x/(SKY_OD_W-1),mu=Math.min(1,min+1e-8+(1-min)*u*u);
   const d=skyOptical(r,mu);
   out.set(d||[1e4,1e4,1e4],(y*SKY_OD_W+x)*3);
  }
 }
 skyDepthTable=out;return out;
}
function skyDepthAt(table,r,mu,out){
 const min=skyTangent(r);if(mu<min)return false;
 const x=Math.sqrt(clamp((mu-min)/(1-min),0,1))*(SKY_OD_W-1);
 const y=Math.sqrt(clamp((r-SKY_R)/100,0,1))*(SKY_OD_H-1);
 const ix=Math.min(SKY_OD_W-2,Math.floor(x)),iy=Math.min(SKY_OD_H-2,Math.floor(y)),u=x-ix,v=y-iy,j=(iy*SKY_OD_W+ix)*3;
 for(let k=0;k<3;k++){
  const i=j+k;
  out[k]=(table[i]*(1-u)+table[i+3]*u)*(1-v)+(table[i+SKY_OD_W*3]*(1-u)+table[i+SKY_OD_W*3+3]*u)*v;
 }
 return true;
}
function skyExtinction(depth,k,mie){
 return Math.exp(-SKY_RAY[k]*depth[0]-mie*1.1*depth[1]-SKY_OZONE[k]*depth[2]);
}
function buildSkyLut(alt,haze){
 const result=new Float32Array(SKY_W*SKY_H*3),escape=new Float32Array(SKY_H*3),sm=Math.sin(alt*radians),sc=Math.cos(alt*radians),mie=.003+.019*haze,g=.76,table=skyDepthLut(),sd=[0,0,0];
 for(let y=0;y<SKY_H;y++){
  const mu=(y/(SKY_H-1))**2,vc=Math.sqrt(1-mu*mu),len=skyExit(SKY_R,mu);
  // Observer-path depth and sample positions are shared across all azimuths.
  const samples=[],view=[0,0,0];
  for(let i=0;i<12;i++){
   const a=i/12,b=(i+1)/12,l=len*(a*a+b*b)/2,ds=len*(b*b-a*a);
   const r=Math.sqrt(SKY_R*SKY_R+l*l+2*SKY_R*mu*l),d=skyDens(Math.max(0,r-SKY_R));
   const depth=view.map((v,k)=>v+d[k]*ds/2);
   for(let k=0;k<3;k++)view[k]+=d[k]*ds;
   samples.push({l,ds,r,d,trans:SKY_RAY.map((_,k)=>skyExtinction(depth,k,mie))});
  }
  for(let k=0;k<3;k++){
   const scatterDepth=SKY_RAY[k]*view[0]+mie*view[1];
   escape[y*3+k]=(1-Math.exp(-scatterDepth))*scatterDepth/Math.max(1e-8,scatterDepth+SKY_OZONE[k]*view[2]+.1*mie*view[1]);
  }
  for(let x=0;x<SKY_W;x++){
   const az=2*x/(SKY_W-1)-1,cos=clamp(mu*sm+vc*sc*az,-1,1);
   const phaseR=3*(1+cos*cos)/(16*Math.PI);
   const phaseM=3*(1-g*g)*(1+cos*cos)/(8*Math.PI*(2+g*g)*Math.pow(1+g*g-2*g*cos,1.5));
   const rgb=[0,0,0];
   for(const {l,ds,r,d,trans} of samples){
    if(!skyDepthAt(table,r,clamp((SKY_R*sm+l*cos)/r,-1,1),sd))continue; // Earth's shadow, including twilight high-altitude illumination.
    for(let k=0;k<3;k++){
     const tr=trans[k]*skyExtinction(sd,k,mie);
     rgb[k]+=tr*(SKY_RAY[k]*d[0]*phaseR+mie*d[1]*phaseM)*ds;
    }
   }
   for(let k=0;k<3;k++)result[(y*SKY_W+x)*3+k]=rgb[k];
  }
 }
 // Approximate higher orders from the hemispheric first-order radiance.
 // Integrate solid angle (uniform mu and azimuth, not uniform LUT indices).
 // This is an isotropic local closure, not a spatial multiple-scattering solver.
 const mean=[0,0,0];let total=0;
 for(let y=0;y<SKY_H;y++){
  const low=Math.max(0,(y-.5)/(SKY_H-1))**2,high=Math.min(1,(y+.5)/(SKY_H-1))**2;
  for(let x=0;x<SKY_W;x++){
   const lo=Math.max(-1,2*(x-.5)/(SKY_W-1)-1),hi=Math.min(1,2*(x+.5)/(SKY_W-1)-1);
   const w=(high-low)*(Math.acos(lo)-Math.acos(hi));total+=w;
   for(let k=0;k<3;k++)mean[k]+=result[(y*SKY_W+x)*3+k]*w;
  }
 }
 for(let y=0;y<SKY_H;y++)for(let x=0;x<SKY_W;x++)for(let k=0;k<3;k++){
  const prob=.55*escape[y*3+k];
  result[(y*SKY_W+x)*3+k]+=mean[k]/total*prob/(1-prob);
 }
 return result;
}
function skyLut(alt,haze){
 const key=alt+":"+haze;
 if(skyLuts.has(key))return skyLuts.get(key);
 const lut=buildSkyLut(alt,haze);
 skyLuts.set(key,lut);if(skyLuts.size>4)skyLuts.delete(skyLuts.keys().next().value);
 return lut;
}
let lastSkyDisplay;
function skyScattering(sun,p,twilight){
 if(!sun||!twilight.strength)return null;
 const altitude=Math.asin(clamp(-sun[1],-1,1))/radians,lo=Math.floor(altitude*2)/2;
 const haze=Math.round(p.haze*20)/20;
 const key=altitude+":"+haze;
 if(lastSkyDisplay?.key===key)return {display:lastSkyDisplay.display,weight:twilight.strength};
 const a=skyLut(lo,haze),b=skyLut(lo+.5,haze),t=(altitude-lo)*2;
 const display=new Float32Array(a.length);
 for(let i=0;i<a.length;i++)display[i]=skyDisplay(a[i]+(b[i]-a[i])*t);
 lastSkyDisplay={key,display};
 return {display,weight:twilight.strength};
}
function skyLookup(lut,x,y,k){
 const ix=Math.min(SKY_W-2,Math.floor(x)),iy=Math.min(SKY_H-2,Math.floor(y)),u=x-ix,v=y-iy,i=(iy*SKY_W+ix)*3+k;
 return (lut[i]*(1-u)+lut[i+3]*u)*(1-v)+(lut[i+SKY_W*3]*(1-u)+lut[i+SKY_W*3+3]*u)*v;
}
function skyDisplay(v){const t=1-Math.exp(-Math.max(0,v)*7);return 255*(t<=.0031308?12.92*t:1.055*Math.pow(t,1/2.4)-.055);}
// Render-only lighting rows. No saved project mutation or duplicate celestial disks.
function clockSceneLights(rows,controller,clock,frame,rotationForDirection,createLight){
 const p=controller.props;if(!p.skyAutoLighting||!frame)return [];
 const clip=controller.clip,fade=clamp(controller.fade??1,0,1);
 if(!fade)return [];
 const explicit=type=>rows.some(row=>!row.skyPreviewOnly&&row.item.lightType===(type==="atmosphere"?"ambient":"directional")&&row.item.props[type==="atmosphere"?"ambientMode":"directionalMode"]===type);
 const atmosphere=rows.filter(hasAtmosphere).sort((a,b)=>b.layer-a.layer||b.id-a.id)[0];
 const palette=atmospherePalette(atmosphere?.item.props??createLight("ambient",{}).props);
 const sun=frame.sun,mu=clamp(-sun[1],-1,1),haze=palette.haze;
 const output=[],hex=rgb=>"#"+rgb.map(v=>Math.round(clamp(v,0,255)).toString(16).padStart(2,"0")).join("");
 const add=(type,slot,props)=>{if(props.intensity>0)output.push({id:-(clip.id*4+slot),layer:clip.layer,time:0,skyAutoLight:true,...(slot===1?{skySunlight:true}:{}),item:createLight(type,{targetMode:p.targetMode,targetIds:p.targetIds,...props})});};
 if(!explicit("sun")&&mu>0){
  const depth=[0,0,0];skyDepthAt(skyDepthLut(),SKY_R,mu,depth);
  const trans=SKY_RAY.map((_,k)=>skyExtinction(depth,k,.003+.019*haze)),peak=Math.max(...trans);
  // Normalize direct chromaticity; attenuation and the horizon fade control intensity.
  const color=hex(trans.map(v=>255*v/Math.max(1e-8,peak)));
  add("directional",1,{...rotationForDirection(sun),color,intensity:p.skyDirectStrength*peak*clamp(mu/.035,0,1)*fade,shadows:p.skyAutoShadows,volumeStrength:0});
 }
 const moonAlt=clamp(-frame.moon[1],0,1);
 if(!explicit("moon")&&moonAlt>0&&frame.moonLight>0){
  add("directional",2,{...rotationForDirection(frame.moon),color:"#c5d9ff",intensity:p.skyMoonStrength*frame.moonLight*Math.sqrt(moonAlt)*fade,shadows:p.skyAutoShadows,volumeStrength:0});
 }
 if(!explicit("atmosphere")){
  const ambientPalette=atmosphere?palette:atmospherePalette(createLight("ambient",{
   skyZenith:hex([5,11,36].map((v,k)=>v+(palette.zenith[k]-v)*clock.day)),
   skyHorizon:hex([16,27,56].map((v,k)=>v+(palette.horizon[k]-v)*clock.day))
  }).props);
  const {color,level}=skyAmbientEstimate(ambientPalette,sun,!!atmosphere?.skyGeographic);
  add("ambient",3,{color,intensity:p.skyAmbientStrength*level*fade});
 }
 return output;
}
// Approximate hemispherical diffuse illumination by cosine-weighted sky samples.
// This is a uniform ambient approximation, not an irradiance cubemap.
function skyAmbientEstimate(palette,sun,geographic=false){
 const tw=twilightState(palette,sun,geographic),sum=[0,0,0];
 for(let j=0;j<3;j++){
  const mu=Math.sqrt((j+.5)/3),r=Math.sqrt(1-mu*mu);
  for(let i=0;i<8;i++){
   const a=2*Math.PI*(i+.5)/8,c=atmosphereRGB([r*Math.cos(a),-mu,r*Math.sin(a)],palette,sun,tw);
   for(let k=0;k<3;k++)sum[k]+=Math.pow(c[k]/255,2.2)/24;
  }
 }
 const peak=Math.max(...sum),level=clamp(peak/.55,0,1);
 const color="#"+sum.map(v=>Math.round(255*Math.pow(v/Math.max(peak,1e-8),1/2.2)).toString(16).padStart(2,"0")).join("");
 return {color,level};
}
function atmosphereRGB(ray,palette,sun=null,twilight=twilightState(palette,sun)){
 const data=new Uint8ClampedArray(4),solarHalo=sun?palette.glow*clamp(sun[1]<0?1:1+sun[1]*3,0,1):0,solarAz=sun?Math.hypot(sun[0],sun[2]):0;
 atmosphereInto(data,0,...ray,palette,sun,twilight,solarHalo,solarAz,skyScattering(sun,palette,twilight));
 return Array.from(data.slice(0,3));
}
// Shared scalar/raster path: no per-pixel arrays or ray marching.
function atmosphereInto(data,i,x,y,z,p,sun,twilight,solarHalo,solarAz,physical){
 const elevation=clamp(-y,-1,1),{zenith,horizon,ground,haze}=p;
 // Evaluate the sky at the geometric horizon for downward rays; then blend
 // into a shaded ground proxy. No direct solar halo below the horizon.
 const e=Math.max(0,elevation),t=1-Math.exp(-e*(5+10*(1-haze)));
 const d=sun?Math.max(0,clamp(x*sun[0]+y*sun[1]+z*sun[2],-1,1)):0;
 const halo=solarHalo*(.045*Math.pow(d,8)+.18*Math.pow(d,100));
 let warmth=0,coolness=0,toward=0;
 if(sun&&twilight.strength>0){
  const az=Math.hypot(x,z)*solarAz;toward=az>1e-8?clamp((x*sun[0]+z*sun[2])/az,-1,1):0;
  const band=twilight.strength*Math.exp(-e*(6.2-1.4*haze));
  warmth=band*twilight.warmFade*(.12+.84*Math.pow((toward+1)/2,2));coolness=band*.65*Math.pow((1-toward)/2,2);
 }
 const lx=(toward+1)*.5*(SKY_W-1),ly=Math.sqrt(e)*(SKY_H-1);
 const weight=physical?physical.weight*.82:0;
 const upper=physical?physical.weight*.62*skySmooth(e/.36):0;
 // An artistic thin rose band, graded from the user's warm/cool palette.
 // Keep the direct horizon orange and the upper sky blue, with a soft fade.
 const rose=physical?physical.weight*twilight.roseGain*Math.exp(-(((e-.12)/.09)**2))*(.35+.65*(toward+1)/2):0;
 const down=elevation<0?1-Math.exp(elevation*24):0;
 const groundGain=twilight.groundGain;
 for(let k=0;k<3;k++){
  let rgb=(horizon[k]+(zenith[k]-horizon[k])*t)*(1-halo)+(k===0?255:k===1?245:223)*halo;
  if(sun&&twilight.strength>0)rgb=(rgb*(1-coolness)+twilight.cool[k]*coolness)*(1-warmth)+twilight.warm[k]*warmth;
  if(weight>0){
   const scatter=skyLookup(physical.display,lx,ly,k);
   rgb=rgb*(1-weight)+scatter*weight;
   rgb=rgb*(1-upper)+zenith[k]*upper;
   const grade=k===0?1.2:k===1?.83:1.3;
   const neutral=(twilight.warm[k]*.55+twilight.cool[k]*.45)*grade;
   rgb=rgb*(1-rose)+neutral*twilight.roseBrightness*rose;
  }
  if(elevation<0){
   const old=1-Math.exp(elevation*9);
   // At zero twilight, exactly preserve the previous daytime/manual gradient.
   const blend=old+(down-old)*twilight.groundMix;
   rgb=rgb*(1-blend)+ground[k]*groundGain*blend;
   if(!twilight.groundMix)rgb=(horizon[k]+(ground[k]-horizon[k])*old)*(1-halo)+(k===0?255:k===1?245:223)*halo;
  }
  data[i+k]=Math.round(clamp(rgb,0,255));
 }
 data[i+3]=255;
}
const atmosphereCache=new WeakMap();
function paintAtmosphere(canvas,ctx,row,rig,width,height,w,h,viewPoint,sun){
 const p=row.item.props,basis=skyBasis(rig,viewPoint),f=height/(2*Math.tan(rig.fov*radians/2))*rig.zoom/100;
 const scale=Math.min(1,320/Math.max(width,height)),sw=Math.max(2,Math.round(width*scale)),sh=Math.max(2,Math.round(height*scale));
 const palette=atmospherePalette(p),twilight=twilightState(palette,sun,row.skyGeographic),rayKey=JSON.stringify([sw,sh,width,height,f,basis]),key=JSON.stringify([rayKey,palette,sun,!!row.skyGeographic]);
 let cache=atmosphereCache.get(canvas);
 if(!cache||cache.key!==key){
  if(!cache||cache.sw!==sw||cache.sh!==sh){
   const surface=canvas.ownerDocument.createElement("canvas");surface.width=sw;surface.height=sh;
   const g=surface.getContext("2d");if(!g)return false;
   cache={surface,g,pixels:g.createImageData(sw,sh),rays:new Float64Array(sw*sh*3),sw,sh};atmosphereCache.set(canvas,cache);
  }
  const {g,pixels,rays}=cache;
  if(cache.rayKey!==rayKey){
   for(let y=0;y<sh;y++)for(let x=0;x<sw;x++)rays.set(atmosphereRay(basis,(x+.5)*width/sw-width/2,(y+.5)*height/sh-height/2,f),(y*sw+x)*3);
   cache.rayKey=rayKey;
  }
  const solarHalo=sun?palette.glow*clamp(sun[1]<0?1:1+sun[1]*3,0,1):0,solarAz=sun?Math.hypot(sun[0],sun[2]):0;
  const physical=skyScattering(sun,palette,twilight);
  for(let i=0,j=0;i<rays.length;i+=3,j+=4)atmosphereInto(pixels.data,j,rays[i],rays[i+1],rays[i+2],palette,sun,twilight,solarHalo,solarAz,physical);
  g.putImageData(pixels,0,0);cache.key=key;
 }
 ctx.save();ctx.globalAlpha=clamp(p.skyOpacity/100,0,1);ctx.globalCompositeOperation="source-over";ctx.imageSmoothingEnabled=true;ctx.drawImage(cache.surface,0,0,w,h);ctx.restore();return true;
}
// Local catalog azimuth first, then the common daily X-axis rotation.
function starDirection(s,c,sn,cx,sx){
 const x=s.x*c+s.z*sn,z=s.z*c-s.x*sn;
 return {x,y:s.y*cx-z*sx,z:s.y*sx+z*cx};
}
function projectStarDirection({x,y,z},basis,f,width,height){
 const [a,b,d]=basis;
 const vx=x*a.x+y*b.x+z*d.x,vy=x*a.y+y*b.y+z*d.y,vz=x*a.distance+y*b.distance+z*d.distance;
 if(vz<=.001)return null;
 const sx=width/2+f*vx/vz,sy=height/2+f*vy/vz;
 if(sx< -8||sx>width+8||sy< -8||sy>height+8)return null;
 return {x:sx,y:sy};
}
function starProjection(s,basis,rotation,f,width,height,clockPitch=0){
 return projectStarDirection(starDirection(s,Math.cos(rotation),Math.sin(rotation),Math.cos(clockPitch),Math.sin(clockPitch)),basis,f,width,height);
}
function starAlpha(s,p,time,worldY=s.y){
 const horizon=1-clamp(Math.abs(worldY)*4,0,1);
 const twinkle=1+clamp(p.starTwinkle/100,0,1)*(.22+.28*horizon)*Math.sin((Number.isFinite(time)?time:0)*s.rate+s.phase);
 const fade=1-clamp(p.horizonFade/100,0,1)*horizon;
 return clamp(p.starOpacity/100*s.brightness*twinkle*fade,0,1);
}
function paintStars(ctx,row,rig,width,height,scale,viewPoint){
 const p=row.item.props,basis=skyBasis(rig,viewPoint),f=height/(2*Math.tan(rig.fov*radians/2))*rig.zoom/100,rotation=p.starRotation*radians,pitch=(row.skyClockRotationX||0)*radians;
 const c=Math.cos(rotation),sn=Math.sin(rotation),cx=Math.cos(pitch),sx=Math.sin(pitch);
 const palette=p.starColorMode==="white"?["#ffffff"]:p.starColorMode==="mixed"?["#fff6df","#ffd5b2","#ffffff","#c3d8ff","#b8c7ff"]:["#ffffff","#eef5ff","#d4e5ff","#b6ceff"];
 let painted=false;
 ctx.save();ctx.globalCompositeOperation="source-over";
 for(const s of skyStars(p.starDensity)){
  let direction=starDirection(s,c,sn,cx,sx);
  if(row.skyStarMatrix){
   const v=starDirection(s,c,sn,1,0),eq=[-v.y,v.x,v.z];
   const local=row.skyStarMatrix.map(axis=>axis[0]*eq[0]+axis[1]*eq[1]+axis[2]*eq[2]);
   direction={x:local[0],y:local[1],z:local[2]};
   if(direction.y>0)continue;
  }
  const q=projectStarDirection(direction,basis,f,width,height);if(!q)continue;
  const alpha=starAlpha(s,p,row.time,direction.y);if(alpha<=0)continue;
  const x=q.x*scale,y=q.y*scale,r=Math.max(.55,p.starSize*height/1080*scale*(.35+.85*s.brightness));
  ctx.fillStyle=palette[Math.min(palette.length-1,Math.floor(s.color*palette.length))];ctx.globalAlpha=alpha;
  ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2);ctx.fill();
  if(s.brightness>.87&&r>.8){
   ctx.globalAlpha=alpha*.28;ctx.fillRect(x-r*2.5,y-.4,r*5,.8);ctx.fillRect(x-.4,y-r*2.5,.8,r*5);
  }
  painted=true;
 }
 ctx.restore();return painted;
}
function paintCelestials(canvas,rows,cameraFor,width,height,viewPoint,shared=null){
 if(canvas.dataset)delete canvas.dataset.sharedAnalyticBloom;
 const physical=rows.filter(hasCelestialSystem).sort((a,b)=>b.layer-a.layer||b.id-a.id)[0];
 const baseRig=physical?cameraFor(physical):null;
 const settings=baseRig?.telescope;
 const aim=settings&&physical.clockFrameData&&typeof TokieCelestial3D!=="undefined"?TokieCelestial3D.telescopeAim(physical.clockFrameData,settings,width/height):null;
 const scale=Math.min(1,(aim?1920:1280)/Math.max(width,height)),w=Math.max(1,Math.round(width*scale)),h=Math.max(1,Math.round(height*scale));
 if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h;}
 const ctx=canvas.getContext("2d");if(!ctx)return false;
 ctx.clearRect(0,0,w,h);let painted=false,atmosphereOpacity=0;
 if(aim){
  const rig={...baseRig,projection:"perspective",fov:aim.fov,zoom:100};
  if(aim.space){
   // Isolated simulated observation, not an actual above-horizon prediction.
   ctx.fillStyle="#000000";ctx.fillRect(0,0,w,h);
   const row={...physical,telescopeTarget:aim.target,clockFrameData:aim.frame,clockVisibility:{...physical.clockVisibility,[aim.target]:1,planets:true}};
   TokieCelestial3D.paint(canvas,ctx,row,rig,aim.basis,width,height,w,h,0);
   return true;
  }
  // All sky layers use the same target-centred basis and focal length.
  cameraFor=()=>rig;
  viewPoint=point=>({x:point.x*aim.basis[0].x+point.y*aim.basis[1].x+point.z*aim.basis[2].x,y:point.x*aim.basis[0].y+point.y*aim.basis[1].y+point.z*aim.basis[2].y,distance:point.x*aim.basis[0].distance+point.y*aim.basis[1].distance+point.z*aim.basis[2].distance});
 }
 // The atmosphere is the farthest background, then stars, then disks.
 const atmosphere=rows.filter(hasAtmosphere).sort((a,b)=>b.layer-a.layer)[0];
 if(atmosphere){
  const sun=atmosphereSun(atmosphere,rows);
  if(paintAtmosphere(canvas,ctx,atmosphere,cameraFor(atmosphere),width,height,w,h,viewPoint,sun)){painted=true;atmosphereOpacity=clamp(atmosphere.item.props.skyOpacity/100,0,1);}
 }
 // Stars are behind all disks regardless of timeline order; bounded mobile cost.
 for(const row of rows.filter(r=>r.item.lightType==="ambient"&&r.item.props.ambientMode==="stars"&&hasSkyVisual(r)).slice(0,2)){
  const rig=cameraFor(row);
  if(["catalog","hdr"].includes(row.item.props.starMapMode)&&typeof TokieStarMap!=="undefined"&&TokieStarMap.paint(canvas,ctx,row,rig,skyBasis(rig,viewPoint),width,height,w,h))painted=true;
  else if(paintStars(ctx,row,rig,width,height,scale,viewPoint))painted=true;
 }
 const cloudPalette=atmosphere?atmospherePalette(atmosphere.item.props):null,cloudSun=atmosphere?atmosphereSun(atmosphere,rows):null;
 const cloudTwilight=cloudPalette?twilightState(cloudPalette,cloudSun,!!atmosphere.skyGeographic):null;
 const cloudAir=cloudPalette?ray=>({color:atmosphereRGB(ray,cloudPalette,cloudSun,cloudTwilight),haze:cloudPalette.haze,opacity:clamp(atmosphere.item.props.skyOpacity/100,0,1)}):null;
 const weather=()=>{
  const items=rows.filter(r=>r.item.lightType==="ambient"&&r.item.props.ambientMode==="weather"&&r.item.props.enabled&&r.item.props.skyWeatherOpacity>0&&(r.envFade??1)>0);
  return items.length>0&&weatherMap.paint(canvas,ctx,items,w,h);
 };
 const cloudWeather=(row,p,t)=>row.weatherCondensation?weatherField.condensedCloud(row,p,t):p.skyCloudUseWeatherWind&&weatherField?weatherField.cloudPosition(rows,row,p,t):p;
 const cloudLight=cloudIllumination(rows);
 const clouds=()=>cumulus.paint(canvas,ctx,rows.filter(r=>r.item.lightType==="ambient"&&r.item.props.ambientMode==="cloud"&&r.item.props.enabled),cameraFor,rig=>skyBasis(rig,viewPoint),width,height,w,h,row=>atmosphereSun(row,rows),cloudAir,cloudWeather,cloudLight);
 if(physical&&typeof TokieCelestial3D!=="undefined"){
  const rig=aim?cameraFor(physical):baseRig,frame=physical.clockFrameData;
  if(frame&&frame.sun[1]<0&&(physical.clockVisibility?.sun??1)>0){
   const sun={enabled:true,directionalMode:"sun",celestialVisible:true,celestialSize:.53,
    celestialOpacity:100*(physical.clockVisibility?.sun??1)*(physical.item.props.systemOpacity??100)/100,
    intensity:100,...TokieCelestial3D.rotationForDirection(frame.sun)};
   const q=celestialProjection(sun,rig,width,height,viewPoint);
   paintCelestialBloom(ctx,sun,rig,q,scale,solarTint("#fff4d6",frame.sun,1,!!physical.clockCalendar));
  }
  const body=TokieCelestial3D.paint(canvas,ctx,aim?{...physical,telescopeGround:true}:physical,rig,skyBasis(rig,viewPoint),width,height,w,h,atmosphereOpacity)||painted;
  const cloudPaint=clouds();return weather()||cloudPaint||body;
 }
 // At most four visible disks, independent of the two-light volume budget.
 // Hidden or disabled disks must not consume the visible-disk budget.
 const disks=rows.filter(r=>r.item.lightType==="directional"&&hasSkyVisual(r)).slice(0,4);
 // One sky pass only: do not move sky light ahead of foreground geometry.
 // Group only visible disks with the same explicit camera and no legacy halo.
 const candidates=shared?disks.map(row=>{
  const p=row.item.props,rig=cameraFor(row),q=celestialProjection(p,rig,width,height,viewPoint);
  if(!q)return null;
  const samples=celestialBloomSamples(p,rig,true);
  const color=p.directionalMode==="moon"?"#afcdff":row.twilightTint>0?"#ff8741":"#ffd179";
  return {row,scope:shared.scopeFor(row),rig,p,samples:samples.map(s=>({x:q.x,y:q.y,radius:s.radius,energy:s.energy,color}))};
 }).filter(Boolean):[];
 const scope=candidates[0]?.scope;
 const sharedSky=candidates.length>=2&&scope!=null&&candidates.every(c=>c.scope===scope&&bloomExposure(c.rig)>1&&c.p.celestialHalo===0&&c.samples.length>0)&&
  shared.paint(ctx,width,height,candidates.flatMap(c=>c.samples));
 if(sharedSky&&canvas.dataset)canvas.dataset.sharedAnalyticBloom=candidates.map(c=>c.row.id).join(",");
 for(const row of disks){
  const p=row.item.props,rig=cameraFor(row),q=celestialProjection(p,rig,width,height,viewPoint);if(!q)continue;
  const x=q.x*scale,y=q.y*scale,r=q.r*scale,moon=p.directionalMode==="moon",opacity=clamp(p.celestialOpacity/100,0,1)*Math.min(1,p.intensity/100);
  // Background glow is independent of the sky halo and illumination.
  if(!sharedSky)paintCelestialBloom(ctx,p,rig,q,scale,moon?"#afcdff":row.twilightTint>0?"#ff8741":"#ffd179");
  ctx.save();ctx.globalAlpha=opacity;ctx.globalCompositeOperation="source-over";
  const halo=clamp(p.celestialHalo/100,0,1),phaseLight=moon?(1-Math.cos(p.moonPhase/100*2*Math.PI))/2:1;
  if(halo>0&&phaseLight>0){
   const g=ctx.createRadialGradient(x,y,r*.65,x,y,r*4);
   const tint=moon?"175,205,255":row.twilightTint>0?"255,135,65":"255,181,70";
   g.addColorStop(0,"rgba("+tint+","+halo*phaseLight*.5+")");g.addColorStop(.25,"rgba("+tint+","+halo*phaseLight*.15+")");g.addColorStop(1,"rgba("+tint+",0)");
   ctx.fillStyle=g;ctx.fillRect(x-4*r,y-4*r,8*r,8*r);
  }
  if(moon){
   const sun=atmosphere&&atmosphereSun(atmosphere,rows);
   const daylight=sun?skySmooth((-sun[1]+.08)/.16)*atmosphereOpacity:0;
   const texture=moonTexture(canvas.ownerDocument,p.moonPhase,daylight);
   if(texture){ctx.translate(x,y);ctx.rotate(p.moonPhaseRotation*radians);ctx.drawImage(texture,-r,-r,2*r,2*r);}
  }else{
   const g=ctx.createRadialGradient(x,y,0,x,y,r);
   const amount=row.twilightTint||0,dir=direction3(p).map(v=>-v);
   // Disk tint follows the same altitude as the light, preserving the existing noon palette.
   const tint=c=>amount>0?solarTint(c,dir,amount/Math.max(1e-8,twilightStrength(dir)),row.skyGeographic):c;
   g.addColorStop(0,"#ffffff");g.addColorStop(.55,"#fffef4");g.addColorStop(.8,tint("#fff4c9"));g.addColorStop(.94,tint("#ffd179"));g.addColorStop(1,tint("#ffad45"));
   ctx.fillStyle=g;ctx.beginPath();ctx.arc(x,y,r,0,2*Math.PI);ctx.fill();
  }
  ctx.restore();painted=true;
 }
 const cloudPaint=clouds();return weather()||cloudPaint||painted;
}
// Bounded, project-centered region for parallel-light scattering.
function directionalVolume(p,width,height){
 if(!p?.enabled||!(p.intensity>0)||!Number.isFinite(width)||!Number.isFinite(height)||width<=0||height<=0)return null;
 const half=Math.max(500,Math.min(10000,Math.hypot(width,height))),d=direction3(p);
 return {range:2*half,direction:[d[0],-d[1],d[2]],half};
}
function affects(item,id){
 const p=item.props;return p.targetMode==="items"||p.targetMode==="selected"&&String(p.targetIds||"").split(",").includes(String(id));
}
function atPoint(row,point){
 if(row.item.lightType==="fluorescent")return accumulateLight(fluorescentSamples(row),point);
 const p=row.item.props,type=row.item.lightType,c=rgb(p.color),a=strength(p.intensity);
 if(!p.enabled||a===0||type==="fog")return [0,0,0];
 if(type==="ambient"||type==="directional")return c.map(v=>v/255*a);
 const dx=point.x-(p.x||0),dy=point.y-(p.y||0),dz=point.z-(p.z||0),r=effectiveRange(p),dist=Math.hypot(dx,dy,dz);
 const decay=d=>Math.pow(clamp(1-d/r,0,1),Math.max(.1,p.falloff));
 let gain=decay(dist);
 if(type==="spot"){
  const d=direction3(p),cos=dist?(dx*d[0]+dy*d[1]+dz*d[2])/dist:1;
  const half=p.angle*radians/2,angle=Math.acos(clamp(cos,-1,1)),soft=p.softness/100;
  gain*=angle>half?0:soft?clamp((1-angle/half)/soft,0,1):1;
 }else if(type==="area"){
  const rot=axis(p)-Math.PI/2,xx=dx*Math.cos(rot)+dy*Math.sin(rot),yy=-dx*Math.sin(rot)+dy*Math.cos(rot);
  gain=decay(Math.hypot(Math.max(0,Math.abs(xx)-p.width/2),Math.max(0,Math.abs(yy)-p.height/2),dz));
 }else if(type==="mirrorBall"){
  const n=Math.min(128,p.dotCount),base=mirrorPhase(p,row.time);
  const cross=Math.sqrt(Math.max(0,r*r-dz*dz));let result=[0,0,0];
  if(!cross||dist>r)return result;
  for(let j=0;j<n;j++){
   const i=Math.floor(j*p.dotCount/n),q=(i+.5)/p.dotCount,theta=i*2.399963229728653+base,d=cross*Math.sqrt(q);
   const hit=Math.max(0,1-Math.hypot(dx-Math.cos(theta)*d,dy-Math.sin(theta)*d)/p.dotSize);
   if(!hit)continue;
   const col=p.colorMode==="single"?c:hsv((i*137.508+(p.colorMode==="rainbow"?row.time*p.colorSpeed*60:0))%360).map((v,k)=>v*c[k]/255);
   const shade=a*hit*mirrorDepthGain(dz,r,p.falloff)*Math.pow(1-q,Math.max(.1,p.falloff)*.5);
   result=result.map((v,k)=>1-(1-v)*(1-col[k]/255*shade));
  }return result;
 }
 return c.map(v=>v/255*a*gain);
}
// Match the existing lower-layer effect rule: higher layer number acts on lower numbers.
function appliesToLayer(sourceLayer,targetLayer){
 return Number.isInteger(sourceLayer)&&Number.isInteger(targetLayer)&&sourceLayer>targetLayer;
}
function suppressesNeutralLight(rows,targetLayer){return rows.some(row=>!row.skyPreviewOnly&&appliesToLayer(row.layer,targetLayer)&&row.item.lightType!=="fog"&&row.item.props.enabled&&row.item.props.intensity>0);}
function scopedRows(rows,targetLayer){
 return rows.filter(row=>appliesToLayer(row.layer,targetLayer));
}
function affectsRow(row,id,targetLayer){
 if(row.skyPreviewOnly||hasCelestialSystem(row)||row.item.lightType==="fog"||row.item.lightType==="fluorescent"&&(!row.item.props.enabled||!(row.item.props.intensity>0)))return false;
 if(targetLayer!==undefined&&!appliesToLayer(row.layer,targetLayer))return false;
 return row.item.props.targetMode==="scene"?targetLayer!==undefined:affects(row.item,id);
}
// Scope once per receiver, not once for each surface sample.
function lightMasks(row,id){
 return row.mask?[row.mask,...(row.extraMasks||[])].map(m=>portalLight.forReceiver(m,id)):[];
}
function receiverRows(rows,id,targetLayer){
 return rows.filter(row=>affectsRow(row,id,targetLayer)).map(row=>row.mask?{...row,portalMasks:lightMasks(row,id)}:row);
}
function accumulateLight(selected,point){
 let out=[0,0,0],seen;
 for(const row of selected){
  if(row.portalMasks&&(seen?.has(row.id)||!row.portalMasks.some(m=>portalLight.hit(m,[point.x,-point.y,point.z]))))continue;
  let v=atPoint(row,point);
  if(row.cloudShadow){
   const map=cumulus.groundShadowMap(row.cloudShadow),t=cumulus.groundTransmission(map,[point.x,-point.y,point.z]);
   // Approximate diffuse light scattered around an optically thick cloud.
   const exposure=.16+.84*t;
   v=v.map(n=>n*exposure);
  }
  if(row.portalMasks&&v.some(x=>x>0))(seen??=new Set()).add(row.id);
  out=out.map((a,i)=>1-(1-a)*(1-v[i]));
 }
 return out;
}
function objectLight(rows,id,point,targetLayer){
 return accumulateLight(receiverRows(rows,id,targetLayer),point);
}
// Same legacy material response for CSS preview and fixed Canvas fallback.
function materialResponse(material,rgb,disabled,spatial,appearance){
 const response=appearance(material,spatial||disabled?[0,0,0]:rgb);
 return !spatial&&disabled?{...response,slope:response.slope.map((v,i)=>v*2*rgb[i])}:response;
}
function planeExposure(rows,id,layer){
 const selected=receiverRows(rows,id,layer).flatMap(fluorescentSamples);
 return selected.map(row=>{
  const {item:{props:p,lightType}}=row;
  let direction=[0,0,0],shape=[0,0,0],mirrorColorMode=0;
  if(lightType==="spot"||lightType==="directional"){
   const [x,y,z]=direction3(p);
   direction=[x,-y,z];
   shape=lightType==="spot"?[1,p.angle*Math.PI/360,p.softness/100]:[2,0,0];
  }else if(lightType==="area"){
   const angle=axis(p)-Math.PI/2;
   direction=[Math.cos(angle),-Math.sin(angle),0];
   shape=[3,p.width/2,p.height/2];
  }else if(lightType==="mirrorBall"){
   const angle=-mirrorPhase(p,row.time);
   direction=[Math.cos(angle),Math.sin(angle),(row.time*p.colorSpeed*60)%360];
   shape=[4,p.dotSize,p.dotCount];mirrorColorMode=p.colorMode==="rainbow"?2:p.colorMode==="multi"?1:0;
  }
  return {...(row.mask?{portalMasks:lightMasks(row,id)}:{}),x:p.x??0,y:-(p.y??0),z:p.z??0,range:effectiveRange(p),color:p.color,
   gain:strength(p.intensity),falloff:Math.max(.1,p.falloff??1),direction,shape,mirrorColorMode,shadow:shadowSpec(row),...(row.cloudShadow?{cloudShadow:row.cloudShadow}:{})};
 });
}
// Model lights use the same XYZ coverage as planar items.
 // Direction is converted from the existing light Y-down convention to world Y-up.
function shadowSpec(row){
 const p=row.item.props,type=row.item.lightType;
 if(!p.enabled||!p.shadows||!p.intensity||!p.shadowStrength||!["point","spot","directional","area","fluorescent","ambient","mirrorBall"].includes(type))return null;
 return {id:row.id,type:type==="fluorescent"?"point":type,strength:p.shadowStrength/100,softness:p.shadowSoftness,range:effectiveRange(p)};
}
function modelLights(rows,id,point,targetLayer){
 const out=[],indirect=[];
 for(const row of rows.flatMap(fluorescentSamples)){
  if(!affectsRow(row,id,targetLayer))continue;
  const p=row.item.props,type=row.item.lightType;
  const rgb=row.mask?[1,3,5].map(i=>parseInt(p.color.slice(i,i+2),16)/255*strength(p.intensity)):atPoint(row,point),gain=Math.max(...rgb);
  const positional=type==="point"||type==="spot";
  const giActive=p.enabled&&p.intensity>0&&p.giStrength>0&&(positional||type==="directional");
  const giOnly=gain<=1e-6||out.length>=16;
  // Preserve legacy direct selection; keep scoped GI sources outside the model center footprint.
  if(giOnly&&(!positional||!giActive||row.id==null||indirect.length>=16))continue;
  const sourceColor=giOnly?[1,3,5].map(i=>parseInt(p.color.slice(i,i+2),16)):null;
  const peak=giOnly?Math.max(...sourceColor):gain;
  if(peak<=0)continue;
  const color=(giOnly?sourceColor:rgb).map(n=>n/peak);
  let direction=null;
  if(type==="directional"){
   const d=direction3(p);direction=[-d[0],d[1],-d[2]];
  }else if(type==="point"||type==="spot"||type==="area"){
   const d=[p.x-point.x,point.y-p.y,p.z-point.z],len=Math.hypot(...d);
   if(len>1e-6)direction=d.map(n=>n/len||0);
  }
  // Ambient and mirror-ball samples, or a coincident source, are uniform fill.
  const d=direction3(p);
  (giOnly?indirect:out).push({...(row.mask?{portalMasks:lightMasks(row,id)}:{}),color,gain:giOnly?0:gain,direction,type,position:[p.x??0,(-(p.y??0)||0),p.z??0],
   ...(row.cloudShadow?{cloudShadow:row.cloudShadow}:{}),range:effectiveRange(p),decay:p.falloff??2,sourceGain:strength(p.intensity),
   cone:type==="spot"?p.angle*radians/2:0,penumbra:type==="spot"?p.softness/100:0,
   aim:type==="spot"?[d[0],-d[1],d[2]]:null,...(giActive?{giId:row.id,giStrength:clamp(p.giStrength/100,0,1)}:{}),...(giOnly?{giOnly:true}:shadowSpec(row)?{shadow:shadowSpec(row)}:{})});
 }
 return out.concat(indirect);
}
// Pick a single dominant shadow-casting light for a bounded silhouette approximation.
function shadowFor(rows,id,point,targetLayer){
 let best=null;
 for(const row of rows){
  const p=row.item.props,type=row.item.lightType;
  if(!shadowSpec(row)||!affectsRow(row,id,targetLayer))continue;
  const gain=Math.max(...atPoint(row,point));
  // A visible but weak light should still have a readable legacy silhouette.
  const alpha=Math.sqrt(gain)*p.shadowStrength/100;
  if(alpha<=1e-6||best&&alpha<=best.alpha)continue;
  const d=type==="directional"?direction3(p):[point.x-p.x,point.y-p.y,point.z-p.z];
  const len=Math.hypot(d[0],d[1]),k=len>1e-6?p.shadowDistance/len:0;
  best={x:d[0]*k,y:d[1]*k,blur:p.shadowSoftness,alpha:clamp(alpha,0,1)};
 }
 return best;
}
function localShadow(shadow,rotation,scale){
 if(!shadow)return null;
 const r=(rotation%360)*radians,k=Math.max(.01,scale/100),c=Math.cos(r),s=Math.sin(r);
 return {x:(shadow.x*c+shadow.y*s)/k,y:(-shadow.x*s+shadow.y*c)/k,blur:shadow.blur/k,alpha:shadow.alpha};
}
// Sample the transformed plane in legacy Y-down world coordinates.
function surfacePoint(p,u,v){
 const rx=((p.rx||0)%360)*radians,ry=((p.ry||0)%360)*radians,rz=((p.rz||0)%360)*radians;
 const x=(u-(p.ax??.5))*p.width*p.scale,y=(v-(p.ay??.5))*p.height*p.scale;
 const y1=y*Math.cos(rx),z1=y*Math.sin(rx),x2=x*Math.cos(ry)+z1*Math.sin(ry),z2=-x*Math.sin(ry)+z1*Math.cos(ry);
 return {x:p.x+x2*Math.cos(rz)-y1*Math.sin(rz),y:p.y+x2*Math.sin(rz)+y1*Math.cos(rz),z:p.z+z2};
}
function prepareExposure(rows,id,layer,disableStudio){
 const selected=receiverRows(rows,id,layer).flatMap(fluorescentSamples);
 // Preserve the existing fallback when the caller has not specified studio suppression.
 const dark=disableStudio??selected.some(row=>["spot","mirrorBall"].includes(row.item.lightType)&&row.item.props.enabled&&row.item.props.intensity>0);
 return point=>accumulateLight(selected,point).map(v=>dark?2*v:1+v);
}
function spatialExposure(rows,id,point,layer,disableStudio){
 return prepareExposure(rows,id,layer,disableStudio)(point);
}
function exposureMap(rows,id,pose,layer,w,h,disableStudio){
 const data=new Uint8ClampedArray(w*h*4),sample=prepareExposure(rows,id,layer,disableStudio);
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){
  const gains=sample(surfacePoint(pose,(x+.5)/w,(y+.5)/h)),i=(y*w+x)*4;
  for(let k=0;k<3;k++)data[i+k]=Math.round(gains[k]*127.5);
  data[i+3]=255;
 }
 return data;
}
function emitterProjection(point,view,width,height){
 const {near=1,far=10000}=view;
 if(point.distance<near||point.distance>far)return null;
 const k=view.zoom/100*(view.projection==="perspective"?height/(2*Math.tan(view.fov*radians/2))/point.distance:1);
 return {x:width/2+point.x*k,y:height/2+point.y*k,scale:k};
}
function facesCamera(origin,target,angle,perspective=false){
 const dx=target.x-origin.x,dy=target.y-origin.y,dz=target.distance-origin.distance,lightLength=Math.hypot(dx,dy,dz);
 if(!lightLength)return false;
 const cx=perspective?-origin.x:0,cy=perspective?-origin.y:0,cz=-origin.distance,cameraLength=Math.hypot(cx,cy,cz);
 if(!cameraLength)return false;
 const alignment=(dx*cx+dy*cy+dz*cz)/(lightLength*cameraLength);
 return alignment>=Math.cos(clamp(angle,0,360)*radians/2)-1e-7;
}
return Object.freeze({withCloudShadows,usesBeam,customVolume,cameraBloomActive,tubeSurfaceBloomPlan,cameraBloomSamples,cameraBloomAlpha,celestialBloomSamples,particleBloomPlan,captionBloomPlan,imageBloomPlan,nativePlaneBloomPlan,fluorescentVolume,fluorescentFogRows,fluorescentBloom,fluorescentBloomAlpha,fluorescentSamples,effectiveRange,fogEffectRow,skyFogRows,legacyFogAppearance,fogDensity,volumetricFog,depthFog,fogAppearance,draw,drawOne,drawMirrorBall,mirrorTileColor,mirrorPhase,mirrorDepthGain,strength,volumeLightStrength,volumeMediumForRange,axis,direction3,directionalVolume,celestialProjection,moonLight,paintCelestials,hasSkyVisual,hasAtmosphere,hasCelestialSystem,atmosphereRay,atmospherePalette,atmosphereRGB,clockSceneLights,skyAmbientEstimate,twilightStrength,twilightState,solarTint,atmosphereSun,worldSky,cloudIllumination,tintAtmosphereLights,skyStars,skyBasis,starProjection,starAlpha,affects,affectsRow,appliesToLayer,suppressesNeutralLight,scopedRows,receiverRows,atPoint,objectLight,materialResponse,planeExposure,prepareExposure,modelLights,shadowSpec,shadowFor,localShadow,surfacePoint,spatialExposure,exposureMap,emitterProjection,facesCamera});
})();
if(typeof module!=="undefined"&&module.exports)module.exports=TokieLightRender;
