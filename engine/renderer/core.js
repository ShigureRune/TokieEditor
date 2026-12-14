/* WebGL surface shared by the timeline's Three.js passes. */
(function (root) {
  "use strict";

  function lowVolumeSize(w,h,maxTextureSize=Infinity){
    const scale=Math.min(.5,maxTextureSize/Math.max(w,h));
    return [Math.max(1,Math.ceil(w*scale)),Math.max(1,Math.ceil(h*scale))];
  }
  // Keep deterministic subframe history local to a single immutable scene pass.
  function volumeHistorySchedule(requested,hdr,phase=0){
    const count=hdr&&requested===4&&phase===0?4:1;
    return Array.from({length:count},(_,i)=>({phase:count===1?phase:i,read:i===0?-1:(i-1)%2,write:i%2,weight:1/(i+1)}));
  }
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
    let transmissionTarget=null,volumeDepthTarget=null,lowVolumeTarget=null,volumeComposite=null,volumeAverage=null;
    const volumeHistoryTargets=[null,null];let hdrFailed=false,lastVolumeSamples=1;
    const volumeShadowTargets=[null,null],volumeTransmissionTargets=[null,null];

    function handleLoss(event) {
      event.preventDefault();
      onAvailabilityChange();
    }

    function handleRestore() {
      hdrFailed=false;lastVolumeSamples=1;
      // Three.js rebuilds its GPU caches before this listener runs.
      onAvailabilityChange();
    }

    canvas.addEventListener("webglcontextlost", handleLoss);
    canvas.addEventListener("webglcontextrestored", handleRestore);

    function available() {
      return !disposed && !context.isContextLost();
    }

    function render(scene, camera, nextWidth, nextHeight, volumeMeshes=null, cameraDepth=null, volumePhase=0, volumeSamples=1) {
      lastVolumeSamples=1;
      if (!available()) return false;
      if (width !== nextWidth || height !== nextHeight) {
        renderer.setSize(nextWidth, nextHeight, false);
        width = nextWidth;
        height = nextHeight;
      }
      if(volumeMeshes?.length){
        const hdr=!hdrFailed&&renderer.extensions.has("EXT_color_buffer_float");
        if(hdr){
          if(renderLowVolume(scene,camera,nextWidth,nextHeight,volumeMeshes,cameraDepth,true,volumePhase,volumeSamples))return available();
          hdrFailed=true;releaseVolumeHistory();
        }
        if(renderLowVolume(scene,camera,nextWidth,nextHeight,volumeMeshes,cameraDepth,false,volumePhase,1))return available();
      }
      if(!available())return false;
      renderer.render(scene, camera);
      return available();
    }

    // Split only additive volume contributions. Preserve the full-size base pass.
    function releaseVolumeHistory(){
      for(let i=0;i<2;i++){volumeHistoryTargets[i]?.dispose();volumeHistoryTargets[i]=null;}
    }
    function makeVolumeTarget(w,h,hdr){
      const t=new THREE.WebGLRenderTarget(w,h,{type:hdr?THREE.HalfFloatType:THREE.UnsignedByteType,
        depthBuffer:false,stencilBuffer:false,minFilter:THREE.LinearFilter,magFilter:THREE.LinearFilter,generateMipmaps:false});
      t.texture.colorSpace=THREE.NoColorSpace;
      return t;
    }
    function bindChecked(target){
      renderer.setRenderTarget(target);
      if(context.checkFramebufferStatus(context.FRAMEBUFFER)!==context.FRAMEBUFFER_COMPLETE)throw Error("体積光バッファに非対応です。");
    }
    function averageVolume(sample,step,lw,lh){
      if(!volumeAverage){
        const geometry=new THREE.PlaneGeometry(2,2);
        const material=new THREE.ShaderMaterial({
          uniforms:{previous:{value:null},current:{value:null},weight:{value:1}},
          vertexShader:"varying vec2 vUv; void main(){vUv=uv;gl_Position=vec4(position.xy,0.0,1.0);}",
          fragmentShader:"varying vec2 vUv; uniform sampler2D previous,current; uniform float weight; void main(){gl_FragColor=mix(texture2D(previous,vUv),texture2D(current,vUv),weight);}",
          blending:THREE.NoBlending,depthTest:false,depthWrite:false,toneMapped:false
        });
        const quad=new THREE.Mesh(geometry,material);quad.frustumCulled=false;
        const scene=new THREE.Scene();scene.add(quad);
        volumeAverage={geometry,material,scene,camera:new THREE.Camera()};
      }
      let dst=volumeHistoryTargets[step.write];
      if(!dst||dst.width!==lw||dst.height!==lh){
        dst?.dispose();volumeHistoryTargets[step.write]=null;
        dst=makeVolumeTarget(lw,lh,true);volumeHistoryTargets[step.write]=dst;
      }
      const u=volumeAverage.material.uniforms;
      u.current.value=sample.texture;u.previous.value=step.read<0?sample.texture:volumeHistoryTargets[step.read].texture;
      u.weight.value=step.weight;
      bindChecked(dst);renderer.render(volumeAverage.scene,volumeAverage.camera);
      return dst;
    }
    function renderLowVolume(scene,camera,w,h,meshes,cameraDepth,hdr=false,phase=0,requested=1){
      const [lw,lh]=lowVolumeSize(w,h,renderer.capabilities.maxTextureSize);
      if(lw===w&&lh===h)return false;
      const target=renderer.getRenderTarget(),face=renderer.getActiveCubeFace(),mip=renderer.getActiveMipmapLevel();
      if(target!==null)return false;
      const oldColor=renderer.getClearColor(new THREE.Color()),oldAlpha=renderer.getClearAlpha();
      const oldShadow=renderer.shadowMap.enabled,oldAuto=renderer.autoClear;
      const selected=new Set(meshes),masks=[];
      try{
        if(!lowVolumeTarget||lowVolumeTarget.width!==lw||lowVolumeTarget.height!==lh||lowVolumeTarget.texture.type!==(hdr?THREE.HalfFloatType:THREE.UnsignedByteType)){
          lowVolumeTarget?.dispose();lowVolumeTarget=null;releaseVolumeHistory();
          lowVolumeTarget=makeVolumeTarget(lw,lh,hdr);
        }
        if(!volumeComposite){
          const geometry=new THREE.PlaneGeometry(2,2);
          const material=new THREE.ShaderMaterial({
            uniforms:{volumeColor:{value:null},volumeSceneDepth:{value:null},useVolumeSceneDepth:{value:false},lowSize:{value:new THREE.Vector2(1,1)},cameraClip:{value:new THREE.Vector2(.5,10000)},orthographic:{value:false}},
            vertexShader:"varying vec2 vUv; void main(){vUv=uv;gl_Position=vec4(position.xy,0.0,1.0);}",
            fragmentShader:`varying vec2 vUv;
              uniform sampler2D volumeColor,volumeSceneDepth;
              uniform bool useVolumeSceneDepth,orthographic;
              uniform vec2 lowSize,cameraClip;
              float linearDepth(float d){
                float n=cameraClip.x,f=cameraClip.y;
                return orthographic?mix(n,f,d):n*f/max(0.000001,f-d*(f-n));
              }
              void main(){
                if(!useVolumeSceneDepth){gl_FragColor=texture2D(volumeColor,vUv);return;}
                float centerRaw=texture2D(volumeSceneDepth,vUv).r;
                float center=linearDepth(centerRaw);
                bool sky=centerRaw>=1.0;
                vec2 p=vUv*lowSize-0.5,base=floor(p),f=fract(p);
                vec4 sum=vec4(0.0),nearest=vec4(0.0);
                float total=0.0,best=1e20;
                for(int i=0;i<4;i++){
                  vec2 o=vec2(mod(float(i),2.0),floor(float(i)*0.5));
                  vec2 q=clamp(base+o,vec2(0.0),lowSize-1.0);
                  vec2 uv=(q+0.5)/lowSize;
                  float raw=texture2D(volumeSceneDepth,uv).r;
                  if((raw>=1.0)!=sky)continue;
                  float z=linearDepth(raw);
                  float diff=abs(z-center)/max(min(z,center),cameraClip.x);
                  vec2 spatial=mix(1.0-f,f,o);
                  float weight=diff<=0.1?spatial.x*spatial.y*exp(-24.0*diff):0.0;
                  vec4 value=texture2D(volumeColor,uv);
                  sum+=value*weight;total+=weight;
                  if(diff<best){best=diff;nearest=value;}
                }
                // Do not import bright background rays into an unmatched foreground.
                // When all samples are incompatible, prefer missing light over leakage.
                if(best>0.1){gl_FragColor=vec4(0.0);return;}
                gl_FragColor=total>0.0001?sum/total:nearest;
              }`,
            transparent:true,depthTest:false,depthWrite:false,toneMapped:false,
            blending:THREE.CustomBlending,blendEquation:THREE.AddEquation,
            blendSrc:THREE.OneFactor,blendDst:THREE.OneFactor,
            blendEquationAlpha:THREE.AddEquation,blendSrcAlpha:THREE.OneFactor,blendDstAlpha:THREE.OneFactor
          });
          const quad=new THREE.Mesh(geometry,material);quad.frustumCulled=false;
          const compositeScene=new THREE.Scene();compositeScene.add(quad);
          volumeComposite={geometry,material,scene:compositeScene,camera:new THREE.Camera()};
        }
        scene.traverse(node=>{
          if(!(node.isMesh||node.isSprite||node.isLine||node.isPoints||node.isLight))return;
          masks.push([node,node.layers.mask]);
          if(!selected.has(node))node.layers.mask=0;
        });
        for(const mesh of selected)mesh.userData.tokieVolumeRaster(lw,lh,true,hdr);
        renderer.shadowMap.enabled=false;renderer.autoClear=true;renderer.setClearColor(0,0);
        const schedule=volumeHistorySchedule(requested,hdr,phase);
        let result=lowVolumeTarget;
        for(const step of schedule){
          for(const mesh of selected)mesh.userData.tokieVolumePhase?.(step.phase);
          bindChecked(lowVolumeTarget);
          renderer.clear(true,true,true);renderer.render(scene,camera);
          if(!available())return false;
          result=schedule.length>1?averageVolume(lowVolumeTarget,step,lw,lh):lowVolumeTarget;
          if(!available())return false;
        }
        for(const [node,mask] of masks)node.layers.mask=selected.has(node)?0:mask;
        renderer.setRenderTarget(target,face,mip);renderer.setClearColor(oldColor,oldAlpha);
        renderer.shadowMap.enabled=oldShadow;renderer.autoClear=oldAuto;
        renderer.render(scene,camera);
        if(!available())return false;
        // The buffer contains SrcAlpha * RGBA from r170 AdditiveBlending.
        // One/One compositing must not multiply its alpha a second time.
        const u=volumeComposite.material.uniforms;
        u.volumeColor.value=result.texture;
        u.volumeSceneDepth.value=cameraDepth??null;
        u.useVolumeSceneDepth.value=!!cameraDepth;
        u.lowSize.value.set(lw,lh);u.cameraClip.value.set(camera.near,camera.far);
        u.orthographic.value=!!camera.isOrthographicCamera;
        renderer.shadowMap.enabled=false;renderer.autoClear=false;
        renderer.render(volumeComposite.scene,volumeComposite.camera);
        if(available()){lastVolumeSamples=schedule.length;return true;}
        return false;
      }catch(error){return false;}
      finally{
        for(const [node,mask] of masks)node.layers.mask=mask;
        for(const mesh of selected){mesh.userData.tokieVolumeRaster(w,h,false);mesh.userData.tokieVolumePhase?.(phase);}
        if(volumeAverage){const u=volumeAverage.material.uniforms;u.current.value=null;u.previous.value=null;}
        if(volumeComposite){
          const u=volumeComposite.material.uniforms;u.volumeColor.value=null;u.volumeSceneDepth.value=null;u.useVolumeSceneDepth.value=false;
        }
        renderer.shadowMap.enabled=oldShadow;renderer.autoClear=oldAuto;
        renderer.setRenderTarget(target,face,mip);renderer.setClearColor(oldColor,oldAlpha);
      }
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
      const scale=Math.min(1,shadowSlot===null?1:512/Math.max(w,h),renderer.capabilities.maxTextureSize/Math.max(w,h));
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
      lowVolumeTarget?.dispose();lowVolumeTarget=null;releaseVolumeHistory();
      if(volumeAverage){volumeAverage.geometry.dispose();volumeAverage.material.dispose();volumeAverage=null;}
      if(volumeComposite){volumeComposite.geometry.dispose();volumeComposite.material.dispose();volumeComposite=null;}
      renderer.dispose();
      renderer.forceContextLoss();
      canvas.remove();
    }

    return {canvas, available, render, renderTransmission, renderVolumeDepth, volumeSampleCount:()=>lastVolumeSamples, dispose};
  }

  root.TokieRendererCore = {create,lowVolumeSize,volumeHistorySchedule};
})(globalThis);
