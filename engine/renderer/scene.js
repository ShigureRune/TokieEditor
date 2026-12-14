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
  function create(THREE) {
    const scene = new THREE.Scene();
    const objects = new THREE.Group();
    scene.add(objects);
    const fill = new THREE.HemisphereLight(0xffffff, 0xaaaaaa, 2);
    scene.add(fill);
    const key = new THREE.DirectionalLight(0xffffff, 2);
    key.position.set(3, 5, 4);
    scene.add(key);
    const cameras = {
      orthographic: new THREE.OrthographicCamera(),
      perspective: new THREE.PerspectiveCamera()
    };

    function render(surface, pass, casters = [], renderScale = 1, volumePhase = 0, volumeSamples = 1, dynamicVolume = null) {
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
      camera.updateProjectionMatrix();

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
          const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
          const old = {mesh, material:mesh.material, cast:mesh.castShadow, receive:mesh.receiveShadow};
          borrowed.push(old);
          mesh.castShadow = hasShadows && !!eligibleCaster(row);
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
            const scoped=depthRows.filter(r=>r.shadowCaster&&r.shadowScope?.includes(row.id));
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
        for (const row of pass) {objects.add(row.node.extraLights);objects.add(row.node.pivot);if(hasShadows)mark(row,false);}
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

  root.TokieRendererScene = {create,canSplitVolume};
})(globalThis);
