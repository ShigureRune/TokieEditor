/* Depth-tested, camera-facing emissive geometry for positional light sources. */
(function (root) {
  "use strict";

  function emitterTexture(THREE, core, tubeGlow=false, profile=0) {
    const size = 64;
    const data = new Uint8Array(size * size * 4);
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const radius = 2 * Math.hypot(x + 0.5 - size / 2, y + 0.5 - size / 2) / size;
        const i = (y * size + x) * 4;
        data.fill(255, i, i + 3);
        const alpha = core
          ? Math.exp(-radius * radius * 110)
          : tubeGlow ? TokieLightRender.cameraBloomAlpha(radius,profile) : 0.42 * Math.exp(-radius * radius * 5.5);
        data[i + 3] = Math.round(255 * alpha);
      }
    }
    const texture = new THREE.DataTexture(data, size, size);
    texture.magFilter = texture.minFilter = THREE.LinearFilter;
    texture.needsUpdate = true;
    return texture;
  }

  function starburstTexture(THREE) {
    const size = 256, data = new Uint8Array(size * size * 4);
    const rays = [
      [Math.PI / 4, 0.92, 0.0028], [-Math.PI / 4, 0.92, 0.0028],
      [0, 0.52, 0.0015], [Math.PI / 2, 0.52, 0.0015],
      [Math.PI / 8, 0.34, 0.0011], [-Math.PI / 8, 0.34, 0.0011],
      [3 * Math.PI / 8, 0.34, 0.0011], [-3 * Math.PI / 8, 0.34, 0.0011]
    ];
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const nx = (2 * (x + 0.5) / size - 1) * 1.5, ny = (2 * (y + 0.5) / size - 1) * 1.5;
      let alpha = 0;
      for (const [angle, reach, width] of rays) {
        const along = nx * Math.cos(angle) + ny * Math.sin(angle);
        const across = -nx * Math.sin(angle) + ny * Math.cos(angle);
        if (along > 0) alpha += 0.8 * Math.exp(-across * across / width) * Math.exp(-along / reach);
        else if (along < 0) alpha += 0.8 * Math.exp(-across * across / width) * Math.exp(along / (reach * 0.62));
      }
      const i = (y * size + x) * 4;
      data[i] = data[i + 1] = data[i + 2] = 255;
      data[i + 3] = Math.round(255 * Math.min(0.82, alpha));
    }
    const texture = new THREE.DataTexture(data, size, size);
    texture.magFilter = texture.minFilter = THREE.LinearFilter;
    texture.needsUpdate = true;
    return texture;
  }

  // Approximate light scattering with softly weighted nested cone shells.
  // No beam is drawn in clear air; no solid cylinder or opaque end cap.
  function spotBeam(THREE) {
    const segments=48,rings=24,shells=9,positions=[],density=[],indices=[];
    for(let shell=0;shell<shells;shell++){
      const radiusScale=(shell+1)/shells,weight=Math.pow(1-radiusScale,1.6)*.22,base=positions.length/3;
      for(let ring=0;ring<=rings;ring++){
        const t=ring/rings,amount=weight*Math.pow(1-t,1.2)*Math.min(1,t*16);
        for(let segment=0;segment<=segments;segment++){
          const angle=2*Math.PI*segment/segments;
          positions.push(radiusScale*t*Math.cos(angle),-t,radiusScale*t*Math.sin(angle));
          density.push(amount);
        }
      }
      for(let ring=0;ring<rings;ring++)for(let segment=0;segment<segments;segment++){
        const a=base+ring*(segments+1)+segment,b=a+segments+1;indices.push(a,b,a+1,a+1,b,b+1);
      }
    }
    const geometry=new THREE.BufferGeometry();
    geometry.setAttribute("position",new THREE.Float32BufferAttribute(positions,3));
    geometry.setAttribute("beamDensity",new THREE.Float32BufferAttribute(density,1));
    geometry.setIndex(indices);
    const material=new THREE.ShaderMaterial({
      uniforms:{beamColor:{value:new THREE.Color(0xffffff)},beamStrength:{value:0}},
      vertexShader:`attribute float beamDensity;
        varying vec3 beamLocalPosition;
        varying float beamDensityValue;
        void main(){
          beamLocalPosition=position;
          beamDensityValue=beamDensity;
          gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);
        }`,
      fragmentShader:`uniform vec3 beamColor;
        uniform float beamStrength;
        varying vec3 beamLocalPosition;
        varying float beamDensityValue;
        void main(){
          float depth=clamp(-beamLocalPosition.y,0.0,1.0);
          float radial=length(beamLocalPosition.xz)/max(depth,0.001);
          float angle=atan(beamLocalPosition.z,beamLocalPosition.x);
          float wave=0.5+0.5*sin(angle*18.0+depth*1.8+sin(angle*3.0-depth*4.0)*0.18);
          float shafts=0.46+0.54*pow(max(wave,0.0),14.0);
          float centerScatter=0.22+0.78*exp(-radial*radial*2.7);
          float softEdge=1.0-smoothstep(0.76,1.0,radial);
          float axialFade=pow(max(0.0,1.0-depth),0.75)*smoothstep(0.0,0.055,depth);
          float alpha=clamp(beamDensityValue*shafts*centerScatter*softEdge*axialFade*beamStrength*4.2,0.0,0.22);
          gl_FragColor=vec4(beamColor,alpha);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
      transparent:true,depthTest:true,depthWrite:false,side:THREE.DoubleSide,blending:THREE.AdditiveBlending,toneMapped:false
    });
    const mesh=new THREE.Mesh(geometry,material);mesh.frustumCulled=false;mesh.visible=false;
    return {mesh,update(range,angle,color,strength){
      const radius=range*Math.tan(THREE.MathUtils.degToRad(angle/2));
      mesh.scale.set(radius,range,radius);mesh.visible=range>0&&strength>0;material.uniforms.beamColor.value.set(color);material.uniforms.beamStrength.value=Math.max(0,strength);
    },dispose(){geometry.dispose();material.dispose();}};
  }

  // Bounded cone volume: integrate single scattering along the view ray.
  // The unit proxy extends from y=0 (source) to y=-1 (far end).
  // Independent periodic void-and-cluster rank tile; no imported shader assets.
  function createVolumeNoiseTile(){
    const size=32,count=size*size,mask=size-1,half=count/2;
    const order=Array.from({length:count},(_,i)=>i),occupied=new Uint8Array(count),energy=new Float64Array(count),ranks=new Uint16Array(count);
    let state=0x572aa93d;
    for(let i=count-1;i>0;i--){
      state^=state<<13;state^=state>>>17;state^=state<<5;
      const j=(state>>>0)%(i+1);[order[i],order[j]]=[order[j],order[i]];
    }
    const kernel=[];
    for(let y=-4;y<=4;y++)for(let x=-4;x<=4;x++)kernel.push([x,y,Math.exp(-(x*x+y*y)/4.5)]);
    function change(index,sign){
      occupied[index]=sign>0?1:0;
      const x=index&mask,y=index>>5;
      for(const [dx,dy,w] of kernel)energy[(((y+dy)&mask)<<5)|((x+dx)&mask)]+=sign*w;
    }
    function extreme(filled){
      let best=-1,value=filled?-Infinity:Infinity;
      for(let i=0;i<count;i++)if(occupied[i]===filled&&(filled?energy[i]>value:energy[i]<value)){best=i;value=energy[i];}
      return best;
    }
    for(let i=0;i<half;i++)change(order[i],1);
    for(let i=0;i<count*4;i++){
      const cluster=extreme(1);change(cluster,-1);
      const hole=extreme(0);
      if(energy[hole]>=energy[cluster]-1e-9){change(cluster,1);break;}
      change(hole,1);
    }
    const seed=occupied.slice(),seedEnergy=energy.slice();
    for(let rank=half-1;rank>=0;rank--){const index=extreme(1);ranks[index]=rank;change(index,-1);}
    occupied.set(seed);energy.set(seedEnergy);
    for(let rank=half;rank<count;rank++){const index=extreme(0);ranks[index]=rank;change(index,1);}
    return Uint8Array.from(ranks,rank=>rank>>2);
  }
  // Four deterministic tile translations; phase zero retains original sampling.
  function volumeNoisePhase(phase){return [[0,0],[19,7],[7,21],[27,13]][Math.max(0,Math.min(3,Math.floor(phase)||0))].slice();}
  let volumeNoiseBytes=null;
  function volumeBeam(THREE) {
    const geometry=new THREE.BoxGeometry(2,1,2);
    geometry.translate(0,-.5,0);
    const uniforms={
      beamColor:{value:new THREE.Color(0xffffff)},beamStrength:{value:0},
      mediumDensity:{value:0},anisotropy:{value:.35},coneAspect:{value:1},multipleScattering:{value:0},
      localEye:{value:new THREE.Vector3()},localForward:{value:new THREE.Vector3()},
      orthographicView:{value:false},sceneDepth:{value:null},useSceneDepth:{value:false},
      screenSize:{value:new THREE.Vector2(1,1)},clipPlanes:{value:new THREE.Vector2(.5,10000)},
      localToView:{value:new THREE.Matrix4()},
      beamShadowDepth:{value:null},beamShadowStrength:{value:0},beamShadowNear:{value:.001},
      beamShadowTexel:{value:1/512},localToLightClip:{value:new THREE.Matrix4()},parallelBeam:{value:false},
      tubeVolume:{value:false},tubeHalfLength:{value:0},tubeFalloff:{value:1},tubeAspect:{value:1},
      beamGlassColor:{value:null},beamGlassDepth:{value:null},useBeamGlass:{value:false},
      volumeNoise:{value:null},useVolumeNoise:{value:false},volumeNoiseOffset:{value:new THREE.Vector2()},volumeOffscreen:{value:false},volumeHDR:{value:false}
    };
    const material=new THREE.ShaderMaterial({
      uniforms,
      vertexShader:`varying vec3 localPosition;
        void main(){
          localPosition=position;
          gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);
        }`,
      fragmentShader:`varying vec3 localPosition;
        uniform vec3 beamColor,localEye,localForward;
        uniform float beamStrength,mediumDensity,anisotropy,coneAspect,multipleScattering;
        uniform bool orthographicView,useSceneDepth,parallelBeam,tubeVolume;
        uniform float tubeHalfLength,tubeFalloff,tubeAspect;
        uniform sampler2D sceneDepth;
        uniform vec2 screenSize,clipPlanes;
        uniform mat4 localToView,localToLightClip;
        uniform sampler2D beamShadowDepth,beamGlassColor,beamGlassDepth;
        uniform bool useBeamGlass,useVolumeNoise;
        uniform sampler2D volumeNoise;
        uniform vec2 volumeNoiseOffset;
        uniform bool volumeOffscreen,volumeHDR;
        uniform float beamShadowStrength,beamShadowNear,beamShadowTexel;
        vec3 beamVisibility(vec3 q){
          if(beamShadowStrength<=0.0)return vec3(1.0);
          vec4 projected=localToLightClip*vec4(q,1.0);
          if(projected.w<=0.0)return vec3(1.0);
          vec2 uv=projected.xy/projected.w*0.5+0.5;
          float depth=-q.y;
          if(depth<=beamShadowNear||depth>=1.0||any(lessThan(uv,vec2(0.0)))||any(greaterThan(uv,vec2(1.0))))return vec3(1.0);
          vec3 visible=vec3(0.0);
          float projectedDepth=projected.z/projected.w*0.5+0.5;
          for(int j=0;j<4;j++){
            vec2 offset=vec2(mod(float(j),2.0),floor(float(j)*0.5))-0.5;
            vec2 tap=clamp(uv+offset*beamShadowTexel,vec2(0.0),vec2(1.0));
            float d=texture2D(beamShadowDepth,tap).r;
            float blocker=parallelBeam?mix(beamShadowNear,1.0,d):beamShadowNear/max(0.000001,1.0-d*(1.0-beamShadowNear));
            float open=step(depth-0.0015,blocker);
            vec3 tint=vec3(1.0);
            if(useBeamGlass&&open>0.0){
              float glassDepth=texture2D(beamGlassDepth,tap).r;
              if(glassDepth+0.00002<projectedDepth)tint=texture2D(beamGlassColor,tap).rgb;
            }
            visible+=open*tint;
          }
          return mix(vec3(1.0),visible*0.25,beamShadowStrength);
        }
        // HG phase normalized to one at g=0, bounded for editor exposure.
        float volumePhaseHG(float mu,float g){
          return min(4.0,(1.0-g*g)/pow(max(0.001,1.0+g*g-2.0*g*mu),1.5));
        }
        // Bounded local escape-probability approximation. Higher HG orders
        // broaden the lobe: convolution of ideal HG phases gives g^order.
        float higherOrderPhase(float mu,float g,float depth,float radial){
          if(multipleScattering<=0.0)return 0.0;
          float transverse=(1.0-radial)*coneAspect*(parallelBeam?1.0:depth);
          float extent=max(0.0,min(min(depth,1.0-depth),transverse));
          // CPU converts opt-in world-distance density to this beam-range-normalized metric.
          // Legacy media retain the original density.
          // This local path estimate is not a traced secondary ray.
          float probability=0.6*(1.0-exp(-4.0*mediumDensity*extent));
          float g2=g*g;
          return multipleScattering*probability*(volumePhaseHG(mu,g2)+probability*volumePhaseHG(mu,g2*g));
        }
        float safeComponent(float v){return abs(v)<0.000001?(v<0.0?-0.000001:0.000001):v;}
        void main(){
          // March backwards from the proxy's exit face, then integrate front-to-back.
          vec3 delta=localPosition-localEye;
          vec3 ray=orthographicView?normalize(localForward):normalize(delta);
          vec3 invRay=1.0/vec3(safeComponent(ray.x),safeComponent(ray.y),safeComponent(ray.z));
          vec3 a=(vec3(-1.0,-1.0,-1.0)-localPosition)*invRay;
          vec3 b=(vec3(1.0,0.0,1.0)-localPosition)*invRay;
          vec3 nearT=min(a,b);
          float entry=max(nearT.x,max(nearT.y,nearT.z));
          float eyeLimit=orthographicView?dot(delta,ray):length(delta);
          float span=min(max(-entry,0.0),max(eyeLimit,0.0));
          float exitOffset=0.0;
          if(useSceneDepth){
            float d=texture2D(sceneDepth,gl_FragCoord.xy/screenSize).r;
            if(d<1.0){
              float n=clipPlanes.x,f=clipPlanes.y;
              float stopDepth=orthographicView?mix(n,f,d):n*f/max(0.000001,f-d*(f-n));
              float exitDepth=-(localToView*vec4(localPosition,1.0)).z;
              float slope=-(localToView*vec4(ray,0.0)).z;
              exitOffset=clamp((exitDepth-stopDepth)/max(slope,0.000001),0.0,span);
              span-=exitOffset;
            }
          }
          if(span<0.00001)discard;
          vec3 metric=tubeVolume?vec3(1.0,tubeAspect,1.0):vec3(coneAspect,1.0,coneAspect);
          vec3 viewDirection=-normalize(ray*metric);
          float metricLength=length(ray*metric);
          // Geometric interval progression: normalized exponential distribution
          // with endpoint ratio 4, using one multiply rather than exp per step.
          const float growth=1.0594630943592953; // 4^(1/24)
          float travel=0.0;
          float stepLength=span*(growth-1.0)/3.0;
          float jitter=0.5;
          if(useVolumeNoise){
            vec2 pixel=mod(floor(gl_FragCoord.xy),32.0);
            vec2 tileUV=(mod(pixel+volumeNoiseOffset,32.0)+0.5)/32.0;
            jitter=(texture2D(volumeNoise,tileUV).r*255.0+0.5)/256.0;
          }
          float g=clamp(anisotropy,-0.8,0.8);
          float remaining=1.0;
          vec3 scatter=vec3(0.0);
          for(int i=0;i<24;i++){
            float nextDistance=i==23?span:min(span,travel+stepLength);
            float ds=(nextDistance-travel)*metricLength;
            vec3 q=localPosition-ray*(exitOffset+span-mix(travel,nextDistance,jitter));
            travel=nextDistance;
            stepLength*=growth;
            if(ds<=0.0)continue;
            float depth=-q.y;
            if(depth<=0.0||depth>=1.0)continue;
            // Capsule around the entire tube, measured in units of the scattering radius.
            // Keep the cone/parallel branches unchanged; tube phase is isotropic.
            if(tubeVolume){
              float y=(q.y+0.5)*tubeAspect;
              float dist=length(vec3(q.x,y-clamp(y,-tubeHalfLength,tubeHalfLength),q.z));
              if(dist>=1.0)continue;
              float attenuation=exp(-mediumDensity*2.0*ds);
              scatter+=vec3(remaining*(1.0-attenuation)*pow(max(0.0,1.0-dist),tubeFalloff));
              remaining*=attenuation;
              continue;
            }
            float radial=parallelBeam?max(abs(q.x),abs(q.z)):length(q.xz)/max(depth,0.0001);
            if(radial>=1.0)continue;
            float edge=1.0-smoothstep(0.75,1.0,radial);
            float axial=parallelBeam?smoothstep(0.0,0.1,depth)*(1.0-smoothstep(0.9,1.0,depth)):smoothstep(0.0,0.04,depth)*(1.0-smoothstep(0.8,1.0,depth));
            vec3 lightDirection=parallelBeam?vec3(0.0,-1.0,0.0):normalize(q*metric);
            float mu=dot(lightDirection,viewDirection);
            float phase=volumePhaseHG(mu,g)+higherOrderPhase(mu,g,depth,radial);
            float extinction=mediumDensity*2.0*ds;
            float attenuation=exp(-extinction);
            float lightFalloff=parallelBeam?1.0:1.0/(1.0+4.0*dot(q*metric,q*metric));
            scatter+=remaining*(1.0-attenuation)*edge*axial*phase*lightFalloff*beamVisibility(q);
            remaining*=attenuation;
          }
          float peak=max(scatter.r,max(scatter.g,scatter.b));
          float energy=min(max(0.0,peak*beamStrength),1024.0);
          float coverage=clamp(energy,0.0,1.0);
          gl_FragColor=vec4(beamColor*(scatter/max(peak,0.000001)),coverage);
          #include <tonemapping_fragment>
          // Keep display-space additive color, but supply valid premultiplied
          // coverage to both WebGL's transparent canvas and Canvas2D copies.
          // The previous SrcAlpha/SrcAlpha rule squared alpha and could lose
          // faint RGB contributions when the browser composited the canvas.
          if(volumeOffscreen){
            gl_FragColor=sRGBTransferOETF(gl_FragColor);
          }else{
            #include <colorspace_fragment>
          }
          gl_FragColor=vec4(gl_FragColor.rgb*(volumeHDR?energy:coverage),coverage);
        }`,
      transparent:true,depthTest:true,depthWrite:false,side:THREE.BackSide,
      blending:THREE.CustomBlending,blendEquation:THREE.AddEquation,
      blendSrc:THREE.OneFactor,blendDst:THREE.OneFactor,
      blendEquationAlpha:THREE.AddEquation,blendSrcAlpha:THREE.OneFactor,blendDstAlpha:THREE.OneFactor,toneMapped:false
    });
    const mesh=new THREE.Mesh(geometry,material);
    mesh.frustumCulled=false;mesh.visible=false;
    mesh.userData.tokieVolumePhase=phase=>{const p=volumeNoisePhase(phase);uniforms.volumeNoiseOffset.value.set(...p);};
    mesh.userData.tokieVolumeRaster=(w,h,offscreen,hdr=false)=>{
      uniforms.screenSize.value.set(w||1,h||1);uniforms.volumeOffscreen.value=!!offscreen;
      uniforms.volumeHDR.value=!!offscreen&&!!hdr;
      // All raster modes use the same explicit premultiplied One/One blend.
    };
    mesh.userData.tokieVolumeDepth=(data,w,h)=>{
      uniforms.sceneDepth.value=data??null;uniforms.useSceneDepth.value=!!data;
      uniforms.screenSize.value.set(w||1,h||1);material.depthTest=!data;
    };
    const inverse=new THREE.Matrix4(),direction=new THREE.Vector3();
    const spotCamera=new THREE.PerspectiveCamera(),parallelCamera=new THREE.OrthographicCamera(),origin=new THREE.Vector3(),target=new THREE.Vector3(),up=new THREE.Vector3(),edgePoint=new THREE.Vector3();
    const down=new THREE.Vector3(0,-1,0),parallelDirection=new THREE.Vector3();
    let shadowStrength=0,noiseTexture=null;
    mesh.userData.tokieVolumeShadow={
      camera(){
        if(!mesh.visible||shadowStrength<=0)return null;
        mesh.updateWorldMatrix(true,false);
        origin.set(0,0,0).applyMatrix4(mesh.matrixWorld);
        target.set(0,-1,0).applyMatrix4(mesh.matrixWorld);
        edgePoint.set(1,0,0).applyMatrix4(mesh.matrixWorld);
        const range=origin.distanceTo(target),radius=origin.distanceTo(edgePoint);
        if(!Number.isFinite(range)||!Number.isFinite(radius)||range<.001||radius<=0)return null;
        up.set(0,0,1).transformDirection(mesh.matrixWorld);
        const lightCamera=uniforms.parallelBeam.value?parallelCamera:spotCamera;
        lightCamera.position.copy(origin);lightCamera.up.copy(up);lightCamera.lookAt(target);
        if(lightCamera.isOrthographicCamera)Object.assign(lightCamera,{left:-radius,right:radius,top:radius,bottom:-radius});
        else{lightCamera.fov=2*Math.atan(radius/range)*180/Math.PI;lightCamera.aspect=1;}
        lightCamera.near=range*.001;lightCamera.far=range;
        lightCamera.updateProjectionMatrix();lightCamera.updateMatrixWorld(true);
        return lightCamera;
      },
      bind(texture,camera,glass=null){
        uniforms.beamGlassColor.value=glass?.color??null;
        uniforms.beamGlassDepth.value=glass?.depth??null;
        uniforms.useBeamGlass.value=!!(texture&&camera&&glass?.color&&glass?.depth);
        uniforms.beamShadowDepth.value=texture??null;
        uniforms.beamShadowStrength.value=texture&&camera?shadowStrength:0;
        if(!texture||!camera)return;
        uniforms.beamShadowNear.value=camera.near/camera.far;
        uniforms.beamShadowTexel.value=1/Math.max(1,texture.image?.width||512);
        uniforms.localToLightClip.value.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse).multiply(mesh.matrixWorld);
      }
    };
    mesh.onBeforeRender=(_renderer,_scene,camera)=>{
      inverse.copy(mesh.matrixWorld).invert();
      uniforms.localEye.value.setFromMatrixPosition(camera.matrixWorld).applyMatrix4(inverse);
      camera.getWorldDirection(direction);
      uniforms.localForward.value.copy(direction).transformDirection(inverse);
      uniforms.orthographicView.value=!!camera.isOrthographicCamera;
      uniforms.clipPlanes.value.set(camera.near,camera.far);
      uniforms.localToView.value.multiplyMatrices(camera.matrixWorldInverse,mesh.matrixWorld);
    };
    return {mesh,update(range,angle,color,strength,volume){
      const parallel=Array.isArray(volume?.direction)&&volume.direction.length===3&&volume.direction.every(Number.isFinite)&&Math.hypot(...volume.direction)>0;
      const tube=Number.isFinite(volume?.tubeRadius)&&volume.tubeRadius>0&&Number.isFinite(volume?.tubeHalfLength)&&volume.tubeHalfLength>0;
      const radius=tube?volume.tubeRadius:parallel?volume.half:range*Math.tan(THREE.MathUtils.degToRad(angle/2));
      mesh.visible=!!volume&&Number.isFinite(range)&&Number.isFinite(radius)&&range>0&&radius>0&&strength>0&&volume.density>0;
      shadowStrength=mesh.visible?Math.max(0,Math.min(1,volume.shadowStrength||0)):0;
      if(!mesh.visible)return;
      if(!noiseTexture){
        try{
          volumeNoiseBytes??=createVolumeNoiseTile();
          noiseTexture=new THREE.DataTexture(volumeNoiseBytes,32,32,THREE.RedFormat,THREE.UnsignedByteType);
          noiseTexture.minFilter=noiseTexture.magFilter=THREE.NearestFilter;
          noiseTexture.generateMipmaps=false;noiseTexture.unpackAlignment=1;noiseTexture.needsUpdate=true;
          uniforms.volumeNoise.value=noiseTexture;uniforms.useVolumeNoise.value=true;
        }catch(error){noiseTexture?.dispose();noiseTexture=null;uniforms.volumeNoise.value=null;uniforms.useVolumeNoise.value=false;}
      }
      uniforms.parallelBeam.value=parallel;
      uniforms.tubeVolume.value=tube;
      uniforms.tubeHalfLength.value=tube?volume.tubeHalfLength/radius:0;
      uniforms.tubeAspect.value=tube?range/radius:1;
      uniforms.tubeFalloff.value=tube?volume.tubeFalloff:1;
      if(tube){mesh.quaternion.identity();mesh.position.set(0,range/2,0);}
      else if(parallel){
        parallelDirection.fromArray(volume.direction).normalize();
        mesh.quaternion.setFromUnitVectors(down,parallelDirection);
        mesh.position.copy(parallelDirection).multiplyScalar(-range/2);
      }else{mesh.quaternion.identity();mesh.position.set(0,0,0);}
      mesh.scale.set(radius,range,radius);
      uniforms.beamColor.value.set(color);uniforms.beamStrength.value=Math.max(0,strength);
      uniforms.mediumDensity.value=volume.density;uniforms.anisotropy.value=volume.anisotropy;
      uniforms.multipleScattering.value=Number.isFinite(volume.multipleScattering)?Math.max(0,Math.min(1,volume.multipleScattering)):0;
      uniforms.coneAspect.value=radius/range;
    },dispose(){noiseTexture?.dispose();noiseTexture=null;geometry.dispose();material.dispose();}};
  }
  function switchableBeam(THREE){
    const legacy=spotBeam(THREE),volume=volumeBeam(THREE),mesh=new THREE.Group();
    mesh.add(legacy.mesh,volume.mesh);
    return {mesh,update(range,angle,color,strength,settings){
      const enabled=!!settings&&settings.density>0;
      legacy.update(range,angle,color,enabled?0:strength);
      volume.update(range,angle,color,settings?.strength??0,settings);
    },dispose(){legacy.dispose();volume.dispose();}};
  }

  function mirrorBall(THREE) {
    const width=256,height=128,data=new Uint8Array(width*height*4);
    for(let y=0;y<height;y++)for(let x=0;x<width;x++){
      const i=(y*width+x)*4;
      data.set(TokieLightRender.mirrorTileColor((x+.5)/width,1-(y+.5)/height),i);
      data[i+3]=255;
    }
    const texture=new THREE.DataTexture(data,width,height);
    texture.colorSpace=THREE.SRGBColorSpace;
    texture.magFilter=THREE.NearestFilter;texture.minFilter=THREE.LinearFilter;
    texture.needsUpdate=true;
    const geometry=new THREE.SphereGeometry(.5,48,32);
    const material=new THREE.MeshBasicMaterial({map:texture,toneMapped:false});
    // View-space shading gives the silver mosaic a spherical silhouette, not a flat luminous disk.
    material.onBeforeCompile=shader=>{
      shader.vertexShader="varying vec3 tokieBallNormal;\n"+shader.vertexShader.replace("#include <project_vertex>","tokieBallNormal=normalize(normalMatrix*normal);\n#include <project_vertex>");
      shader.fragmentShader="varying vec3 tokieBallNormal;\n"+shader.fragmentShader.replace("#include <color_fragment>","#include <color_fragment>\n diffuseColor.rgb *= 0.40+0.60*max(0.0,dot(normalize(tokieBallNormal),normalize(vec3(-1.0,1.0,1.0))));");
    };
    material.customProgramCacheKey=()=>"tokie-mosaic-sphere";
    const mesh=new THREE.Mesh(geometry,material);mesh.visible=false;
    return {mesh,update(e){
      mesh.visible=!!e?.visible&&e.opacity>0;
      if(!mesh.visible)return;
      mesh.scale.setScalar(e.size);
      mesh.rotation.y=e.spin||0;
      material.opacity=Math.min(1,e.opacity*2.2);
      const transparent=material.opacity<.999;
      if(material.transparent!==transparent){material.transparent=transparent;material.needsUpdate=true;}
    },dispose(){geometry.dispose();material.dispose();texture.dispose();}};
  }

  function emitter(THREE) {
    const haloTexture = emitterTexture(THREE, false), coreTexture = emitterTexture(THREE, true);
    const flareMap = starburstTexture(THREE);
    const haloMaterial = new THREE.SpriteMaterial({
      map: haloTexture, transparent: true, depthWrite: false,
      blending: THREE.AdditiveBlending, toneMapped: false, color: 0xffffff
    });
    const coreMaterial = new THREE.SpriteMaterial({
      map: coreTexture, transparent: true, depthWrite: false,
      blending: THREE.AdditiveBlending, toneMapped: false, color: 0xffffff
    });
    const flareMaterial = new THREE.SpriteMaterial({
      map: flareMap, transparent: true, depthWrite: false, depthTest: true,
      blending: THREE.AdditiveBlending, toneMapped: false, color: 0xffffff
    });
    const model = new THREE.Group(), halo = new THREE.Sprite(haloMaterial), core = new THREE.Sprite(coreMaterial);
    const flare = new THREE.Sprite(flareMaterial);
    flare.renderOrder = 2;
    halo.renderOrder = 3;
    core.renderOrder = 4;
    const beam = switchableBeam(THREE);
    const ball = mirrorBall(THREE);
    model.add(beam.mesh, flare, halo, core, ball.mesh);
    // Preserve the old emissive-only tube. New tubes use independent glass and fittings.
    let tube=null,glass=null,parts=null,geometry=null,metal=null,insulator=null,pinMaterial=null,fixture=null,fixtureGeometries=null,fixtureMaterials=null;
    function updateFixture(e){
      if(fixture)fixture.visible=false;
      const rows=e?.fixtureParts||[];
      if(!rows.length)return;
      if(!fixture){
        fixture=new THREE.Group();model.add(fixture);
        fixtureGeometries={
          box:new THREE.BoxGeometry(1,1,1),
          cylinder:new THREE.CylinderGeometry(.5,.5,1,24),
          cover:new THREE.CylinderGeometry(.5,.5,1,32,1,true),
          ring:new THREE.TorusGeometry(.5,.045,6,24).rotateX(Math.PI/2),
          link:new THREE.TorusGeometry(.5,.075,6,16)
        };
        fixtureMaterials={
          housing:new THREE.MeshStandardMaterial(),
          reflector:new THREE.MeshStandardMaterial(),
          guard:new THREE.MeshStandardMaterial({metalness:.4,roughness:.38}),
          cover:new THREE.MeshPhysicalMaterial({transparent:true,depthWrite:false,roughness:.18,metalness:0,clearcoat:1})
        };
      }
      fixture.visible=true;
      const mats=fixtureMaterials;
      mats.housing.color.set(e.fixtureColor);mats.housing.metalness=e.fixtureMetalness/100;mats.housing.roughness=Math.max(.04,e.fixtureRoughness/100);
      mats.reflector.color.set(e.fixtureColor);mats.reflector.metalness=Math.max(.45,e.fixtureMetalness/100);mats.reflector.roughness=Math.max(.04,e.fixtureRoughness/100*.65);
      mats.guard.color.set(e.fixtureColor);mats.cover.color.set(e.fixtureCoverColor);mats.cover.opacity=e.fixtureCoverOpacity/100;mats.cover.roughness=Math.max(.04,e.fixtureCoverRoughness/100);
      for(let i=0;i<rows.length;i++){
        const part=rows[i];let mesh=fixture.children[i];
        if(!mesh){mesh=new THREE.Mesh(fixtureGeometries[part.shape],mats[part.role]);fixture.add(mesh);}
        mesh.geometry=fixtureGeometries[part.shape];mesh.material=mats[part.role];mesh.visible=true;
        mesh.position.set(...part.position);mesh.rotation.set(0,part.angle,0);mesh.scale.set(...part.size);
      }
      for(let i=rows.length;i<fixture.children.length;i++)fixture.children[i].visible=false;
    }
    let bloomGroup=null;const bloomTextures=new Map();
    function updateTubeBloom(e){
      if(bloomGroup)bloomGroup.visible=false;
      const rows=e?.visible?(e.cameraBloomRows??(e.tubeLength?TokieLightRender.fluorescentBloom(e,e.opacity):[])):[];
      if(!rows.length)return;
      if(!bloomGroup){bloomGroup=new THREE.Group();model.add(bloomGroup);}
      bloomGroup.visible=true;
      for(let i=0;i<rows.length;i++){
        const p=rows[i],profile=p.profile??0;let sprite=bloomGroup.children[i];
        if(!bloomTextures.has(profile))bloomTextures.set(profile,emitterTexture(THREE,false,true,profile));
        const texture=bloomTextures.get(profile);
        if(!sprite){sprite=new THREE.Sprite(new THREE.SpriteMaterial({map:texture,transparent:true,depthWrite:false,depthTest:true,blending:THREE.AdditiveBlending,toneMapped:false}));bloomGroup.add(sprite);}
        sprite.material.map=texture;
        sprite.visible=true;sprite.position.set(0,p.offset,0);sprite.scale.setScalar(p.radius*2);
        sprite.material.color.set(e.color);sprite.material.opacity=p.opacity;
      }
      for(let i=rows.length;i<bloomGroup.children.length;i++)bloomGroup.children[i].visible=false;
    }
    function updateTube(e){
      if(tube)tube.visible=false;
      if(glass)glass.visible=false;
      if(parts)parts.visible=false;
      updateFixture(e?.visible&&e.glassMaterial?e:null);
      if(!e||!e.visible)return;
      if(!e.glassMaterial){
        if(!tube){
          tube=new THREE.Mesh(new THREE.CylinderGeometry(.5,.5,1,16),new THREE.MeshBasicMaterial({color:0xffffff,toneMapped:false,transparent:true,depthWrite:false}));
          model.add(tube);
        }
        tube.visible=e.opacity>0; tube.scale.set(e.size,e.tubeLength,e.size);
        tube.material.color.set(e.color).lerp(new THREE.Color(0xffffff),.35);
        tube.material.opacity=Math.min(1,e.opacity*2.2);
        return;
      }
      if(!glass){
        geometry=new THREE.CylinderGeometry(.5,.5,1,24);
        glass=new THREE.Mesh(geometry,new THREE.MeshPhysicalMaterial({color:0xffffff,emissive:0xffffff,roughness:.3,metalness:0,clearcoat:.6,toneMapped:false}));
        model.add(glass);
        parts=new THREE.Group();model.add(parts);
        metal=new THREE.MeshStandardMaterial({color:0xc0c0c0,metalness:.4,roughness:.32});
        insulator=new THREE.MeshStandardMaterial({color:0x282828,roughness:.65});
        pinMaterial=new THREE.MeshStandardMaterial({color:0xc8a55a,metalness:.4,roughness:.28});
        for(let i=0;i<2;i++)for(const material of [metal,insulator,pinMaterial,pinMaterial])parts.add(new THREE.Mesh(geometry,material));
      }
      const g=glass.material, glow=Math.min(1,e.opacity*2.2);
      glass.visible=true;glass.scale.set(e.size,e.tubeLength,e.size);
      g.color.set(e.glassColor);g.emissive.set(e.color);g.emissiveIntensity=glow;
      g.roughness=Math.max(.04,e.glassRoughness/100);
      g.specularIntensity=e.glassReflection/100;
      g.clearcoat=e.glassHighlight/100*e.glassReflection/100;
      g.clearcoatRoughness=g.roughness;
      g.opacity=Math.max(e.glassOpacity/100,glow);
      const translucent=g.opacity<.999;
      if(g.transparent!==translucent){g.transparent=translucent;g.depthWrite=!translucent;g.needsUpdate=true;}
      parts.visible=e.capVisible||e.pinVisible;
      metal.color.set(e.capColor);insulator.color.set(e.insulatorColor);pinMaterial.color.set(e.pinColor);
      const d=e.size,l=d*e.capLengthRatio/100,disc=d*.075,pinLen=d*.22;
      for(let i=0;i<2;i++){
        const sign=i?1:-1,edge=sign*e.tubeLength/2;
        const [cap,face,p1,p2]=parts.children.slice(i*4,i*4+4);
        cap.visible=face.visible=e.capVisible;
        cap.scale.set(d*1.02,l,d*1.02);cap.position.set(0,edge+sign*l/2,0);
        face.scale.set(d*.94,disc,d*.94);face.position.set(0,edge+sign*(l+disc/2),0);
        for(const [j,pin] of [p1,p2].entries()){
          pin.visible=e.pinVisible;pin.scale.set(d*.076,pinLen,d*.076);
          pin.position.set((j?1:-1)*d*.195,edge+sign*((e.capVisible?l+disc:0)+pinLen/2),0);
        }
      }
    }
    // Capture only the actual emissive cylinder. Fittings retain local depth
    // as black geometry; flare, beam and legacy additive sprites are excluded.
    function withTubeEmissionMaterials(plan,draw){
      const source=glass?.visible?glass:tube?.visible?tube:null;
      if(!source)return false;
      const emission=new THREE.MeshBasicMaterial({color:new THREE.Color(plan.color).multiplyScalar(plan.radiance),toneMapped:false,fog:false,depthTest:true,depthWrite:true});
      const black=new THREE.MeshBasicMaterial({color:0,toneMapped:false,fog:false,depthTest:true,depthWrite:true});
      const replaced=[],hidden=[];
      try{
        model.traverseVisible(o=>{
          if(o===source||o.isMesh&&parts&&o.parent===parts){
            replaced.push([o,o.material]);o.material=o===source?emission:black;
          }else if(o.isMesh||o.isSprite||o.isLine||o.isPoints){hidden.push([o,o.visible]);o.visible=false;}
        });
        return draw();
      }finally{
        for(const [o,m] of replaced)o.material=m;
        for(const [o,visible] of hidden)o.visible=visible;
        emission.dispose();black.dispose();
      }
    }
    return {T: THREE, model, halo, core, flare, beam, ball, updateTube, updateTubeBloom, withTubeEmissionMaterials, emitter: true, dispose() {
      if(tube){tube.geometry.dispose();tube.material.dispose();}
      if(glass){geometry.dispose();glass.material.dispose();metal.dispose();insulator.dispose();pinMaterial.dispose();}
      if(fixture){for(const g of Object.values(fixtureGeometries))g.dispose();for(const m of Object.values(fixtureMaterials))m.dispose();}
      if(bloomGroup){for(const s of bloomGroup.children)s.material.dispose();for(const texture of bloomTextures.values())texture.dispose();bloomTextures.clear();}
      haloMaterial.dispose(); coreMaterial.dispose(); flareMaterial.dispose();
      haloTexture.dispose(); coreTexture.dispose(); flareMap.dispose(); beam.dispose(); ball.dispose();
    }};
  }

  // Neutral base plus colored exposure in linear RGB, or timeline-only exposure when a lower-layer light is active.
  // Illumination cannot alter alpha or light a pure black channel.
  function attachPlaneExposure(THREE, material, mirrorSurface = false) {
    const capacity = 16;
    const count = {value: 0}, spotlightOnlyExposure = {value: false};
    const sources = Array.from({length: capacity}, () => new THREE.Vector4());
    const colors = Array.from({length: capacity}, () => new THREE.Color());
    const directions = Array.from({length: capacity}, () => new THREE.Vector4());
    const shapes = Array.from({length: capacity}, () => new THREE.Vector4());
    const originalCompile=material.onBeforeCompile, originalKey=material.customProgramCacheKey();
    material.customProgramCacheKey = () => originalKey+(mirrorSurface?"-tokie-mirror-surface-r170":"-tokie-plane-exposure-mirror-r170");
    material.onBeforeCompile = (shader, renderer) => {
      originalCompile.call(material,shader,renderer);
      shader.uniforms.tokieLightCount = count;
      shader.uniforms.tokieSpotlightOnlyExposure = spotlightOnlyExposure;
      shader.uniforms.tokieLightSources = {value: sources};
      shader.uniforms.tokieLightColors = {value: colors};
      shader.uniforms.tokieLightDirections = {value: directions};
      shader.uniforms.tokieLightShapes = {value: shapes};
      shader.vertexShader = "varying vec3 tokieWorldPosition;\nvarying vec3 tokieWorldNormal;\n" + shader.vertexShader.replace(
        "#include <project_vertex>",
        "tokieWorldPosition = (modelMatrix * vec4(transformed, 1.0)).xyz;\n" +
        "tokieWorldNormal = normalize(cross(modelMatrix[0].xyz, modelMatrix[1].xyz));\n#include <project_vertex>"
      );
      shader.fragmentShader = `
        varying vec3 tokieWorldPosition;
        varying vec3 tokieWorldNormal;
        uniform int tokieLightCount;
        uniform bool tokieSpotlightOnlyExposure;
        uniform vec4 tokieLightSources[${capacity}];
        uniform vec3 tokieLightColors[${capacity}];
        uniform vec4 tokieLightDirections[${capacity}];
        uniform vec4 tokieLightShapes[${capacity}];
      ` + shader.fragmentShader.replace(mirrorSurface?"#include <opaque_fragment>":"#include <color_fragment>", `
        ${mirrorSurface?"":"#include <color_fragment>"}
        vec3 remaining = vec3(1.0);
        for (int i = 0; i < ${capacity}; ++i) {
          if (i >= tokieLightCount) break;
          vec4 source = tokieLightSources[i];
          vec4 direction = tokieLightDirections[i];
          vec4 shape = tokieLightShapes[i];
          vec3 delta = tokieWorldPosition - source.xyz;
          float radialDistance = length(delta);
          if (shape.x == 3.0) {
            vec2 across = vec2(dot(delta.xy, direction.xy),
                               dot(delta.xy, vec2(-direction.y, direction.x)));
            vec2 edge = max(vec2(0.0), abs(across) - shape.yz);
            radialDistance = length(vec3(edge, delta.z));
          }
          float gain = source.w > 0.0
            ? pow(max(0.0, 1.0 - radialDistance / source.w), direction.w)
            : 1.0;
          if (shape.x == 1.0 && radialDistance > 0.000001) {
            float angle = acos(clamp(dot(delta / radialDistance, direction.xyz), -1.0, 1.0));
            gain *= shape.z > 0.0
              ? clamp((1.0 - angle / shape.y) / shape.z, 0.0, 1.0)
              : step(angle, shape.y);
          } else if (shape.x == 2.0) {
            gain *= abs(dot(tokieWorldNormal, direction.xyz));
          } else if (shape.x == 4.0) {
            if (source.w <= 0.0 || radialDistance > source.w || abs(delta.z) >= source.w) continue;
            float planeRadius = sqrt(max(0.0, source.w * source.w - delta.z * delta.z));
            float depthGain = pow(max(0.0, 1.0 - delta.z * delta.z / (source.w * source.w)), max(0.1, direction.w) * 0.5);
            float rotation = atan(direction.y, direction.x);
            vec3 coverage = vec3(0.0);
            int totalDots = max(1, int(shape.z));
            int dots = min(totalDots, 128);
            for (int dotIndex = 0; dotIndex < 128; ++dotIndex) {
              if (dotIndex >= dots) break;
              int dotNumber = dotIndex * totalDots / dots;
              float q = (float(dotNumber) + 0.5) / float(totalDots);
              float angle = rotation - float(dotNumber) * 2.39996323;
              vec2 center = vec2(cos(angle), sin(angle)) * planeRadius * sqrt(q);
              float hit = max(0.0, 1.0 - length(delta.xy - center) / max(0.001, shape.y));
              float dotGain = depthGain * hit * pow(1.0 - q, max(0.1, direction.w) * 0.5);
              vec3 tint = vec3(1.0);
              if (shape.w > 0.5) {
                float hue = fract((float(dotNumber)*137.508 + (shape.w > 1.5 ? direction.z : 0.0))/360.0);
                vec3 srgb = clamp(abs(fract(hue + vec3(0.0, 2.0/3.0, 1.0/3.0))*6.0-3.0)-1.0,0.0,1.0);
                tint = mix(srgb/12.92,pow((srgb+0.055)/1.055,vec3(2.4)),step(vec3(0.04045),srgb));
              }
              coverage = 1.0 - (1.0 - coverage) * (1.0 - tokieLightColors[i] * tint * dotGain);
            }
            remaining *= 1.0 - coverage;
            continue;
          }
          remaining *= 1.0 - tokieLightColors[i] * gain;
        }
        // Any active scoped timeline light removes the neutral base.
        // In clear air with no scoped light, retain normal 2D media colors.
        ${mirrorSurface?"outgoingLight += diffuseColor.rgb * (1.0 - remaining);\n#include <opaque_fragment>":"diffuseColor.rgb *= tokieSpotlightOnlyExposure ? 2.0 * (1.0 - remaining) : 2.0 - remaining;"}
      `);
    };
    material.needsUpdate=true;
    return (rows,disableStudio) => {
      if(mirrorSurface)rows=rows.filter(row=>row.shape[0]===4);
      count.value = Math.min(rows.length, capacity);
      spotlightOnlyExposure.value = disableStudio ?? rows.slice(0, capacity).some(row => (row.shape[0] === 1 || row.shape[0] === 4) && row.gain > 0);
      for (let i = 0; i < count.value; i++) {
        const {x, y, z, range, color, gain, falloff, direction, shape} = rows[i];
        sources[i].set(x, y, z, range);
        colors[i].set(color).multiplyScalar(gain);
        directions[i].set(...direction, falloff);
        shapes[i].set(shape[0],shape[1],shape[2],rows[i].cloudShadow?2:rows[i].mirrorColorMode||0);
      }
    };
  }

  // Physical BRDF with an editor-specific neutral base: the video stays visible
  // without incident lights. Real specular highlights depend on N, L and V.
  // Bind a projected cloud extinction field to the direct sunlight only.
  // The same ground field is shared by planar and native PBR materials.
  const cloudBindings=new WeakMap();
  function bindCloudShadow(THREE,material,shadow,legacy=false){
    let state=cloudBindings.get(material);
    if(!state&&!shadow)return;
    if(!state){
      const texture=new THREE.DataTexture(new Uint8Array([255,255,255,255]),1,1,THREE.RGBAFormat);
      texture.minFilter=texture.magFilter=THREE.LinearFilter;texture.needsUpdate=true;
      state={texture,map:null,enabled:{value:0},bounds:{value:new THREE.Vector4()},direction:{value:new THREE.Vector3(0,1,0)},maxY:{value:0},legacy};
      cloudBindings.set(material,state);
      const prior=material.onBeforeCompile,priorKey=material.customProgramCacheKey;
      material.customProgramCacheKey=function(){return (priorKey?.call(this)??"")+"|tokie-cloud-shadow-v1-"+legacy;};
      material.onBeforeCompile=function(shader,renderer){
        prior?.call(this,shader,renderer);
        shader.uniforms.tokieCloudMap=state.sampler??={value:state.texture};
        shader.uniforms.tokieCloudEnabled=state.enabled;
        shader.uniforms.tokieCloudBounds=state.bounds;
        shader.uniforms.tokieCloudDirection=state.direction;
        shader.uniforms.tokieCloudMaxY=state.maxY;
        shader.vertexShader="varying vec3 tokieCloudWorld;\n"+shader.vertexShader.replace("#include <project_vertex>",
          "tokieCloudWorld=(modelMatrix*vec4(transformed,1.0)).xyz;\n#include <project_vertex>");
        shader.fragmentShader=`
          varying vec3 tokieCloudWorld;
          uniform sampler2D tokieCloudMap;
          uniform float tokieCloudEnabled,tokieCloudMaxY;
          uniform vec4 tokieCloudBounds;
          uniform vec3 tokieCloudDirection;
          float tokieCloudTransmission(){
            if(tokieCloudEnabled<0.5 || tokieCloudWorld.y>=tokieCloudMaxY)return 1.0;
            vec2 p=tokieCloudWorld.xz-tokieCloudDirection.xz*tokieCloudWorld.y/tokieCloudDirection.y;
            vec2 uv=(p-tokieCloudBounds.xy)*tokieCloudBounds.zw;
            if(any(lessThanEqual(uv,vec2(0.0)))||any(greaterThanEqual(uv,vec2(1.0))))return 1.0;
            // Approximate diffuse light scattered around an optically thick cloud.
            return 0.16+0.84*texture2D(tokieCloudMap,uv).r;
          }
        `+shader.fragmentShader;
        if(legacy){
          shader.fragmentShader=shader.fragmentShader.replace("remaining *= 1.0 - tokieLightColors[i] * gain;",
            "if(shape.x==2.0 && shape.w==2.0)gain*=tokieCloudTransmission();\n          remaining *= 1.0 - tokieLightColors[i] * gain;");
        }else if(shader.fragmentShader.includes("#include <lights_fragment_begin>")){
          const chunk=THREE.ShaderChunk.lights_fragment_begin.replace("getDirectionalLightInfo( directionalLight, directLight );",`
            getDirectionalLightInfo( directionalLight, directLight );
            if(tokieCloudEnabled>0.5 && dot(directLight.direction,normalize((viewMatrix*vec4(tokieCloudDirection,0.0)).xyz))>0.99999)
              directLight.color*=tokieCloudTransmission();
          `);
          shader.fragmentShader=shader.fragmentShader.replace("#include <lights_fragment_begin>",chunk);
        }
      };
      material.addEventListener("dispose",()=>{state.texture.dispose();cloudBindings.delete(material);});
      material.needsUpdate=true;
    }
    const map=shadow?globalThis.TokieCumulus?.groundShadowMap(shadow):null;
    state.enabled.value=map?1:0;
    if(map&&state.map!==map){
      state.texture.dispose();state.texture=new THREE.DataTexture(map.data,map.size,map.size,THREE.RGBAFormat);
      state.texture.minFilter=state.texture.magFilter=THREE.LinearFilter;state.texture.needsUpdate=true;
      // Keep the uniform object alive across material recompilation.
      if(state.sampler)state.sampler.value=state.texture;
      state.bounds.set(...map.bounds);state.direction.set(...map.direction);state.maxY.value=map.maxY;state.map=map;
    }
  }
  function planePBR(THREE, base) {
    const material = new THREE.MeshPhysicalMaterial({
      map: base.map, side: base.side, transparent: base.transparent,
      alphaTest: base.alphaTest, depthWrite: base.depthWrite, toneMapped: false
    });
    const neutralBase = {value: 1};
    material.userData.tokieNeutralBase = neutralBase;
    material.userData.tokieBaseCoverage = {transparent:base.transparent,alphaTest:base.alphaTest,depthWrite:base.depthWrite};
    material.customProgramCacheKey = () => "tokie-neutral-pbr-shadow-r170";
    material.onBeforeCompile = shader => {
      shader.uniforms.tokieNeutralBase = neutralBase;
      shader.fragmentShader = "uniform float tokieNeutralBase;\n" + shader.fragmentShader.replace("#include <shadowmap_pars_fragment>", "#include <shadowmap_pars_fragment>\n#include <shadowmask_pars_fragment>").replace(
        "#include <emissivemap_fragment>",
        "#include <emissivemap_fragment>\n totalEmissiveRadiance += diffuseColor.rgb * tokieNeutralBase * getShadowMask();"
      );
    };
    return material;
  }

  function updatePlanePBR(material, settings, exposure = [], disableStudio, nativeRefraction = false) {
    material.userData.tokieNeutralBase.value = (disableStudio ?? (settings.receiveLight && exposure.slice(0,16).some(row => (row.shape[0] === 1 || row.shape[0] === 4) && row.gain > 0))) ? 0 : 1;
    material.color.set(settings.color);
    material.roughness = Math.max(0.04, settings.roughness / 100);
    material.metalness = settings.metallic / 100;
    material.specularIntensity = settings.reflectivity / 100;
    material.emissive.set(settings.emissionColor);
    material.emissiveIntensity = settings.emission / 100;
    // Only enable native transmission on the verified static opaque plane path.
    const transmission=nativeRefraction&&Number.isFinite(settings.transmission)?Math.max(0,Math.min(1,settings.transmission/100)):0;
    if((material.transmission>0)!==(transmission>0))material.needsUpdate=true;
    material.transmission=transmission;
    material.ior=transmission&&Number.isFinite(settings.ior)?Math.max(1,Math.min(2.333,settings.ior)):1.5;
    material.thickness=transmission&&Number.isFinite(settings.thickness)?Math.max(0,Math.min(256,settings.thickness)):0;
    material.userData.tokieNeutralBase.value*=1-transmission;
    // Apply opacity once, retaining the source texture's cutout coverage.
    const coverage=material.userData.tokieBaseCoverage;
    if(coverage){
      const opacity=Number.isFinite(settings.opacity)?Math.max(0,Math.min(100,settings.opacity))/100:1;
      const transparent=coverage.transparent||opacity<1,alphaTest=coverage.alphaTest*opacity;
      if(material.transparent!==transparent||(material.alphaTest>0)!==(alphaTest>0))material.needsUpdate=true;
      material.opacity=opacity;material.transparent=transparent;
      material.depthWrite=opacity===1&&coverage.depthWrite;
      material.alphaTest=alphaTest;
    }
  }

  // Native lights are isolated to one material pass. Artist range is retained
  // as a smooth cutoff; gain is not a calibrated candela value.
  // Match the renderer's actual light budget: selecting a source outside this
  // window would enable a shadow pass without a corresponding native light.
  const nativeLightLimit = 16;
  function rankedShadows(rows) {
    const candidates = [];
    for (const row of rows.slice(0,nativeLightLimit)) {
      const shadow = row.shadow;
      if (!shadow || shadow.id == null || !["point","spot","directional"].includes(shadow.type)) continue;
      if (shadow.type !== "directional" && row.range != null && !(row.range > 0)) continue;
      // Model rows carry receiver-local gain; plane rows carry source gain.
      const gain = row.gain ?? row.sourceGain;
      const score = gain * shadow.strength;
      if (Number.isFinite(score) && score > 0) candidates.push({shadow,score});
    }
    return candidates.sort((a,b)=>b.score-a.score).map(entry=>entry.shadow);
  }
  function strongestShadow(rows) {return rankedShadows(rows)[0]??null;}
  // Three r170 uses a shared castShadow flag for each mesh during a pass.
  // Combine only lights with identical caster sets; never leak shadows across scopes.
  // A cube map costs six faces, so cap the pass at eight faces and three lights.
  function selectShadows(rows, casters = []) {
    const selected = [], seen = new Set();
    let faces = 0;
    for (const spec of rankedShadows(rows)) {
      if (seen.has(spec.id)) continue;
      if (selected.length >= 3) break;
      const cost = spec.type === "point" ? 6 : 1;
      if (faces + cost > 8) continue;
      if (selected.length && !casters.every(row => row.shadowCaster === false || row.emitter ||
        !!row.shadowScope?.includes(spec.id) === !!row.shadowScope?.includes(selected[0].id))) continue;
      selected.push(spec);seen.add(spec.id);faces += cost;
    }
    return selected;
  }
  function selectedShadowFor(selected, id) {
    if (id == null) return null;
    return Array.isArray(selected) ? selected.find(spec=>spec.id===id)??null : selected?.id===id?selected:null;
  }
  // Adapt the map budget to project dimensions, not transient frame timings.
  // Point lights use a 4x2 cube atlas, so their per-face size stays smaller.
  // Scale the PCF radius with resolution to preserve normalized blur width.
  function shadowMapSettings(point, extent, softness) {
    const reference = point ? 512 : 1024;
    const span = Number.isFinite(extent) && extent > 0 ? extent : 1920;
    const size = reference * (span <= 720 ? .5 : span > 2160 ? 2 : 1);
    const soft = Number.isFinite(softness) ? Math.max(0,Math.min(100,softness)) : 0;
    return {size,radius:(1+soft/20)*size/reference};
  }
  // Negative radius opts Tokie planar lights into contact-hardening PCF.
  // Keep the existing Three r170 uniform layout and point-shadow shader.
  function installContactShadows(THREE) {
    const chunks=THREE.ShaderChunk, original=chunks?.shadowmap_pars_fragment;
    if(typeof original!=="string")return false;
    if(original.includes("TOKIE_CONTACT_SHADOW_V1"))return true;
    const start=original.indexOf("float getShadow("),end=original.indexOf("vec2 cubeToUV(",start);
    if(start<0||end<0)return false;
    let section=original.slice(start,end);
    const anchor="float dx0 = - texelSize.x * shadowRadius;";
    if(section.split(anchor).length!==2)return false;
    const helper=`
      // TOKIE_CONTACT_SHADOW_V1
      // Nine deterministic blocker taps followed by the existing 17-tap PCF.
      float tokieContactRadius(sampler2D depths, vec2 uv, vec2 texel, float receiver, float projectionW, float maximum) {
        float blockerSum=0.0;
        float blockerCount=0.0;
        for(int y=-1;y<=1;y++){
          for(int x=-1;x<=1;x++){
            vec2 sampleUV=uv+vec2(float(x),float(y))*texel*maximum;
            if(all(greaterThanEqual(sampleUV,vec2(0.0)))&&all(lessThanEqual(sampleUV,vec2(1.0)))){
              float depth=unpackRGBAToDepth(texture2D(depths,sampleUV));
              if(depth<receiver-0.000001){blockerSum+=depth;blockerCount+=1.0;}
            }
          }
        }
        float minimum=min(maximum,0.75);
        if(blockerCount<0.5)return minimum;
        float separation=max(0.0,receiver-blockerSum/blockerCount);
        // Linear orthographic depth; approximate relative separation for perspective.
        float factor=abs(projectionW-1.0)<0.00001
          ? separation*16.0
          : separation/max(0.00001,1.0-receiver)*2.0;
        return mix(minimum,maximum,clamp(factor,0.0,1.0));
      }
    `;
    section=section.replace(anchor,`
      float tokieFilterRadius=abs(shadowRadius);
      if(shadowRadius<0.0)tokieFilterRadius=tokieContactRadius(shadowMap,shadowCoord.xy,texelSize,shadowCoord.z,shadowCoord.w,tokieFilterRadius);
      float dx0 = - texelSize.x * shadowRadius;`);
    for(const axis of ["x","y"]){
      const from="texelSize."+axis+" * shadowRadius;";
      if(section.split(from).length!==3)return false;
      section=section.split(from).join("texelSize."+axis+" * tokieFilterRadius;");
    }
    chunks.shadowmap_pars_fragment=original.slice(0,start)+helper+section+original.slice(end);
    return true;
  }
  function configureShadow(light, spec, extent) {
    if (!spec || !light.shadow) return;
    light.castShadow = true;
    const {size,radius} = shadowMapSettings(!!light.isPointLight,extent,spec.softness);
    light.shadow.mapSize.set(size,size);
    light.shadow.intensity = spec.strength;
    // Legacy symmetric PCF still works with a negative radius if the patch is unavailable.
    light.shadow.radius = !light.isPointLight && spec.softness>0 ? -radius : radius;
    light.shadow.bias = -0.0001;
    light.shadow.normalBias = 0.15;
    const camera = light.shadow.camera;
    camera.near = 0.5;
    camera.far = spec.range > 0 ? Math.max(1,spec.range) : Math.max(3000,extent*3);
    if (light.isDirectionalLight) {
      const radius = Math.max(256,extent);
      Object.assign(camera,{left:-radius,right:radius,top:radius,bottom:-radius});
    }
    camera.updateProjectionMatrix();
  }
  // First-stage colored shadows: uniform, untextured transmissive surfaces.
  // Color values from Three materials are already in linear RGB.
  function transmissionTint(m) {
    if(!m || m.visible===false || !m.color || m.map || m.alphaMap || m.alphaTest>0 ||
      !Number.isFinite(m.transmission) || m.transmission<=0) return null;
    const clamp=v=>Math.max(0,Math.min(1,v));
    const opacity=clamp(m.opacity??1), t=clamp(m.transmission)*(1-clamp(m.metalness??0));
    const rgb=[m.color.r,m.color.g,m.color.b];
    if(!rgb.every(Number.isFinite))return null;
    return rgb.map(c=>1-opacity+opacity*t*clamp(c));
  }
  const transmissionBindings=new WeakMap();
  function transmissionShader(fragment, chunk) {
    const pars="#include <shadowmap_pars_fragment>", begin="#include <lights_fragment_begin>";
    if(!fragment.includes(pars)||!fragment.includes(begin)||typeof chunk!=="string")return null;
    let next=chunk;
    for(const [kind,coord,type] of [["spot","vSpotLightCoord",1],["directional","vDirectionalShadowCoord",2]]){
      const lines=next.split("\n"), index=lines.findIndex(line=>line.includes("getShadow( "+kind+"ShadowMap[ i ]"));
      if(index<0)return null;
      lines.splice(index+1,0,"#if UNROLLED_LOOP_INDEX == 0",
        "if (tokieTransmissionType == "+type+" && directLight.visible && receiveShadow) directLight.color *= tokieTransmissionAt("+coord+"[ i ]);",
        "#endif");
      next=lines.join("\n");
    }
    const code=`
      uniform int tokieTransmissionType;
      uniform sampler2D tokieTransmissionColor;
      uniform sampler2D tokieTransmissionDepth;
      uniform float tokieTransmissionStrength;
      vec3 tokieTransmissionAt(vec4 coord){
        if(coord.w<=0.0)return vec3(1.0);
        vec3 p=coord.xyz/coord.w;
        if(any(lessThan(p,vec3(0.0)))||any(greaterThan(p,vec3(1.0))))return vec3(1.0);
        float d=texture2D(tokieTransmissionDepth,p.xy).r;
        if(d+0.00002>=p.z)return vec3(1.0);
        return mix(vec3(1.0),texture2D(tokieTransmissionColor,p.xy).rgb,tokieTransmissionStrength);
      }
    `;
    return fragment.replace(pars,pars+"\n"+code).replace(begin,()=>next);
  }
  function transmissionReceiver(material) {
    return !!(material?.isMeshStandardMaterial||material?.isMeshPhongMaterial||material?.isMeshLambertMaterial);
  }
  function transmissionAvailable(THREE, materials) {
    // Do not disable ordinary casting if a lit receiver cannot use the tint.
    const list=[...materials].filter(m=>m?.visible!==false);
    return list.some(transmissionReceiver)&&list.every(m=>transmissionReceiver(m)||m?.isMeshBasicMaterial)&&
      !!transmissionShader("#include <shadowmap_pars_fragment>\n#include <lights_fragment_begin>",THREE.ShaderChunk?.lights_fragment_begin);
  }
  function setTransmission(THREE, material, data) {
    if(!material)return;
    let binding=transmissionBindings.get(material);
    if(!binding && data && transmissionReceiver(material)){
      const uniforms={
        tokieTransmissionType:{value:0},tokieTransmissionColor:{value:null},
        tokieTransmissionDepth:{value:null},tokieTransmissionStrength:{value:1}
      };
      const prior=material.onBeforeCompile, priorKey=material.customProgramCacheKey;
      material.onBeforeCompile=function(shader,renderer){
        prior?.call(this,shader,renderer);
        const fragment=transmissionShader(shader.fragmentShader,THREE.ShaderChunk.lights_fragment_begin);
        if(fragment){shader.fragmentShader=fragment;Object.assign(shader.uniforms,uniforms);}
      };
      material.customProgramCacheKey=function(){return (priorKey?.call(this)??"")+"|"+String(prior)+"|tokie-transmission-v1";};
      binding=uniforms;transmissionBindings.set(material,binding);material.needsUpdate=true;
    }
    if(binding){
      binding.tokieTransmissionType.value=data?.type??0;
      binding.tokieTransmissionColor.value=data?.color??null;
      binding.tokieTransmissionDepth.value=data?.depth??null;
      binding.tokieTransmissionStrength.value=data?.strength??1;
    }
  }
  function clearLights(group) {
    for (const node of group.children) if (node.isLight) node.shadow?.dispose();
    group.clear();
  }
  function addPlanePBRLights(THREE, group, rows, selectedShadow = null, extent = 1920, caption3D = false) {
    for (const row of rows.slice(0, nativeLightLimit)) {
      const {x,y,z,range,color,gain,direction,shape} = row;
      if (gain <= 0) continue;
      const positional=shape[0]===1||(shape[0]===0&&range>0);
      // Caption geometry uses project-pixel world units. Normalize positional
      // intensity at a bounded reference distance and honor editor decay.
      const decay=caption3D&&positional?Math.max(0,Math.min(8,Number.isFinite(row.falloff)?row.falloff:2)):0;
      const intensity=caption3D&&positional?4*gain*Math.pow(Math.max(1,Math.min(range||512,512)),decay):2.5*gain;
      let light;
      if (shape[0] === 1) {
        light = new THREE.SpotLight(color, intensity, range,
          Math.min(Math.PI / 2, shape[1]), shape[2], decay);
        light.position.set(x,y,z);
        light.target.position.set(x+direction[0],y+direction[1],z+direction[2]);
        group.add(light.target);
      } else if (shape[0] === 2) {
        light = new THREE.DirectionalLight(color,intensity);
        light.position.set(-direction[0]*1000,-direction[1]*1000,-direction[2]*1000);
        group.add(light.target);
      } else if (range > 0 && shape[0] === 0) {
        light = new THREE.PointLight(color,intensity,range,decay);
        light.position.set(x,y,z);
      } else if (shape[0] === 0) {
        light = new THREE.AmbientLight(color,gain);
      }
      if (light) { const spec=selectedShadowFor(selectedShadow,row.shadow?.id);if(spec)configureShadow(light,spec,extent);group.add(light); }
    }
  }

  root.TokieRendererLighting = {bindCloudShadow,createVolumeNoiseTile,volumeNoisePhase,emitter, attachPlaneExposure, planePBR, updatePlanePBR, addPlanePBRLights, strongestShadow, selectShadows, selectedShadowFor, shadowMapSettings, installContactShadows, configureShadow, transmissionTint, transmissionShader, transmissionAvailable, setTransmission, clearLights};
})(globalThis);
