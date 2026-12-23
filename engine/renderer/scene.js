/* Reusable scene and cameras for layers that share a projection and lighting. */
(function (root) {
  "use strict";

  // Non-additive transparent content must preserve the existing blend order.
  function canSplitVolume(pass,depthRequired,depth,additiveBlending){
    if(depthRequired&&!depth)return false;
    if(!pass.every(row=>row.emitter||(row.opaque&&row.opacity===1&&!row.transmissive)))return false;
    if(pass.some(row=>!row.emitter)&&!depth)return false;
    let supported=true;
    for(const row of pass.filter(row=>row.emitter))row.node.pivot.traverseVisible(node=>{
      if(!(node.isMesh||node.isSprite||node.isLine||node.isPoints)||node.userData?.tokieVolumeRaster)return;
      const materials=Array.isArray(node.material)?node.material:[node.material];
      if(materials.some(m=>m&&m.visible!==false&&m.blending!==additiveBlending))supported=false;
    });
    return supported;
  }
  // Bounded first-bounce diffuse virtual lights for opaque GLB geometry.
  const GI_TRIANGLE_LIMIT=2048,GI_CANDIDATE_LIMIT=32,GI_LIGHT_LIMIT=8;
  const sub=(a,b)=>a.map((v,i)=>v-b[i]),dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
  const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
  const scale=(a,n)=>a.map(v=>v*n),norm=a=>Math.hypot(...a);
  const unit=a=>{const n=norm(a);return Number.isFinite(n)&&n>1e-9?scale(a,1/n):null;};
  function giTriangle(a,b,c,rowId,albedo,flip=false){
    if(![...a,...b,...c].every(Number.isFinite))return null;
    const e1=sub(b,a),e2=sub(c,a),n=cross(e1,e2),area=norm(n)*.5;
    if(!(area>1e-8)||!Number.isFinite(area))return null;
    return {a,e1,e2,rowId,albedo,area,normal:scale(n,(flip?-1:1)/(2*area)),center:a.map((v,i)=>(v+b[i]+c[i])/3)};
  }
  // A median-split world-space BVH, built once per receiver estimate.
  function buildGIBVH(triangles){
    if(!triangles.length)return null;
    const entries=triangles.map(t=>{
      const b=t.a.map((v,i)=>v+t.e1[i]),c=t.a.map((v,i)=>v+t.e2[i]);
      return {t,lo:t.a.map((v,i)=>Math.min(v,b[i],c[i])),hi:t.a.map((v,i)=>Math.max(v,b[i],c[i]))};
    });
    function build(items){
      const lo=[Infinity,Infinity,Infinity],hi=[-Infinity,-Infinity,-Infinity];
      for(const e of items)for(let i=0;i<3;i++){lo[i]=Math.min(lo[i],e.lo[i]);hi[i]=Math.max(hi[i],e.hi[i]);}
      if(items.length<=8)return {lo,hi,triangles:items.map(e=>e.t)};
      const span=hi.map((v,i)=>v-lo[i]),axis=span.indexOf(Math.max(...span));
      items.sort((a,b)=>a.t.center[axis]-b.t.center[axis]);
      const mid=items.length>>1;
      return {lo,hi,left:build(items.slice(0,mid)),right:build(items.slice(mid))};
    }
    return build(entries);
  }
  function giRayBox(node,origin,dir,maxDistance){
    let near=0,far=maxDistance;
    for(let i=0;i<3;i++){
      const pad=Math.max(1e-6,Number.EPSILON*8*Math.max(Math.abs(node.lo[i]),Math.abs(node.hi[i])));
      const lo=node.lo[i]-pad,hi=node.hi[i]+pad;
      if(dir[i]===0){if(origin[i]<lo||origin[i]>hi)return false;continue;}
      const a=(lo-origin[i])/dir[i],b=(hi-origin[i])/dir[i];
      near=Math.max(near,Math.min(a,b));far=Math.min(far,Math.max(a,b));
      if(near>far)return false;
    }
    return true;
  }
  // Two-sided intersection: material face culling cannot hide an occluder.
  function giRayBlocked(origin,dir,maxDistance,triangles,source,excludeRow=null,tree=null,stats=null){
    if(tree){
      if(stats)stats.boxes=(stats.boxes||0)+1;
      if(!giRayBox(tree,origin,dir,maxDistance))return false;
      if(tree.triangles)return giRayBlocked(origin,dir,maxDistance,tree.triangles,source,excludeRow,null,stats);
      return giRayBlocked(origin,dir,maxDistance,triangles,source,excludeRow,tree.left,stats)||
        giRayBlocked(origin,dir,maxDistance,triangles,source,excludeRow,tree.right,stats);
    }
    for(const t of triangles){
      if(t===source||t.rowId===excludeRow)continue;
      if(stats)stats.triangles=(stats.triangles||0)+1;
      const p=cross(dir,t.e2),det=dot(t.e1,p);
      if(Math.abs(det)<1e-10)continue;
      const inv=1/det,v=sub(origin,t.a),u=dot(v,p)*inv;
      if(u<0||u>1)continue;
      const q=cross(v,t.e1),w=dot(dir,q)*inv;
      if(w<0||u+w>1)continue;
      const d=dot(t.e2,q)*inv;
      if(d>1e-5&&d<maxDistance-1e-5)return true;
    }
    return false;
  }
  const isGILight=l=>["directional","point","spot"].includes(l.type)&&l.giStrength>0&&l.giId!=null;
  // Match vendored Three r170 native positional light attenuation in editor/world units.
  function giIncident(l,point){
    if(l.type==="directional"){
      const direction=l.direction&&unit(l.direction);
      return direction?{direction,attenuation:1,position:null}:null;
    }
    if(!["point","spot"].includes(l.type)||!Array.isArray(l.position)||l.position.length!==3||!l.position.every(Number.isFinite)||!(l.range>0)||!Number.isFinite(l.range)||!Number.isFinite(l.decay)||l.decay<0)return null;
    const delta=sub(l.position,point),distance=norm(delta),direction=unit(delta);
    if(!direction||distance>=l.range)return null;
    let attenuation=256*256*Math.pow(Math.max(0,1-Math.pow(distance/l.range,4)),2)/Math.max(Math.pow(distance,l.decay),.01);
    if(l.type==="spot"){
      const aim=l.aim&&unit(l.aim);
      if(!aim||!Number.isFinite(l.cone)||l.cone<=0||l.cone>=Math.PI/2||!Number.isFinite(l.penumbra))return null;
      const outer=Math.cos(l.cone),inner=Math.cos(l.cone*(1-Math.max(0,Math.min(1,l.penumbra))));
      const cosine=-dot(direction,aim);
      if(cosine<outer)return null;
      const t=inner>outer?Math.max(0,Math.min(1,(cosine-outer)/(inner-outer))):1;
      attenuation*=t*t*(3-2*t);
    }
    return Number.isFinite(attenuation)&&attenuation>0?{direction,attenuation,position:l.position}:null;
  }
  // Group incident directions into eight octants. Exact for small groups;
  // otherwise deterministic weighted strata represent their total candidate energy.
  function giStrata(candidates,limit){
    const bins=Array.from({length:8},()=>({items:[],weight:0,slots:0}));
    for(const c of candidates){
      const i=(c.out[0]<0?1:0)|(c.out[1]<0?2:0)|(c.out[2]<0?4:0);
      bins[i].items.push(c);bins[i].weight+=c.peak;
    }
    let remaining=limit;
    for(const b of bins)if(b.items.length&&remaining>0){b.slots=1;remaining--;}
    while(remaining>0){
      let best=null;
      for(const b of bins)if(b.slots<b.items.length&&(!best||b.weight/(b.slots+1)>best.weight/(best.slots+1)))best=b;
      if(!best)break;
      best.slots++;remaining--;
    }
    const compare=(a,b)=>{
      for(let i=0;i<3;i++){const d=a.t.center[i]-b.t.center[i];if(d)return d;}
      for(let i=0;i<3;i++){const d=a.rgb[i]-b.rgb[i];if(d)return d;}
      return a.peak-b.peak||String(a.lightId).localeCompare(String(b.lightId));
    };
    return bins.filter(b=>b.slots>0).map(b=>{
      b.items.sort(compare);
      if(b.slots===b.items.length)return b.items.map(c=>({c,weight:c.peak}));
      const step=b.weight/b.slots,chosen=new Map();
      let index=0,end=b.items[0].peak;
      for(let j=0;j<b.slots;j++){
        const target=(j+.5)*step;
        while(index<b.items.length-1&&end<target)end+=b.items[++index].peak;
        const c=b.items[index];chosen.set(c,(chosen.get(c)||0)+step);
      }
      return [...chosen].map(([c,weight])=>({c,weight}));
    });
  }
  function estimateGIBounces(triangles,receiverId,center,receiverLights,lightsByRow){
    if(triangles.length>GI_TRIANGLE_LIMIT||!center.every(Number.isFinite))return [];
    const ids=new Set(receiverLights.filter(isGILight).map(l=>l.giId));
    if(!ids.size)return [];
    const candidates=[];
    const scoped=new Map();
    for(const [id,lights] of lightsByRow)scoped.set(id,lights.filter(l=>isGILight(l)&&ids.has(l.giId)));
    for(const t of triangles){
      if(t.rowId===receiverId||!t.albedo)continue;
      const delta=sub(center,t.center),distance=norm(delta),out=unit(delta);
      if(!out||distance<.01)continue;
      const exit=Math.max(0,dot(t.normal,out));
      if(exit<=0)continue;
      // Additive in patch area, with a fixed one-editor-unit near-field floor.
      // Unlike an area-dependent denominator this does not change merely when a patch is subdivided.
      const form=t.area/(Math.PI*Math.max(1,distance*distance));
      for(const l of scoped.get(t.rowId)||[]){
        const incident=giIncident(l,t.center);
        if(!incident)continue;
        const incoming=incident.direction;
        const cosine=Math.max(0,dot(t.normal,incoming));
        if(cosine<=0)continue;
        const strength=2.5*Math.min(1,Math.max(0,l.sourceGain??l.gain))*Math.min(1,l.giStrength)*incident.attenuation*cosine*exit*form;
        const rgb=t.albedo.map((v,i)=>v*Math.max(0,Math.min(1,l.color[i]))*strength),peak=Math.max(...rgb);
        if(!Number.isFinite(peak)||peak<=0)continue;
        candidates.push({t,rgb,peak,incoming,out,distance,lightId:l.giId,sourcePosition:incident.position});
      }
    }
    if(!candidates.length)return [];
    const tree=buildGIBVH(triangles),result=[];
    for(const group of giStrata(candidates,GI_CANDIDATE_LIMIT)){
      const energy=[0,0,0],direction=[0,0,0],position=[0,0,0];let total=0;
      for(const {c,weight} of group){
        const {t,incoming,out}=c;
        const bias=Math.max(.0001,Math.min(.05,Math.sqrt(t.area)*.0001));
        const origin=t.center.map((v,i)=>v+t.normal[i]*bias);
        const toSource=c.sourcePosition?sub(c.sourcePosition,origin):null;
        const sourceDir=toSource?unit(toSource):incoming;
        if(!sourceDir||giRayBlocked(origin,sourceDir,toSource?norm(toSource):Infinity,triangles,t,null,tree))continue;
        const toReceiver=sub(center,origin),dir=unit(toReceiver);
        if(!dir||giRayBlocked(origin,dir,norm(toReceiver),triangles,t,receiverId,tree))continue;
        for(let i=0;i<3;i++){
          energy[i]+=weight*(c.rgb[i]/c.peak);
          direction[i]-=weight*out[i];position[i]+=weight*t.center[i];
        }
        total+=weight;
      }
      const gain=Math.max(...energy),dir=unit(direction);
      if(!dir||!Number.isFinite(gain)||gain<=0||!(total>0))continue;
      result.push({position:position.map(v=>v/total),direction:dir,color:energy.map(v=>v/gain),gain});
    }
    // Preserve all angular/color groups proportionally instead of clipping later groups.
    const sum=result.reduce((n,v)=>n+v.gain,0);
    if(!Number.isFinite(sum))return [];
    const factor=sum>1.5?1.5/sum:1;
    return result.slice(0,GI_LIGHT_LIMIT).map(v=>({...v,gain:v.gain*factor}));
  }
  function collectGITriangles(THREE,rows){
    const triangles=[],centers=new Map();let count=0,unsupported=false;
    for(const row of rows){
      const lo=[Infinity,Infinity,Infinity],hi=[-Infinity,-Infinity,-Infinity];
      row.node.pivot.updateWorldMatrix(true,true);
      row.node.pivot.traverseVisible(mesh=>{
        if(unsupported||!mesh.isMesh)return;
        const g=mesh.geometry,m=mesh.material,pos=g?.getAttribute("position");
        if(mesh.isSkinnedMesh||mesh.isInstancedMesh||mesh.isBatchedMesh||mesh.morphTargetInfluences?.length||Array.isArray(m)||!m||!pos||m.transparent||m.opacity!==1||m.transmission>0||m.alphaTest>0||m.alphaMap||!m.depthWrite){unsupported=true;return;}
        if(m.visible===false)return;
        const index=g.index,length=index?index.count:pos.count,start=g.drawRange.start,end=Math.min(length,start+g.drawRange.count);
        if(start%3!==0||(end-start)%3!==0||start<0||end<start||count+(end-start)/3>GI_TRIANGLE_LIMIT){unsupported=true;return;}
        count+=(end-start)/3;
        const diffuse=(m.isMeshStandardMaterial||m.isMeshLambertMaterial||m.isMeshPhongMaterial)&&m.color&&!m.map&&!m.vertexColors&&!m.metalnessMap;
        const factor=1-Math.max(0,Math.min(1,m.metalness??0));
        const albedo=diffuse?[m.color.r,m.color.g,m.color.b].map(v=>Math.max(0,Math.min(1,v))*factor):null;
        const v=new THREE.Vector3(),flip=mesh.matrixWorld.determinant()<0;
        for(let i=start;i<end;i+=3){
          const points=[i,i+1,i+2].map(j=>v.fromBufferAttribute(pos,index?index.getX(j):j).applyMatrix4(mesh.matrixWorld).toArray());
          if(!points.flat().every(Number.isFinite)){unsupported=true;return;}
          for(const q of points)for(let k=0;k<3;k++){lo[k]=Math.min(lo[k],q[k]);hi[k]=Math.max(hi[k],q[k]);}
          const t=giTriangle(...points,row.id,albedo,flip);if(t)triangles.push(t);
        }
      });
      if(unsupported)return null;
      if(lo.every(Number.isFinite)&&hi.every(Number.isFinite))centers.set(row.id,lo.map((v,i)=>(v+hi[i])*.5));
    }
    return {triangles,centers};
  }
  // Conservative opt-in: only the exact same single supported source across
  // all visible rows. No shadows, fog, mixed cameras, emitters or other layers.
  function ssgiCommonLight(pass,rows){
    if(pass.length!==1||rows.length<2||!rows.includes(pass[0]))return null;
    const first=pass[0],rig=JSON.stringify(first.camera);
    const eligible=r=>r.giModel&&r.opaque&&r.opacity===1&&!r.emitter&&!r.pbr&&!r.distanceFog&&r.shadowId==null&&!r.shadowIds?.length&&
      r.hasTimelineLights&&JSON.stringify(r.camera)===rig&&r.lights?.length===1;
    if(!rows.every(eligible))return null;
    const l=first.lights[0];
    const vector=v=>Array.isArray(v)&&v.length===3&&v.every(Number.isFinite);
    function valid(s){
      if(!isGILight(s)||s.giOnly||s.shadow||!Number.isFinite(s.giStrength)||s.giStrength>1||
        !vector(s.color)||s.color.some(v=>v<0||v>1)||!Number.isFinite(s.sourceGain??s.gain)||!(s.sourceGain??s.gain))return false;
      if(s.type==="directional")return vector(s.direction)&&!!unit(s.direction);
      if(!vector(s.position)||!(s.range>0)||!Number.isFinite(s.range)||!Number.isFinite(s.decay)||s.decay<0)return false;
      return s.type==="point"||(vector(s.aim)&&!!unit(s.aim)&&Number.isFinite(s.cone)&&s.cone>0&&s.cone<Math.PI/2&&
        Number.isFinite(s.penumbra)&&s.penumbra>=0&&s.penumbra<=1);
    }
    // Positional center gain/direction vary per model; native light creation
    // instead uses sourceGain, position, range, decay, cone and aim.
    // Refuse GI-only entries to avoid differing actual direct light coverage.
    function fields(s){
      return [s.giStrength,s.sourceGain??s.gain,...s.color,...(s.type==="directional"?s.direction:
        [...s.position,s.range,s.decay,...(s.type==="spot"?[...s.aim,s.cone,s.penumbra]:[])])];
    }
    if(!valid(l))return null;
    const signature=fields(l);
    return rows.every(r=>{
      const s=r.lights[0];
      if(!valid(s)||s.giId!==l.giId||s.type!==l.type)return false;
      return fields(s).every((v,i)=>Math.abs(v-signature[i])<=1e-9*Math.max(1,Math.abs(v),Math.abs(signature[i])));
    })?l:null;
  }
  function create(THREE) {
    const scene = new THREE.Scene();
    const objects = new THREE.Group();
    scene.add(objects);
    const fill = new THREE.HemisphereLight(0xffffff, 0xaaaaaa, 2);
    scene.add(fill);
    const key = new THREE.DirectionalLight(0xffffff, 2);
    key.position.set(3, 5, 4);
    scene.add(key);
    const ssgiOptIn=typeof location!=="undefined"&&new URLSearchParams(location.search).get("ssgi")==="1";
    const cameras = {
      orthographic: new THREE.OrthographicCamera(),
      perspective: new THREE.PerspectiveCamera()
    };

    function render(surface, pass, casters = [], renderScale = 1, volumePhase = 0, volumeSamples = 1, dynamicVolume = null, opaqueOccluders = [], alphaPair = null) {
      const first = pass[0];
      const {camera: rig, v} = first;
      const camera = cameras[rig.projection];
      if (rig.projection === "orthographic") {
        Object.assign(camera, {left: rig.left, right: rig.right, top: rig.top, bottom: rig.bottom});
      } else {
        Object.assign(camera, {fov: rig.fov, aspect: rig.aspect});
      }
      Object.assign(camera, {near: rig.near, far: rig.far, zoom: rig.zoom});
      camera.position.set(...rig.position);
      camera.rotation.set(...rig.rotation, "ZYX");
      camera.portalPlanes=rig.portalPlane?[...(rig.portalPlanes||[]),rig.portalPlane]:rig.portalPlanes;
      camera.updateProjectionMatrix();
      // Keep the full camera's aspect/zoom; crop only clip-space XY.
      if(rig.rasterCrop){
        const {x,y,width:w,height:h,fullWidth:fw,fullHeight:fh}=rig.rasterCrop;
        const crop=new THREE.Matrix4().set(fw/w,0,0,(fw-2*x)/w-1,0,fh/h,0,1-(fh-2*y)/h,0,0,1,0,0,0,0,1);
        camera.projectionMatrix.premultiply(crop);
        camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
      }

      // Use studio lights only as a fallback; otherwise they flatten scoped timeline lighting.
      const hasTimelineLights=pass.some(row=>row.hasTimelineLights||row.disableStudio);
      fill.visible = key.visible = first.pbr
        ? !!(first.text3d&&first.receiveLight&&!hasTimelineLights)
        : !hasTimelineLights;
      const shadowIds = first.shadowIds ?? (first.shadowId == null ? [] : [first.shadowId]);
      const hasShadows=shadowIds.length>0;
      const eligibleCaster=row=>row.shadowCaster && shadowIds.some(id=>row.shadowScope?.includes(id));
      const borrowed = [], temporary = [], hiddenNodes = [], glass = [], receivers = new Set(), volumeBindings=[], volumeShadowBindings=[];
      const w=Math.max(1,Math.round(v.width*renderScale)),h=Math.max(1,Math.round(v.height*renderScale));
      const lighting=root.TokieRendererLighting;
      const supportsTransmission=shadowIds.length===1&&typeof surface.renderTransmission==="function"&&!!lighting;
      // Separate compositing passes still share eligible shadow geometry. Borrow
      // the original pivot (including skinning) but hide its color/depth output.
      function mark(row, proxy) {
        row.node.pivot.traverse(mesh => {
          if (!mesh.isMesh) {
            if (proxy && (mesh.isLight || mesh.isSprite || mesh.isLine || mesh.isPoints)) {hiddenNodes.push([mesh,mesh.visible]);mesh.visible=false;}
            return;
          }
          // The V2 decorative plane is visual only, never a physical shadow caster.
          if(mesh.userData.captionDecoration){if(proxy){hiddenNodes.push([mesh,mesh.visible]);mesh.visible=false;}return;}
          if(mesh.userData.tokieContactDecal){if(proxy){hiddenNodes.push([mesh,mesh.visible]);mesh.visible=false;}return;}
          const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
          const old = {mesh, material:mesh.material, cast:mesh.castShadow, receive:mesh.receiveShadow};
          borrowed.push(old);
          mesh.castShadow = hasShadows && !!eligibleCaster(row) && !mesh.userData.tokieNoShadowCast;
          mesh.receiveShadow = !proxy && hasShadows;
          if(!proxy)for(const material of materials)receivers.add(material);
          // Cross-object glass only, to avoid self-filtering mixed geometry.
          if(proxy&&supportsTransmission&&mesh.castShadow&&materials.length===1&&!Array.isArray(mesh.material)){
            const tint=lighting.transmissionTint(materials[0]);if(tint)glass.push({mesh,tint});
          }
          if (proxy) {
            const hidden = materials.map(m => {
              const replacement = new THREE.MeshBasicMaterial({
                map:m.map || null, alphaMap:m.alphaMap || null, opacity:m.opacity ?? 1,
                alphaTest:Math.max(m.alphaTest || 0,m.transparent ? .5 : 0),
                side:THREE.DoubleSide, colorWrite:false,depthWrite:false
              });
              temporary.push(replacement);return replacement;
            });
            mesh.material = Array.isArray(old.material) ? hidden : hidden[0];
          }
        });
      }
      try {
        const volumeRows=pass.filter(row=>row.volumeBeam);
        const lowMeshes=[];let volumeDepth=null,depthRequired=false;
        for(const row of volumeRows)row.node.pivot.traverse(mesh=>mesh.userData?.tokieVolumePhase?.(volumePhase));
        if(volumeRows.length&&surface.renderVolumeDepth){
          const signature=JSON.stringify(rig);
          const depthRows=[...new Set([...casters,...pass])].filter(row=>!row.emitter&&row.opacity===1&&JSON.stringify(row.camera)===signature);
          let depth=null;
          try{
            for(const row of depthRows)objects.add(row.node.pivot);
            if(depthRows.length)depth=surface.renderVolumeDepth(scene,camera,w,h);
            depthRequired=depthRows.length>0;volumeDepth=depth;
          }finally{objects.clear();}
          let shadowSlot=0;
          for(const row of volumeRows)row.node.pivot.traverse(mesh=>{
            const bind=mesh.userData?.tokieVolumeDepth;if(bind){volumeBindings.push(bind);bind(depth,w,h);}
            if(mesh.visible&&mesh.userData?.tokieVolumeRaster)lowMeshes.push(mesh);
            const beam=mesh.userData?.tokieVolumeShadow;
            if(!beam||shadowSlot>=2)return;
            volumeShadowBindings.push(beam);
            const lightCamera=beam.camera();
            if(!lightCamera)return;
            const scoped=depthRows.filter(r=>r.shadowCaster&&r.shadowScope?.includes(row.lightId??row.id));
            if(!scoped.length)return;
            let lightDepth=null,glassMap=null;
            const slot=shadowSlot++;
            try{
              for(const caster of scoped)objects.add(caster.node.pivot);
              lightDepth=surface.renderVolumeDepth(scene,lightCamera,512,512,slot);
              if(lightDepth&&surface.renderTransmission&&lighting?.transmissionTint){
                const entries=[];
                for(const caster of scoped)caster.node.pivot.traverseVisible(node=>{
                  if(!node.isMesh||node.userData.captionDecoration||Array.isArray(node.material))return;
                  const tint=lighting.transmissionTint(node.material);
                  if(tint)entries.push({mesh:node,tint});
                });
                if(entries.length)glassMap=surface.renderTransmission(scene,lightCamera,entries,slot);
              }
            }finally{objects.clear();}
            beam.bind(lightDepth,lightCamera,glassMap);
          });
        }
        const fog=first.distanceFog;
        scene.fog=fog?new THREE.FogExp2(fog.color,fog.density):null;
        // Exclusive early path: no CPU virtual lights have been created yet.
        const allRows=[...new Set([...casters,...pass])];
        const ssgiLight=ssgiOptIn&&surface.renderSSGI?ssgiCommonLight(pass,allRows):null;
        if(ssgiLight){
          let done=false;
          try{
            objects.add(first.node.extraLights);
            for(const row of allRows)objects.add(row.node.pivot);
            done=surface.renderSSGI(scene,camera,w,h,first.node.pivot,allRows.filter(r=>r!==first).map(r=>r.node.pivot),ssgiLight);
          }finally{objects.clear();}
          if(done)return true;
        }
        // Read original materials before shadow proxies replace them.
        if(first.giModel&&first.opacity===1&&pass.filter(row=>!row.emitter).length===1&&first.lights?.some(isGILight)){
          const candidates=[...new Set([...casters,...pass])].filter(row=>row.giModel&&row.opacity===1&&JSON.stringify(row.camera)===JSON.stringify(rig));
          if(candidates.length>1){
            const data=collectGITriangles(THREE,candidates),center=data?.centers.get(first.id);
            if(center){
              const lightsByRow=new Map(candidates.map(row=>[row.id,row.lights||[]]));
              for(const bounce of estimateGIBounces(data.triangles,first.id,center,first.lights,lightsByRow)){
                const light=new THREE.DirectionalLight(new THREE.Color().setRGB(...bounce.color),bounce.gain);
                light.position.set(...center.map((v,i)=>v+bounce.direction[i]*1000));light.target.position.set(...center);
                objects.add(light,light.target);
              }
            }
          }
        }
        // Identical native light groups in a shared pass must not multiply
        // intensity by the number of participating objects.
        const addedLightKeys=new Set();
        for (const row of pass) {
          if(alphaPair||!row.sharedLightKey||!addedLightKeys.has(row.sharedLightKey)){objects.add(row.node.extraLights);if(row.sharedLightKey)addedLightKeys.add(row.sharedLightKey);}
          objects.add(row.node.pivot);if(hasShadows)mark(row,false);
        }
        if (hasShadows) for (const row of casters) {
          if (pass.includes(row) || !eligibleCaster(row)) continue;
          objects.add(row.node.pivot);mark(row,true);
        }
        let transmission=null;
        if(glass.length&&lighting.transmissionAvailable(THREE,receivers)){
          const lights=first.node.extraLights.children.filter(n=>n.castShadow&&(n.isSpotLight||n.isDirectionalLight));
          if(lights.length===1){
            transmission=surface.renderTransmission(scene,lights[0],glass);
            if(transmission)for(const {mesh} of glass)mesh.castShadow=false;
          }
        }
        for(const material of receivers)lighting?.setTransmission(THREE,material,transmission);
        // Apply height fog to the actual surface fragments, including GLB depth.
        // Keep the original Three fog program for projects using uniform haze.
        if(root.TokieHeightFog){
          scene.traverse(node=>{
            if(!node.material)return;
            for(const material of Array.isArray(node.material)?node.material:[node.material])
              root.TokieHeightFog.bind(THREE,material,fog);
          });
        }
        if(opaqueOccluders.length||alphaPair){
          // Depth-only scene has no foreign lights; color retains its scope.
          const depthScene=new THREE.Scene();
          let pair=null;
          if(alphaPair){
            const scopes=pass.map(row=>row.node.extraLights),saved=new Map(scopes.map(group=>[group,group.visible]));
            const studio=[fill.visible,key.visible];
            // Only the currently drawn plane's native lights are visible.
            // Its studio fallback is evaluated exactly as in an isolated pass.
            function selectScope(index){
              if(index===null){
                for(const [group,visible] of saved)group.visible=visible;
                [fill.visible,key.visible]=studio;
                return;
              }
              for(const [group,visible] of saved)group.visible=group===scopes[index]&&visible;
              const row=pass[index],fallback=!(row.hasTimelineLights||row.disableStudio);
              fill.visible=key.visible=row.pbr?!!(row.text3d&&row.receiveLight&&fallback):fallback;
            }
            pair=alphaPair.draws?{models:pass.map(row=>row.node.loaded.model),draws:alphaPair.draws,selectScope}:
              {first:pass[0].node.loaded.model,second:pass[1].node.loaded.model,plane:alphaPair,selectScope};
          }
          try{for(const row of opaqueOccluders)depthScene.add(row.node.pivot);return surface.renderWithOpaqueDepth(scene,depthScene,camera,w,h,pair);}
          finally{pair?.selectScope(null);depthScene.clear();}
        }
        const split=lowMeshes.length&&canSplitVolume(pass,depthRequired,volumeDepth,THREE.AdditiveBlending);
        return surface.render(scene, camera, w, h, split?lowMeshes:null, split?volumeDepth:null, volumePhase, volumeSamples, split?dynamicVolume:null);
      } finally {
        scene.fog=null;
        for(const bind of volumeBindings)bind(null,1,1);
        for(const beam of volumeShadowBindings)beam.bind(null,null);
        for(const material of receivers)lighting?.setTransmission(THREE,material,null);
        for (const {mesh,material,cast,receive} of borrowed) {mesh.material=material;mesh.castShadow=cast;mesh.receiveShadow=receive;}
        for (const [node,visible] of hiddenNodes) node.visible=visible;
        for (const material of temporary) material.dispose();
        objects.clear();
      }
    }

    return {render};
  }

  root.TokieRendererScene = {create,canSplitVolume,giTriangle,giRayBlocked,buildGIBVH,giStrata,giIncident,estimateGIBounces,collectGITriangles,ssgiCommonLight};
})(globalThis);
