/* WebGL surface shared by the timeline's Three.js passes. */
(function (root) {
  "use strict";

  function create(THREE, onAvailabilityChange) {
    root.TokieRendererLighting?.installContactShadows(THREE);
    const renderer = new THREE.WebGLRenderer({
      alpha: true,
      antialias: true,
      preserveDrawingBuffer: true
    });
    renderer.setPixelRatio(1);
    renderer.setClearColor(0, 0);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.NoToneMapping;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;

    const canvas = renderer.domElement;
    const context = renderer.getContext();
    let disposed = false;
    let width = 0;
    let height = 0;
    let transmissionTarget=null,volumeDepthTarget=null;
    const volumeShadowTargets=[null,null],volumeTransmissionTargets=[null,null];

    function handleLoss(event) {
      event.preventDefault();
      onAvailabilityChange();
    }

    function handleRestore() {
      // Three.js rebuilds its GPU caches before this listener runs.
      onAvailabilityChange();
    }

    canvas.addEventListener("webglcontextlost", handleLoss);
    canvas.addEventListener("webglcontextrestored", handleRestore);

    function available() {
      return !disposed && !context.isContextLost();
    }

    function render(scene, camera, nextWidth, nextHeight) {
      if (!available()) return false;
      if (width !== nextWidth || height !== nextHeight) {
        renderer.setSize(nextWidth, nextHeight, false);
        width = nextWidth;
        height = nextHeight;
      }
      renderer.render(scene, camera);
      return available();
    }

    // Render the nearest eligible glass surface from the light camera.
    // DepthTexture separates projected tint from foreground receivers.
    function renderTransmission(scene, light, entries, volumeSlot=null) {
      const volume=volumeSlot!==null;
      if(!available()||!entries.length||(volume?(![0,1].includes(volumeSlot)||!(light?.isPerspectiveCamera||light?.isOrthographicCamera)):(!light?.shadow||light.isPointLight)))return null;
      const size=volume?Math.min(512,renderer.capabilities.maxTextureSize):Math.min(1024,Math.max(128,light.shadow.mapSize.x||512),renderer.capabilities.maxTextureSize);
      const previousTarget=renderer.getRenderTarget(),previousFace=renderer.getActiveCubeFace(),previousMip=renderer.getActiveMipmapLevel();
      const previousColor=renderer.getClearColor(new THREE.Color()),previousAlpha=renderer.getClearAlpha();
      const previousShadow=renderer.shadowMap.enabled,previousAutoClear=renderer.autoClear;
      const masks=[],materials=[],camera=volume?light:light.shadow.camera,previousCameraMask=camera.layers.mask;
      try {
        let map=volume?volumeTransmissionTargets[volumeSlot]:transmissionTarget;
        if(!map||map.width!==size){
          map?.dispose();
          if(volume)volumeTransmissionTargets[volumeSlot]=null;else transmissionTarget=null;
          map=new THREE.WebGLRenderTarget(size,size,{
            minFilter:THREE.NearestFilter,magFilter:THREE.NearestFilter,
            depthBuffer:true,stencilBuffer:false,generateMipmaps:false
          });
          map.depthTexture=new THREE.DepthTexture(size,size,THREE.UnsignedIntType);
          map.depthTexture.minFilter=map.depthTexture.magFilter=THREE.NearestFilter;
          if(volume)volumeTransmissionTargets[volumeSlot]=map;else transmissionTarget=map;
        }
        const selected=new Map(entries.map(e=>[e.mesh,e.tint]));
        scene.traverse(node=>{
          if(!(node.isMesh||node.isLine||node.isPoints||node.isSprite||node.isLight))return;
          masks.push([node,node.layers.mask]);node.layers.mask=selected.has(node)?1:0;
          if(!selected.has(node))return;
          const tint=selected.get(node),old=node.material;
          const replacement=new THREE.MeshBasicMaterial({
            color:new THREE.Color().setRGB(...tint),side:THREE.DoubleSide,
            toneMapped:false,depthWrite:true,depthTest:true
          });
          materials.push([node,old,replacement]);node.material=replacement;
        });
        scene.updateMatrixWorld(true);if(!volume)light.shadow.updateMatrices(light);camera.layers.mask=1;
        renderer.shadowMap.enabled=false;renderer.autoClear=true;
        renderer.setRenderTarget(map);renderer.setClearColor(0xffffff,1);
        renderer.render(scene,camera);
        if(!available())return null;
        return {type:(volume?camera.isPerspectiveCamera:light.isSpotLight)?1:2,color:map.texture,depth:map.depthTexture,strength:volume?1:light.shadow.intensity};
      } catch(error) {
        // Keep the original opaque shadow when a GPU cannot create this pass.
        return null;
      } finally {
        for(const [node,old,replacement] of materials){node.material=old;replacement.dispose();}
        for(const [node,mask] of masks)node.layers.mask=mask;
        camera.layers.mask=previousCameraMask;
        renderer.shadowMap.enabled=previousShadow;renderer.autoClear=previousAutoClear;
        renderer.setRenderTarget(previousTarget,previousFace,previousMip);
        renderer.setClearColor(previousColor,previousAlpha);
      }
    }

    // Original opaque materials preserve cutouts and skinned/displaced depth.
    function renderVolumeDepth(scene,camera,w,h,shadowSlot=null){
      if(!available()||(shadowSlot!==null&&shadowSlot!==0&&shadowSlot!==1))return null;
      const scale=Math.min(1,shadowSlot===null?1024/Math.max(w,h):512/Math.max(w,h),renderer.capabilities.maxTextureSize/Math.max(w,h));
      const dw=Math.max(1,Math.round(w*scale)),dh=Math.max(1,Math.round(h*scale));
      const target=renderer.getRenderTarget(),face=renderer.getActiveCubeFace(),mip=renderer.getActiveMipmapLevel();
      const previousShadow=renderer.shadowMap.enabled,previousAutoClear=renderer.autoClear;
      const masks=[];
      try{
        let depthTarget=shadowSlot===null?volumeDepthTarget:volumeShadowTargets[shadowSlot];
        if(!depthTarget||depthTarget.width!==dw||depthTarget.height!==dh){
          depthTarget?.dispose();
          if(shadowSlot===null)volumeDepthTarget=null;else volumeShadowTargets[shadowSlot]=null;
          depthTarget=new THREE.WebGLRenderTarget(dw,dh,{depthBuffer:true,stencilBuffer:false,minFilter:THREE.NearestFilter,magFilter:THREE.NearestFilter});
          depthTarget.depthTexture=new THREE.DepthTexture(dw,dh,THREE.UnsignedIntType);
          depthTarget.depthTexture.minFilter=depthTarget.depthTexture.magFilter=THREE.NearestFilter;
          if(shadowSlot===null)volumeDepthTarget=depthTarget;else volumeShadowTargets[shadowSlot]=depthTarget;
        }
        scene.traverse(node=>{
          if(!(node.isMesh||node.isSprite||node.isLine||node.isPoints))return;
          const materials=Array.isArray(node.material)?node.material:[node.material];
          if(node.isMesh&&!node.userData.captionDecoration&&materials.length&&materials.every(m=>m&&m.depthWrite!==false&&m.transparent!==true&&!(m.transmission>0)&&(m.opacity??1)>=1))return;
          masks.push([node,node.layers.mask]);node.layers.mask=0;
        });
        renderer.shadowMap.enabled=false;renderer.autoClear=true;
        renderer.setRenderTarget(depthTarget);renderer.clear(true,true,true);renderer.render(scene,camera);
        return available()?depthTarget.depthTexture:null;
      }catch(error){return null;}
      finally{
        for(const [node,mask] of masks)node.layers.mask=mask;
        renderer.shadowMap.enabled=previousShadow;renderer.autoClear=previousAutoClear;
        renderer.setRenderTarget(target,face,mip);
      }
    }

    function dispose() {
      if (disposed) return;
      disposed = true;
      canvas.removeEventListener("webglcontextlost", handleLoss);
      canvas.removeEventListener("webglcontextrestored", handleRestore);
      transmissionTarget?.dispose();transmissionTarget=null;
      volumeDepthTarget?.dispose();volumeDepthTarget=null;
      for(let i=0;i<volumeShadowTargets.length;i++){volumeShadowTargets[i]?.dispose();volumeShadowTargets[i]=null;}
      for(let i=0;i<volumeTransmissionTargets.length;i++){volumeTransmissionTargets[i]?.dispose();volumeTransmissionTargets[i]=null;}
      renderer.dispose();
      renderer.forceContextLoss();
      canvas.remove();
    }

    return {canvas, available, render, renderTransmission, renderVolumeDepth, dispose};
  }

  root.TokieRendererCore = {create};
})(globalThis);
