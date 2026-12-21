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
  // Only consecutive playback frames of the same camera-independent pass may share history.
  function canReprojectVolume(previous,next){
    return !!previous&&!!next&&previous.key===next.key&&previous.w===next.w&&previous.h===next.h&&
      Number.isFinite(previous.time)&&Number.isFinite(next.time)&&next.time>previous.time&&next.time-previous.time<=.12&&next.frame===previous.frame+1;
  }
  // Phase 4.4a: bounded, half-resolution opaque GI inputs. No automatic render path.
  function ssgiBufferSize(w,h,maxTextureSize){
    if(![w,h,maxTextureSize].every(Number.isFinite)||w<1||h<1||maxTextureSize<1)return null;
    const scale=Math.min(.5,768/Math.max(w,h),Math.floor(maxTextureSize)/Math.max(w,h));
    return [Math.max(1,Math.ceil(w*scale)),Math.max(1,Math.ceil(h*scale))];
  }
  function ssgiCaptureMeshes(scene){
    if(scene.background||scene.environment||scene.fog||scene.overrideMaterial)return null;
    const meshes=[];let unsupported=false;
    scene.traverseVisible(node=>{
      if(node.isLight&&!(node.isDirectionalLight||node.isPointLight||node.isSpotLight))unsupported=true;
      if(node.isSprite||node.isLine||node.isPoints)unsupported=true;
      if(!node.isMesh)return;
      const m=node.material;
      if(m?.visible===false&&!Array.isArray(m))return;
      // Only static, opaque, untextured standard materials until the capture
      // passes can preserve all material/geometry features consistently.
      if(node.userData?.captionDecoration||node.isSkinnedMesh||node.isInstancedMesh||node.isBatchedMesh||node.morphTargetInfluences?.length||
        !node.geometry?.getAttribute("normal")||!m||Array.isArray(m)||!m.isMeshStandardMaterial||m.isMeshPhysicalMaterial||
        m.transparent||m.opacity!==1||!m.depthWrite||m.depthTest===false||m.colorWrite===false||m.wireframe||
        m.alphaTest>0||m.vertexColors||m.map||m.alphaMap||m.normalMap||m.bumpMap||m.displacementMap||m.roughnessMap||m.metalnessMap||
        m.lightMap||m.aoMap||m.envMap||m.emissiveMap||m.clippingPlanes?.length||m.polygonOffset||
        (m.emissive&&(m.emissive.r||m.emissive.g||m.emissive.b))||!m.color||
        ![m.color.r,m.color.g,m.color.b,m.metalness].every(Number.isFinite)){unsupported=true;return;}
      meshes.push(node);
    });
    return !unsupported&&meshes.length?meshes:null;
  }
  const SSGI_TRACE_SHADER="\nvarying vec2 vUv;\nuniform sampler2D gDepth,gNormal,gAlbedo,gMask;\nuniform mat4 projection,inverseProjection;\nuniform vec2 size;\nuniform vec3 lightDirection,lightColor,lightPosition,lightAim;\nuniform int lightType;\nuniform float lightRange,lightDecay,lightCone,lightPenumbra;\nuniform float gain,nearPlane,farPlane;\nvec3 positionAt(vec2 uv,float d){\n vec4 p=inverseProjection*vec4(uv*2.0-1.0,d*2.0-1.0,1.0);\n return p.xyz/p.w;\n}\nvec3 normalAt(vec2 uv){return normalize(texture2D(gNormal,uv).rgb*2.0-1.0);}\nbool projectPoint(vec3 p,out vec2 uv){\n if(p.z>=-nearPlane||p.z<=-farPlane)return false;\n vec4 h=projection*vec4(p,1.0);\n if(h.w<=0.0)return false;\n uv=h.xy/h.w*0.5+0.5;\n return all(greaterThan(uv,vec2(0.0)))&&all(lessThan(uv,vec2(1.0)));\n}\nbool traceRay(vec3 origin,vec3 dir,vec2 sourceUV,out vec2 hit){\n float prev=0.0;bool inFront=false;\n for(int j=1;j<=16;j++){\n  float t=160.0*pow(float(j)/16.0,1.5);\n  vec3 p=origin+dir*t;vec2 uv;\n  if(!projectPoint(p,uv))return false;\n  float depth=texture2D(gDepth,uv).r;\n  if(depth>=1.0){inFront=true;prev=t;continue;}\n  float diff=positionAt(uv,depth).z-p.z;\n  if(diff<0.0){inFront=true;prev=t;continue;}\n  if(!inFront)return false;\n  float lo=prev,hi=t;\n  for(int k=0;k<4;k++){\n   float mid=(lo+hi)*0.5;vec3 q=origin+dir*mid;vec2 mu;\n   if(!projectPoint(q,mu))return false;\n   float md=texture2D(gDepth,mu).r;\n   if(md<1.0&&positionAt(mu,md).z>=q.z)hi=mid;else lo=mid;\n  }\n  vec3 q=origin+dir*hi;\n  if(!projectPoint(q,hit))return false;\n  float hd=texture2D(gDepth,hit).r;\n  if(hd>=1.0||length((hit-sourceUV)*size)<1.5)return false;\n  float gap=positionAt(hit,hd).z-q.z;\n  if(gap<0.0||gap>min(5.0,max(0.5,-q.z*0.006)))return false;\n  return dot(normalAt(hit),dir)<-0.05;\n }\n return false;\n}\nvec3 directDiffuse(vec2 uv){\n vec3 n=normalAt(uv),incoming=lightDirection;\n float attenuation=1.0;\n if(lightType!=0){\n  vec2 texelUV=(floor(uv*size)+0.5)/size;\n  vec3 delta=lightPosition-positionAt(texelUV,texture2D(gDepth,texelUV).r);\n  float distanceToLight=length(delta);\n  if(distanceToLight<=0.000001||distanceToLight>=lightRange)return vec3(0.0);\n  incoming=delta/distanceToLight;\n  float r=distanceToLight/lightRange,r2=r*r;\n  float cutoff=max(0.0,1.0-r2*r2);\n  attenuation=65536.0*cutoff*cutoff/max(pow(distanceToLight,lightDecay),0.01);\n  if(lightType==2){\n   float outer=cos(lightCone),inner=cos(lightCone*(1.0-lightPenumbra));\n   float c=-dot(incoming,lightAim);\n   if(c<outer)return vec3(0.0);\n   if(inner>outer){\n    float x=clamp((c-outer)/(inner-outer),0.0,1.0);\n    attenuation*=x*x*(3.0-2.0*x);\n   }\n  }\n }\n return texture2D(gAlbedo,uv).rgb*lightColor*max(0.0,dot(n,incoming))*attenuation/3.14159265;\n}\nvoid main(){\n float d=texture2D(gDepth,vUv).r;\n if(d>=1.0||texture2D(gMask,vUv).r<0.5){gl_FragColor=vec4(0.0);return;}\n vec3 p=positionAt(vUv,d),n=normalAt(vUv);\n vec3 tangent=normalize(cross(abs(n.z)<0.9?vec3(0,0,1):vec3(0,1,0),n));\n vec3 bitangent=cross(n,tangent),sum=vec3(0.0);\n float phase=fract(sin(dot(floor(vUv*size),vec2(12.9898,78.233)))*43758.5453)*6.2831853;\n for(int i=0;i<4;i++){\n  float u=(float(i)+0.5)/4.0,a=phase+float(i)*2.39996323;\n  vec3 dir=normalize(tangent*(sqrt(u)*cos(a))+bitangent*(sqrt(u)*sin(a))+n*sqrt(1.0-u));\n  vec2 hit;\n  if(traceRay(p+n*max(0.5,min(2.0,-p.z*0.001)),dir,vUv,hit)){\n   // Unshadowed source only; evaluate incident light at the actual hit, not the model center.\n   sum+=directDiffuse(hit);\n  }\n }\n // Cosine PDF cancels the receiver Lambertian 1/pi; miss samples remain zero.\n gl_FragColor=vec4(clamp(sum*0.25*gain*texture2D(gAlbedo,vUv).rgb,vec3(0.0),vec3(1.5)),1.0);\n}";
  const SSGI_COMPOSITE_SHADER="varying vec2 vUv;\nuniform sampler2D baseColor,baseDepth,gDepth,gMask,gNormal,indirect;\nuniform mat4 inverseProjection;\nuniform vec2 lowSize;\nvec3 viewPosition(vec2 uv,float d){\n vec4 p=inverseProjection*vec4(uv*2.0-1.0,d*2.0-1.0,1.0);return p.xyz/p.w;\n}\nvec3 normalAt(vec2 uv){return normalize(texture2D(gNormal,uv).rgb*2.0-1.0);}\nvoid main(){\n vec4 base=texture2D(baseColor,vUv);\n float d=texture2D(baseDepth,vUv).r;\n vec2 nearest=(floor(vUv*lowSize)+0.5)/lowSize;\n float low=texture2D(gDepth,nearest).r;\n // Conservative mask/depth anchor: never borrow from another model or sky.\n if(base.a>0.0&&d<1.0&&low<1.0&&texture2D(gMask,nearest).r>0.5){\n  vec3 p=viewPosition(vUv,d),anchor=viewPosition(nearest,low),n=normalAt(nearest);\n  float z=p.z,lz=anchor.z;\n  float depthTol=min(4.0,max(0.5,-z*0.005));\n  float planeTol=min(2.0,max(0.25,-z*0.002));\n  if(abs(z-lz)<depthTol&&abs(dot(anchor-p,n))<planeTol){\n   vec2 pixel=vUv*lowSize-0.5,cell=floor(pixel),f=fract(pixel);\n   vec3 sum=vec3(0.0);float weights=0.0;\n   for(int y=0;y<2;y++)for(int x=0;x<2;x++){\n    vec2 offset=vec2(float(x),float(y));\n    vec2 uv=(clamp(cell+offset,vec2(0.0),lowSize-1.0)+0.5)/lowSize;\n    float td=texture2D(gDepth,uv).r;\n    if(td>=1.0||texture2D(gMask,uv).r<0.5)continue;\n    vec3 q=viewPosition(uv,td),tn=normalAt(uv);\n    float dz=abs(q.z-z),plane=abs(dot(q-p,n)),similarity=dot(n,tn);\n    if(dz>=depthTol||plane>=planeTol||similarity<0.8)continue;\n    vec2 axis=mix(1.0-f,f,offset);\n    float weight=axis.x*axis.y*exp(-plane/planeTol)*pow(max(0.0,similarity),8.0);\n    sum+=texture2D(indirect,uv).rgb*weight;weights+=weight;\n   }\n   if(weights>0.00001)base.rgb+=sum/weights;\n  }\n }\n gl_FragColor=base;\n #include <colorspace_fragment>\n}";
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
    let dynamicHistory=null,dynamicDepth=null,dynamicResolve=null,dynamicDepthCopy=null;
    const volumeShadowTargets=[null,null],volumeTransmissionTargets=[null,null];
    let ssgiTargets=null,ssgiBase=null,ssgiIndirect=null,ssgiTrace=null,ssgiComposite=null;

    function handleLoss(event) {
      dynamicHistory=null;releaseSSGIBuffers();releaseSSGIWork();
      event.preventDefault();
      onAvailabilityChange();
    }

    function handleRestore() {
      hdrFailed=false;lastVolumeSamples=1;dynamicHistory=null;
      // Three.js rebuilds its GPU caches before this listener runs.
      onAvailabilityChange();
    }

    canvas.addEventListener("webglcontextlost", handleLoss);
    canvas.addEventListener("webglcontextrestored", handleRestore);

    function available() {
      return !disposed && !context.isContextLost();
    }

    function render(scene, camera, nextWidth, nextHeight, volumeMeshes=null, cameraDepth=null, volumePhase=0, volumeSamples=1, dynamic=null) {
      lastVolumeSamples=1;
      if(!dynamic||!cameraDepth||!volumeMeshes?.length||volumeSamples!==1)dynamicHistory=null;
      if (!available()) return false;
      if (width !== nextWidth || height !== nextHeight) {
        renderer.setSize(nextWidth, nextHeight, false);
        width = nextWidth;
        height = nextHeight;
      }
      if(volumeMeshes?.length){
        const hdr=!hdrFailed&&renderer.extensions.has("EXT_color_buffer_float");
        if(hdr){
          if(renderLowVolume(scene,camera,nextWidth,nextHeight,volumeMeshes,cameraDepth,true,volumePhase,volumeSamples,dynamic))return available();
          hdrFailed=true;releaseVolumeHistory();
        }
        if(renderLowVolume(scene,camera,nextWidth,nextHeight,volumeMeshes,cameraDepth,false,volumePhase,1))return available();
      }
      if(!available())return false;
      renderer.render(scene, camera);
      return available();
    }

    // A6c1 proof: render one axis-aligned rectangular screen directly into
    // the already-sized output framebuffer. Coordinates are top-left pixels.
    // The screen is an opaque overlay; its depth is independent of the root.
    // Call after root beauty, before readback. No subsequent root depth pass
    // may reuse this rectangle without rebuilding depth. Offscreen portions
    // are cropped in clip space; tilted/depth-aware screens and effects are not wired.
    function renderDirectScreen(scene,camera,rect){
      if(!available()||!width||!height||renderer.getRenderTarget()!==null||
         !scene?.isScene||!camera?.isCamera||!rect)return false;
      const {x,y,w,h}=rect;
      if(![x,y,w,h,x+w,y+h].every(Number.isSafeInteger)||w<1||h<1)return false;
      const left=Math.max(0,x),top=Math.max(0,y),right=Math.min(width,x+w),bottom=Math.min(height,y+h);
      const visibleW=right-left,visibleH=bottom-top;
      if(visibleW<=0||visibleH<=0)return true;
      let view=camera;
      if(left!==x||top!==y||visibleW!==w||visibleH!==h){
        if(!camera.isOrthographicCamera&&!camera.isPerspectiveCamera)return false;
        // Remap the original screen NDC into the visible viewport. Keep Z and
        // homogeneous W unchanged, so perspective and near/far stay intact.
        const sx=w/visibleW,sy=h/visibleH;
        const tx=(2*(x-left)+w)/visibleW-1,ty=1-(2*(y-top)+h)/visibleH;
        const crop=new THREE.Matrix4().set(sx,0,0,tx,0,sy,0,ty,0,0,1,0,0,0,0,1);
        camera.updateWorldMatrix(true,false);
        view=camera.clone(false);
        view.matrixAutoUpdate=false;
        view.matrix.copy(camera.matrixWorld);
        view.matrixWorld.copy(camera.matrixWorld);
        view.matrixWorldInverse.copy(camera.matrixWorldInverse);
        view.matrixWorldNeedsUpdate=true;
        view.projectionMatrix.premultiply(crop);
        view.projectionMatrixInverse.copy(view.projectionMatrix).invert();
      }
      // Only the visible output pixels are drawn; no screen-sized render target
      // or oversized GPU viewport is allocated when the screen fills the view.
      const viewport=renderer.getViewport(new THREE.Vector4());
      const scissor=renderer.getScissor(new THREE.Vector4());
      const scissorTest=renderer.getScissorTest();
      const color=renderer.getClearColor(new THREE.Color()),alpha=renderer.getClearAlpha();
      const auto=renderer.autoClear,autoColor=renderer.autoClearColor,
        autoDepth=renderer.autoClearDepth,autoStencil=renderer.autoClearStencil,
        shadows=renderer.shadowMap.enabled;
      dynamicHistory=null;
      try{
        renderer.setViewport(left,height-bottom,visibleW,visibleH);
        renderer.setScissor(left,height-bottom,visibleW,visibleH);
        renderer.setScissorTest(true);
        renderer.setClearColor(0,1);
        renderer.autoClear=true;renderer.autoClearColor=true;
        renderer.autoClearDepth=true;renderer.autoClearStencil=false;
        // Minimal pass: no independent shadow/volume/refraction pipeline.
        renderer.shadowMap.enabled=false;
        renderer.render(scene,view);
        return available();
      }finally{
        renderer.setViewport(viewport);renderer.setScissor(scissor);
        renderer.setScissorTest(scissorTest);
        renderer.setClearColor(color,alpha);
        renderer.autoClear=auto;renderer.autoClearColor=autoColor;
        renderer.autoClearDepth=autoDepth;renderer.autoClearStencil=autoStencil;
        renderer.shadowMap.enabled=shadows;
      }
    }

    // Dedicated linear emission pass; never read the clipped default framebuffer.
    // A bounded temporary RGBA32F target avoids dependence on half-float readback.
    function captureEmission(scene,camera,w,h){
      if(!available()||!renderer.extensions.has("EXT_color_buffer_float")||
         !Number.isInteger(w)||!Number.isInteger(h)||w<1||h<1||Math.max(w,h)>256)return null;
      const previousTarget=renderer.getRenderTarget(),face=renderer.getActiveCubeFace(),mip=renderer.getActiveMipmapLevel();
      const color=renderer.getClearColor(new THREE.Color()),alpha=renderer.getClearAlpha(),auto=renderer.autoClear,shadow=renderer.shadowMap.enabled;
      let target=null;
      try{
        target=new THREE.WebGLRenderTarget(w,h,{type:THREE.FloatType,format:THREE.RGBAFormat,depthBuffer:true,stencilBuffer:false,
          minFilter:THREE.NearestFilter,magFilter:THREE.NearestFilter,generateMipmaps:false});
        target.texture.colorSpace=THREE.LinearSRGBColorSpace;
        renderer.setRenderTarget(target);
        if(context.checkFramebufferStatus(context.FRAMEBUFFER)!==context.FRAMEBUFFER_COMPLETE)return null;
        renderer.setClearColor(0,0);renderer.autoClear=false;renderer.shadowMap.enabled=false;
        renderer.clear(true,true,true);renderer.render(scene,camera);
        if(!available())return null;
        const bottomUp=new Float32Array(w*h*4);bottomUp.fill(NaN);
        renderer.readRenderTargetPixels(target,0,0,w,h,bottomUp);
        if(!available()||!bottomUp.every(Number.isFinite))return null;
        const data=new Float32Array(bottomUp.length),stride=w*4;
        for(let y=0;y<h;y++)data.set(bottomUp.subarray((h-1-y)*stride,(h-y)*stride),y*stride);
        return {width:w,height:h,data};
      }catch(error){return null;}
      finally{
        renderer.shadowMap.enabled=shadow;renderer.autoClear=auto;
        renderer.setRenderTarget(previousTarget,face,mip);renderer.setClearColor(color,alpha);
        target?.dispose();
      }
    }

    // Preserve original material alpha tests, skinning and displacement in
    // a depth-only prepass, then render color with the original light scope.
    function renderWithOpaqueDepth(scene,depthScene,camera,w,h,alphaPair=null){
      lastVolumeSamples=1;dynamicHistory=null;
      if(!available())return false;
      if(width!==w||height!==h){renderer.setSize(w,h,false);width=w;height=h;}
      const previousAuto=renderer.autoClear,previousShadow=renderer.shadowMap.enabled;
      const materials=new Map();
      try{
        depthScene.traverseVisible(node=>{
          if(!node.isMesh)return;
          for(const material of Array.isArray(node.material)?node.material:[node.material]){
            if(!materials.has(material)){materials.set(material,material.colorWrite);material.colorWrite=false;}
          }
        });
        renderer.setRenderTarget(null);renderer.autoClear=false;renderer.shadowMap.enabled=false;
        renderer.clear(true,true,true);renderer.render(depthScene,camera);
        for(const [material,write] of materials)material.colorWrite=write;
        renderer.shadowMap.enabled=previousShadow;
        if(alphaPair?.draws)renderAlphaGroupColors(scene,camera,alphaPair);
        else if(alphaPair)renderAlphaPairColors(scene,camera,alphaPair);
        else renderer.render(scene,camera);
        return available();
      }finally{
        for(const [material,write] of materials)material.colorWrite=write;
        renderer.autoClear=previousAuto;renderer.shadowMap.enabled=previousShadow;
      }
    }

    // Draw the part of A behind B, all of B, then the part of A in
    // front. A and B use original shaders and read the same opaque depth;
    // neither writes depth. This is a bounded two-plane intersection path.
    function renderAlphaPairColors(scene,camera,{first,second,plane,selectScope}){
      const m=first.material,oldClips=m.clippingPlanes,oldEnabled=renderer.localClippingEnabled;
      const visibleA=first.visible,visibleB=second.visible;
      const near=new THREE.Plane(new THREE.Vector3(...plane.slice(0,3)),plane[3]),far=near.clone().negate();
      try{
        renderer.localClippingEnabled=true;
        second.visible=false;m.clippingPlanes=[far];selectScope?.(0);renderer.render(scene,camera);
        first.visible=false;second.visible=visibleB;m.clippingPlanes=oldClips;selectScope?.(1);renderer.render(scene,camera);
        first.visible=visibleA;second.visible=false;m.clippingPlanes=[near];selectScope?.(0);renderer.render(scene,camera);
      }finally{
        first.visible=visibleA;second.visible=visibleB;m.clippingPlanes=oldClips;renderer.localClippingEnabled=oldEnabled;selectScope?.(null);
      }
    }

    // Reuse the original surface, depth buffer and per-plane light scope.
    // No additional render targets or reduced-resolution color buffers.
    function renderAlphaGroupColors(scene,camera,{models,draws,selectScope}){
      const saved=models.map(mesh=>({mesh,visible:mesh.visible,clips:mesh.material.clippingPlanes,intersection:mesh.material.clipIntersection}));
      const oldEnabled=renderer.localClippingEnabled;
      try{
        renderer.localClippingEnabled=true;
        for(const draw of draws){
          for(const [index,state] of saved.entries()){
            state.mesh.visible=index===draw.index&&state.visible;
            state.mesh.material.clippingPlanes=state.clips;
          }
          const material=models[draw.index].material;
          material.clipIntersection=false;
          material.clippingPlanes=draw.clips.map(p=>new THREE.Plane(new THREE.Vector3(...p.slice(0,3)),p[3]));
          selectScope?.(draw.index);renderer.render(scene,camera);
        }
      }finally{
        for(const state of saved){state.mesh.visible=state.visible;state.mesh.material.clippingPlanes=state.clips;state.mesh.material.clipIntersection=state.intersection;}
        renderer.localClippingEnabled=oldEnabled;selectScope?.(null);
      }
    }

    // Split only additive volume contributions. Preserve the full-size base pass.
    function releaseVolumeHistory(){
      dynamicHistory=null;dynamicDepth?.dispose();dynamicDepth=null;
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
    function fullScreen(uniforms,fragmentShader){
      const geometry=new THREE.PlaneGeometry(2,2);
      const material=new THREE.ShaderMaterial({uniforms,fragmentShader,
        vertexShader:"varying vec2 vUv; void main(){vUv=uv;gl_Position=vec4(position.xy,0.0,1.0);}",
        blending:THREE.NoBlending,depthTest:false,depthWrite:false,toneMapped:false});
      const quad=new THREE.Mesh(geometry,material);quad.frustumCulled=false;
      const scene=new THREE.Scene();scene.add(quad);
      return {geometry,material,scene,camera:new THREE.Camera()};
    }
    // Store log2 linear depth, with a negative sentinel for clear sky. RGBA16F
    // avoids the severe far-plane quantization of raw half-float projected depth.
    function reprojectVolume(sample,cameraDepth,camera,info,lw,lh){
      camera.updateMatrixWorld(true);
      const next={...info,w:lw,h:lh};
      const currentVP=new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
      const inverseVP=currentVP.clone().invert();
      const position=camera.getWorldPosition(new THREE.Vector3());
      const valid=canReprojectVolume(dynamicHistory,next);
      const read=valid?dynamicHistory.slot:-1,write=read===0?1:0;
      if(!dynamicDepth||dynamicDepth.width!==lw||dynamicDepth.height!==lh){
        dynamicDepth?.dispose();dynamicDepth=makeVolumeTarget(lw,lh,true);
        dynamicDepth.texture.minFilter=dynamicDepth.texture.magFilter=THREE.NearestFilter;
      }
      if(!volumeHistoryTargets[write])volumeHistoryTargets[write]=makeVolumeTarget(lw,lh,true);
      if(!dynamicResolve){
        dynamicResolve=fullScreen({
          current:{value:null},previous:{value:null},currentDepth:{value:null},previousDepth:{value:null},
          useHistory:{value:false},inverseVP:{value:new THREE.Matrix4()},previousVP:{value:new THREE.Matrix4()},
          clip:{value:new THREE.Vector2()},lowSize:{value:new THREE.Vector2()},orthographic:{value:false},cameraMove:{value:0}
        },`varying vec2 vUv;
          uniform sampler2D current,previous,currentDepth,previousDepth;
          uniform bool useHistory,orthographic;
          uniform mat4 inverseVP,previousVP;
          uniform vec2 clip,lowSize;
          uniform float cameraMove;
          float linearDepth(float d){return orthographic?mix(clip.x,clip.y,d):clip.x*clip.y/max(0.000001,clip.y-d*(clip.y-clip.x));}
          // Logarithmic RGB limits the influence of HDR outliers; alpha remains coverage.
          vec4 historySpace(vec4 v){return vec4(log2(1.0+max(v.rgb,vec3(0.0))),clamp(v.a,0.0,1.0));}
          vec4 displaySpace(vec4 v){return vec4(max(exp2(v.rgb)-1.0,vec3(0.0)),clamp(v.a,0.0,1.0));}
          float relativeDepth(float a,float b){return abs(a-b)/max(min(a,b),clip.x);}
          void main(){
            vec4 now=texture2D(current,vUv);gl_FragColor=now;
            if(!useHistory)return;
            float d=texture2D(currentDepth,vUv).r;
            // Surface-anchored approximation: do not reuse sky or large parallax.
            if(d>=1.0||cameraMove>0.03*linearDepth(d))return;
            vec4 world=inverseVP*vec4(vUv*2.0-1.0,d*2.0-1.0,1.0);
            if(abs(world.w)<0.000001)return;
            vec4 oldClip=previousVP*vec4(world.xyz/world.w,1.0);
            if(oldClip.w<=0.0)return;
            vec3 oldNdc=oldClip.xyz/oldClip.w;
            if(any(greaterThan(abs(oldNdc),vec3(1.0))))return;
            vec2 oldUV=oldNdc.xy*0.5+0.5;
            float motionPixels=length((oldUV-vUv)*lowSize);
            if(motionPixels>12.0)return;
            // Reconstruct history with four individually validated depth taps.
            // Reject taps rather than interpolate across a disocclusion.
            vec2 p=oldUV*lowSize-0.5,base=floor(p),f=fract(p);
            float expected=linearDepth(oldNdc.z*0.5+0.5);
            vec4 past=vec4(0.0);float support=0.0;
            for(int i=0;i<4;i++){
              vec2 o=vec2(mod(float(i),2.0),floor(float(i)*0.5));
              vec2 sampleUV=(clamp(base+o,vec2(0.0),lowSize-1.0)+0.5)/lowSize;
              float stored=texture2D(previousDepth,sampleUV).r;
              if(stored<0.0)continue;
              float oldDepth=exp2(stored)-1.0;
              if(abs(oldDepth-expected)>0.02*expected+0.5)continue;
              vec2 spatial=mix(1.0-f,f,o);
              float w=spatial.x*spatial.y;
              past+=texture2D(previous,sampleUV)*w;support+=w;
            }
            if(support<0.25)return;
            past/=support;

            // Estimate local distribution only from surfaces at similar depth.
            // Center is always included, even at the edge of the viewport.
            vec4 center=historySpace(now);
            vec4 lo=center,hi=center,first=center,second=center*center;
            float total=1.0,centerDepth=linearDepth(d);
            for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){
              if(x==0&&y==0)continue;
              vec2 uv=vUv+vec2(float(x),float(y))/lowSize;
              if(any(lessThan(uv,0.5/lowSize))||any(greaterThan(uv,1.0-0.5/lowSize)))continue;
              float raw=texture2D(currentDepth,uv).r;
              if(raw>=1.0)continue;
              float delta=relativeDepth(linearDepth(raw),centerDepth);
              if(delta>0.05)continue;
              float w=exp(-32.0*delta)/(1.0+float(x*x+y*y));
              vec4 v=historySpace(texture2D(current,uv));
              lo=min(lo,v);hi=max(hi,v);
              first+=v*w;second+=v*v*w;total+=w;
            }
            vec4 mean=first/total,sigma=sqrt(max(second/total-mean*mean,vec4(0.0)));
            float speed=clamp(motionPixels/12.0,0.0,1.0);
            float radius=mix(1.8,1.0,speed);
            vec4 pad=vec4(0.002,0.002,0.002,0.001);
            vec4 lower=min(center,max(lo,mean-radius*sigma))-pad;
            vec4 upper=max(center,min(hi,mean+radius*sigma))+pad;
            vec4 history=historySpace(past),delta=history-center;
            // Clip along the history-to-current vector; unlike independent
            // channel clamps this preserves the direction of the correction.
            vec4 limits=mix(center-lower,upper-center,step(vec4(0.0),delta));
            vec4 ratios=max(limits,vec4(0.0))/max(abs(delta),vec4(0.000001));
            float retain=min(1.0,min(min(ratios.r,ratios.g),min(ratios.b,ratios.a)));
            vec4 old=displaySpace(center+delta*retain);
            float confidence=clamp(support,0.0,1.0)*retain;
            float historyWeight=mix(0.8,0.35,speed)*confidence;
            // Blend in the original additive space, not logarithmic space.
            gl_FragColor=mix(now,old,historyWeight);
          }`);
        dynamicDepthCopy=fullScreen({depth:{value:null},clip:{value:new THREE.Vector2()},orthographic:{value:false}},`varying vec2 vUv;
          uniform sampler2D depth;uniform vec2 clip;uniform bool orthographic;
          void main(){
            float d=texture2D(depth,vUv).r;
            float z=orthographic?mix(clip.x,clip.y,d):clip.x*clip.y/max(0.000001,clip.y-d*(clip.y-clip.x));
            gl_FragColor=vec4(d>=1.0?-1.0:log2(1.0+z),0.0,0.0,1.0);
          }`);
      }
      const dst=volumeHistoryTargets[write],u=dynamicResolve.material.uniforms;
      u.current.value=sample.texture;u.previous.value=valid?volumeHistoryTargets[read].texture:sample.texture;
      u.currentDepth.value=cameraDepth;u.previousDepth.value=valid?dynamicDepth.texture:cameraDepth;
      u.useHistory.value=valid;u.inverseVP.value.copy(inverseVP);
      u.previousVP.value.copy(valid?dynamicHistory.vp:currentVP);
      u.clip.value.set(camera.near,camera.far);u.lowSize.value.set(lw,lh);
      u.orthographic.value=!!camera.isOrthographicCamera;
      u.cameraMove.value=valid?position.distanceTo(dynamicHistory.position):0;
      bindChecked(dst);renderer.render(dynamicResolve.scene,dynamicResolve.camera);
      // The old depth is no longer read once resolve completes; update it now.
      const d=dynamicDepthCopy.material.uniforms;d.depth.value=cameraDepth;
      d.clip.value.copy(u.clip.value);d.orthographic.value=u.orthographic.value;
      bindChecked(dynamicDepth);renderer.render(dynamicDepthCopy.scene,dynamicDepthCopy.camera);
      dynamicHistory={...next,slot:write,vp:currentVP,position};
      return dst;
    }
    function renderLowVolume(scene,camera,w,h,meshes,cameraDepth,hdr=false,phase=0,requested=1,dynamic=null){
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
        if(hdr&&dynamic&&cameraDepth&&schedule.length===1){
          result=reprojectVolume(result,cameraDepth,camera,dynamic,lw,lh);
        }else dynamicHistory=null;
        for(const [node,mask] of masks)node.layers.mask=selected.has(node)?0:mask;
        renderer.setRenderTarget(target,face,mip);renderer.setClearColor(oldColor,oldAlpha);
        renderer.shadowMap.enabled=oldShadow;renderer.autoClear=oldAuto;
        renderer.render(scene,camera);
        if(!available())return false;
        // Volume RGB is explicitly premultiplied and alpha is linear coverage.
        // One/One compositing must not multiply either a second time.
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
      }catch(error){dynamicHistory=null;return false;}
      finally{
        if(dynamicResolve){const u=dynamicResolve.material.uniforms;u.current.value=u.previous.value=u.currentDepth.value=u.previousDepth.value=null;u.useHistory.value=false;}
        if(dynamicDepthCopy)dynamicDepthCopy.material.uniforms.depth.value=null;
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

    function releaseSSGIBuffers(){
      if(ssgiTargets)for(const target of Object.values(ssgiTargets))target.dispose();
      ssgiTargets=null;
    }
    // Borrowed textures are valid only until the next capture, resize, release,
    // context loss or dispose. The caller must supply an isolated, direct-only
    // scene with a single common light scope; never feed the CPU GI result in.
    // This is a capture API, not an active SSGI compositor.
    function captureSSGIBuffers(scene,camera,w,h,{directOnly=false,receiverMeshes=null}={}){
      if(!available()||directOnly!==true||!renderer.extensions.has("EXT_color_buffer_float")||
        !(camera?.isPerspectiveCamera||camera?.isOrthographicCamera)||renderer.xr?.isPresenting)return null;
      const size=ssgiBufferSize(w,h,renderer.capabilities.maxTextureSize),meshes=ssgiCaptureMeshes(scene);
      if(!size||!meshes)return null;
      const [sw,sh]=size;
      const previousTarget=renderer.getRenderTarget(),previousFace=renderer.getActiveCubeFace(),previousMip=renderer.getActiveMipmapLevel();
      const previousColor=renderer.getClearColor(new THREE.Color()),previousAlpha=renderer.getClearAlpha();
      const previousShadow=renderer.shadowMap.enabled,previousAutoClear=renderer.autoClear;
      const replacements=new Map(),originals=meshes.map(mesh=>[mesh,mesh.material]);
      function makeTarget(type,depth=false){
        const t=new THREE.WebGLRenderTarget(sw,sh,{type,depthBuffer:true,stencilBuffer:false,
          minFilter:THREE.NearestFilter,magFilter:THREE.NearestFilter,generateMipmaps:false});
        t.texture.colorSpace=THREE.NoColorSpace;
        if(depth){
          t.depthTexture=new THREE.DepthTexture(sw,sh,THREE.UnsignedIntType);
          t.depthTexture.minFilter=t.depthTexture.magFilter=THREE.NearestFilter;
        }
        return t;
      }
      function draw(target){
        renderer.setRenderTarget(target);
        if(context.checkFramebufferStatus(context.FRAMEBUFFER)!==context.FRAMEBUFFER_COMPLETE)throw Error("SSGI framebuffer unavailable");
        renderer.clear(true,true,true);renderer.render(scene,camera);
        if(!available())throw Error("SSGI context unavailable");
      }
      try{
        if(!ssgiTargets||ssgiTargets.radiance.width!==sw||ssgiTargets.radiance.height!==sh){
          releaseSSGIBuffers();ssgiTargets={};
          ssgiTargets.radiance=makeTarget(THREE.HalfFloatType,true);
          ssgiTargets.normal=makeTarget(THREE.UnsignedByteType);
          ssgiTargets.albedo=makeTarget(THREE.UnsignedByteType);
        }
        renderer.setClearColor(0,0);renderer.autoClear=false;
        // Original direct-lit PBR outgoing radiance, linear HDR; may include specular.
        draw(ssgiTargets.radiance);
        renderer.shadowMap.enabled=false;
        for(const [mesh,m] of originals){
          if(!replacements.has(m)){
            const normal=new THREE.MeshNormalMaterial({side:m.side,flatShading:m.flatShading,toneMapped:false});
            replacements.set(m,{normal,albedo:null});
            const color=m.color.clone().multiplyScalar(1-Math.max(0,Math.min(1,m.metalness)));
            replacements.get(m).albedo=new THREE.MeshBasicMaterial({color,side:m.side,toneMapped:false});
          }
          mesh.material=replacements.get(m).normal;
        }
        draw(ssgiTargets.normal);
        for(const [mesh,m] of originals)mesh.material=replacements.get(m).albedo;
        draw(ssgiTargets.albedo);
        if(receiverMeshes){
          if(!ssgiTargets.mask)ssgiTargets.mask=makeTarget(THREE.UnsignedByteType);
          for(const [mesh,m] of originals){
            const r=replacements.get(m),key=receiverMeshes.has(mesh)?"white":"black";
            r[key]??=new THREE.MeshBasicMaterial({color:key==="white"?0xffffff:0x000000,side:m.side,toneMapped:false});
            mesh.material=r[key];
          }
          draw(ssgiTargets.mask);
        }
        return {mask:receiverMeshes?ssgiTargets.mask.texture:null,width:sw,height:sh,depth:ssgiTargets.radiance.depthTexture,radiance:ssgiTargets.radiance.texture,
          normal:ssgiTargets.normal.texture,albedo:ssgiTargets.albedo.texture,
          projection:camera.projectionMatrix.clone(),inverseProjection:camera.projectionMatrixInverse.clone(),
          near:camera.near,far:camera.far,orthographic:!!camera.isOrthographicCamera};
      }catch(error){
        releaseSSGIBuffers();return null;
      }finally{
        for(const [mesh,material] of originals)mesh.material=material;
        for(const {normal,albedo,white,black} of replacements.values()){normal.dispose();albedo?.dispose();white?.dispose();black?.dispose();}
        renderer.shadowMap.enabled=previousShadow;renderer.autoClear=previousAutoClear;
        renderer.setRenderTarget(previousTarget,previousFace,previousMip);
        renderer.setClearColor(previousColor,previousAlpha);
      }
    }

    function releaseSSGIWork(){
      ssgiBase?.dispose();ssgiIndirect?.dispose();ssgiBase=ssgiIndirect=null;
      for(const pass of [ssgiTrace,ssgiComposite])if(pass){pass.geometry.dispose();pass.material.dispose();}
      ssgiTrace=ssgiComposite=null;
    }
    // Only called with a single, identical unshadowed source in
    // all participating rows. On failure the scene caller renders CPU GI.
    function renderSSGI(scene,camera,w,h,receiver,others,light){
      if(!available()||renderer.getRenderTarget()!==null||!renderer.extensions.has("EXT_color_buffer_float")||
        w>renderer.capabilities.maxTextureSize||h>renderer.capabilities.maxTextureSize)return false;
      const oldColor=renderer.getClearColor(new THREE.Color()),oldAlpha=renderer.getClearAlpha(),oldAuto=renderer.autoClear;
      const previousError=renderer.debug.onShaderError,previousCheck=renderer.debug.checkShaderErrors;
      const visible=others.map(node=>[node,node.visible]);
      try{
        renderer.debug.checkShaderErrors=true;
        renderer.debug.onShaderError=()=>{throw Error("SSGI shader compilation failed");};
        const receiverMeshes=new Set();receiver.traverseVisible(n=>{if(n.isMesh)receiverMeshes.add(n);});
        const g=captureSSGIBuffers(scene,camera,w,h,{directOnly:true,receiverMeshes});
        if(!g?.mask)return false;
        function target(width,height,depth){
          const t=new THREE.WebGLRenderTarget(width,height,{type:THREE.HalfFloatType,depthBuffer:depth,stencilBuffer:false,
            minFilter:THREE.NearestFilter,magFilter:THREE.NearestFilter,generateMipmaps:false});
          t.texture.colorSpace=THREE.NoColorSpace;
          if(depth){t.depthTexture=new THREE.DepthTexture(width,height,THREE.UnsignedIntType);t.depthTexture.minFilter=t.depthTexture.magFilter=THREE.NearestFilter;}
          return t;
        }
        if(!ssgiBase||ssgiBase.width!==w||ssgiBase.height!==h){ssgiBase?.dispose();ssgiBase=target(w,h,true);}
        if(!ssgiIndirect||ssgiIndirect.width!==g.width||ssgiIndirect.height!==g.height){ssgiIndirect?.dispose();ssgiIndirect=target(g.width,g.height,false);}
        if(!ssgiTrace)ssgiTrace=fullScreen(Object.fromEntries(["gDepth","gNormal","gAlbedo","gMask","projection","inverseProjection","size","lightDirection","lightColor","lightPosition","lightAim","lightType","lightRange","lightDecay","lightCone","lightPenumbra","gain","nearPlane","farPlane"].map(k=>[k,{value:null}])),SSGI_TRACE_SHADER);
        if(!ssgiComposite)ssgiComposite=fullScreen(Object.fromEntries(["baseColor","baseDepth","gDepth","gMask","gNormal","indirect","inverseProjection","lowSize"].map(k=>[k,{value:null}])),SSGI_COMPOSITE_SHADER);
        function uniforms(pass,values){for(const [key,value] of Object.entries(values))pass.material.uniforms[key].value=value;}
        function draw(target,world,camera){
          renderer.setRenderTarget(target);
          if(target&&context.checkFramebufferStatus(context.FRAMEBUFFER)!==context.FRAMEBUFFER_COMPLETE)throw Error("SSGI target unavailable");
          renderer.clear(true,true,true);renderer.render(world,camera);
          if(!available())throw Error("SSGI context unavailable");
        }
        renderer.setClearColor(0,0);renderer.autoClear=false;
        camera.updateMatrixWorld(true);
        const direction=new THREE.Vector3(...(light.direction||[0,0,1])).transformDirection(camera.matrixWorldInverse);
        const position=new THREE.Vector3(...(light.position||[0,0,0])).applyMatrix4(camera.matrixWorldInverse);
        const aim=new THREE.Vector3(...(light.aim||[0,0,-1])).transformDirection(camera.matrixWorldInverse);
        uniforms(ssgiTrace,{gDepth:g.depth,gNormal:g.normal,gAlbedo:g.albedo,gMask:g.mask,projection:g.projection,inverseProjection:g.inverseProjection,
          size:new THREE.Vector2(g.width,g.height),lightDirection:direction,lightColor:new THREE.Vector3(...light.color),
          lightPosition:position,lightAim:aim,lightType:light.type==="spot"?2:light.type==="point"?1:0,
          lightRange:light.range??1,lightDecay:light.decay??2,lightCone:light.cone??0,lightPenumbra:light.penumbra??0,
          gain:2.5*Math.min(1,light.sourceGain??light.gain)*Math.min(1,light.giStrength),nearPlane:g.near,farPlane:g.far});
        draw(ssgiIndirect,ssgiTrace.scene,ssgiTrace.camera);
        for(const [node] of visible)node.visible=false;
        draw(ssgiBase,scene,camera);
        uniforms(ssgiComposite,{baseColor:ssgiBase.texture,baseDepth:ssgiBase.depthTexture,gDepth:g.depth,gMask:g.mask,gNormal:g.normal,indirect:ssgiIndirect.texture,inverseProjection:g.inverseProjection,lowSize:new THREE.Vector2(g.width,g.height)});
        if(width!==w||height!==h){renderer.setSize(w,h,false);width=w;height=h;}
        draw(null,ssgiComposite.scene,ssgiComposite.camera);
        return true;
      }catch(error){releaseSSGIWork();releaseSSGIBuffers();return false;}
      finally{
        for(const [node,wasVisible] of visible)node.visible=wasVisible;
        renderer.debug.onShaderError=previousError;renderer.debug.checkShaderErrors=previousCheck;
        renderer.autoClear=oldAuto;renderer.setRenderTarget(null);renderer.setClearColor(oldColor,oldAlpha);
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

    // Two independently lit surfaces, each contributing its nearest fragment.
    // The depth textures determine their order independently at every pixel.
    let solidLayers=null;
    function captureSolidLayer(scene,camera,w,h,index){
      if(!available()||index<0||index>1||w>renderer.capabilities.maxTextureSize||h>renderer.capabilities.maxTextureSize)return false;
      if(!solidLayers)solidLayers={targets:[],quad:null};
      const oldTarget=renderer.getRenderTarget(),oldAuto=renderer.autoClear,oldShadow=renderer.shadowMap.enabled;
      const saved=new Map();
      try{
        let target=solidLayers.targets[index];
        if(!target||target.width!==w||target.height!==h){
          target?.dispose();
          target=new THREE.WebGLRenderTarget(w,h,{depthBuffer:true,minFilter:THREE.NearestFilter,magFilter:THREE.NearestFilter});
          target.depthTexture=new THREE.DepthTexture(w,h,THREE.UnsignedIntType);
          solidLayers.targets[index]=target;
        }
        scene.traverseVisible(node=>{
          if(!node.isMesh)return;
          for(const m of Array.isArray(node.material)?node.material:[node.material]){
            if(!saved.has(m))saved.set(m,[m.depthWrite,m.blending]);
            m.depthWrite=true;m.blending=THREE.NoBlending;
          }
        });
        renderer.shadowMap.enabled=false;renderer.autoClear=true;
        renderer.setRenderTarget(target);renderer.clear(true,true,true);renderer.render(scene,camera);
        return available();
      }finally{
        for(const [m,[depth,blend]] of saved){m.depthWrite=depth;m.blending=blend;}
        renderer.setRenderTarget(oldTarget);renderer.autoClear=oldAuto;renderer.shadowMap.enabled=oldShadow;
      }
    }
    function compositeSolidLayers(){
      if(!solidLayers?.targets[0]||!solidLayers.targets[1]||!available())return false;
      const [a,b]=solidLayers.targets;
      if(a.width!==b.width||a.height!==b.height)return false;
      if(!solidLayers.quad){
        const material=new THREE.ShaderMaterial({
          uniforms:{a:{value:null},b:{value:null},da:{value:null},db:{value:null}},
          vertexShader:"varying vec2 v;void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}",
          fragmentShader:`varying vec2 v;uniform sampler2D a,b,da,db;
          void main(){
            vec4 x=texture2D(a,v),y=texture2D(b,v);
            float dx=texture2D(da,v).r,dy=texture2D(db,v).r;
            vec4 front=dx<=dy?x:y,back=dx<=dy?y:x;
            float alpha=front.a+back.a*(1.-front.a);
            vec3 rgb=front.rgb*front.a+back.rgb*back.a*(1.-front.a);
            gl_FragColor=vec4(alpha>0.?rgb/alpha:vec3(0.),alpha);
            #include <colorspace_fragment>
            gl_FragColor.rgb*=gl_FragColor.a;
          }`,
          depthTest:false,depthWrite:false,blending:THREE.NoBlending,toneMapped:false
        });
        const geometry=new THREE.PlaneGeometry(2,2),scene=new THREE.Scene();
        scene.add(new THREE.Mesh(geometry,material));
        solidLayers.quad={geometry,material,scene,camera:new THREE.Camera()};
      }
      const q=solidLayers.quad,u=q.material.uniforms;
      u.a.value=a.texture;u.b.value=b.texture;u.da.value=a.depthTexture;u.db.value=b.depthTexture;
      const auto=renderer.autoClear,target=renderer.getRenderTarget();
      try{
        if(width!==a.width||height!==a.height){renderer.setSize(a.width,a.height,false);width=a.width;height=a.height;}
        renderer.setRenderTarget(null);renderer.autoClear=true;renderer.render(q.scene,q.camera);
        return available();
      }finally{renderer.setRenderTarget(target);renderer.autoClear=auto;}
    }

    function dispose() {
      if (disposed) return;
      disposed = true;
      canvas.removeEventListener("webglcontextlost", handleLoss);
      canvas.removeEventListener("webglcontextrestored", handleRestore);
      releaseSSGIBuffers();releaseSSGIWork();
      transmissionTarget?.dispose();transmissionTarget=null;
      if(solidLayers){for(const t of solidLayers.targets)t?.dispose();solidLayers.quad?.geometry.dispose();solidLayers.quad?.material.dispose();solidLayers=null;}
      volumeDepthTarget?.dispose();volumeDepthTarget=null;
      for(let i=0;i<volumeShadowTargets.length;i++){volumeShadowTargets[i]?.dispose();volumeShadowTargets[i]=null;}
      for(let i=0;i<volumeTransmissionTargets.length;i++){volumeTransmissionTargets[i]?.dispose();volumeTransmissionTargets[i]=null;}
      lowVolumeTarget?.dispose();lowVolumeTarget=null;releaseVolumeHistory();
      if(volumeAverage){volumeAverage.geometry.dispose();volumeAverage.material.dispose();volumeAverage=null;}
      if(volumeComposite){volumeComposite.geometry.dispose();volumeComposite.material.dispose();volumeComposite=null;}
      for(const pass of [dynamicResolve,dynamicDepthCopy])if(pass){pass.geometry.dispose();pass.material.dispose();}
      dynamicResolve=dynamicDepthCopy=null;
      renderer.dispose();
      renderer.forceContextLoss();
      canvas.remove();
    }

    function clipPortal(draw,index=1){
      return (...args)=>{
        const planes=args[index]?.portalPlanes;
        if(!planes?.length)return draw(...args);
        const previous=renderer.clippingPlanes;
        renderer.clippingPlanes=[...previous,...planes.map(p=>new THREE.Plane(new THREE.Vector3(...p.slice(0,3)),p[3]))];
        try{return draw(...args);}finally{renderer.clippingPlanes=previous;}
      };
    }
    return {canvas, available, render:clipPortal(render), renderDirectScreen, captureEmission, renderWithOpaqueDepth:clipPortal(renderWithOpaqueDepth,2), captureSolidLayer:clipPortal(captureSolidLayer), compositeSolidLayers, renderSSGI, captureSSGIBuffers, releaseSSGIBuffers, renderTransmission, renderVolumeDepth, volumeSampleCount:()=>lastVolumeSamples, resetDynamicVolumeHistory:()=>{dynamicHistory=null;}, dispose};
  }

  root.TokieRendererCore = {create,lowVolumeSize,volumeHistorySchedule,canReprojectVolume,ssgiBufferSize,ssgiCaptureMeshes,SSGI_TRACE_SHADER,SSGI_COMPOSITE_SHADER};
})(globalThis);
