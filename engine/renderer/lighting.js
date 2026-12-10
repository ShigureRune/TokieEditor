/* Depth-tested, camera-facing emissive geometry for positional light sources. */
(function (root) {
  "use strict";

  function emitterTexture(THREE, core) {
    const size = 64;
    const data = new Uint8Array(size * size * 4);
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const radius = 2 * Math.hypot(x + 0.5 - size / 2, y + 0.5 - size / 2) / size;
        const i = (y * size + x) * 4;
        data.fill(255, i, i + 3);
        const alpha = core
          ? Math.exp(-radius * radius * 110)
          : 0.42 * Math.exp(-radius * radius * 5.5);
        data[i + 3] = Math.round(255 * alpha);
      }
    }
    const texture = new THREE.DataTexture(data, size, size);
    texture.magFilter = texture.minFilter = THREE.LinearFilter;
    texture.needsUpdate = true;
    return texture;
  }

  function streakTexture(THREE) {
    const width = 256, height = 64, data = new Uint8Array(width * height * 4);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const nx = 2 * (x + 0.5) / width - 1, ny = 2 * (y + 0.5) / height - 1;
        const along = Math.max(0, 1 - Math.abs(nx));
        const horizontal = Math.exp(-ny * ny * 150) * Math.pow(along, 0.7);
        const core = 0.7 * Math.exp(-ny * ny * 900 - nx * nx * 24);
        const vertical = 0.34 * Math.exp(-nx * nx * 900) * Math.pow(Math.max(0, 1 - Math.abs(ny)), 0.8);
        const diagonal = 0.1 * Math.exp(-Math.pow(ny - nx * 0.72, 2) * 240 - Math.abs(nx) * 5)
          + 0.1 * Math.exp(-Math.pow(ny + nx * 0.72, 2) * 240 - Math.abs(nx) * 5);
        const i = (y * width + x) * 4;
        data[i] = data[i + 1] = data[i + 2] = 255;
        data[i + 3] = Math.round(255 * Math.min(1, horizontal * 0.58 + core + vertical + diagonal));
      }
    }
    const texture = new THREE.DataTexture(data, width, height);
    texture.magFilter = texture.minFilter = THREE.LinearFilter;
    texture.needsUpdate = true;
    return texture;
  }
  function spotBeam(THREE) {
    const segments = 40, rings = 18, positions = [], colors = [], indices = [];
    for (let ring = 0; ring <= rings; ring++) {
      const t = 0.025 + 0.975 * ring / rings, alpha = 0.55 * Math.pow(1 - t, 1.35);
      for (let segment = 0; segment <= segments; segment++) {
        const a = segment / segments * Math.PI * 2;
        positions.push(Math.cos(a) * t, -t, Math.sin(a) * t);
        colors.push(1, 1, 1, alpha);
      }
    }
    for (let ring = 0; ring < rings; ring++) for (let segment = 0; segment < segments; segment++) {
      const a = ring * (segments + 1) + segment, b = a + segments + 1;
      indices.push(a, b, a + 1, a + 1, b, b + 1);
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute("color", new THREE.Float32BufferAttribute(colors, 4));
    geometry.setIndex(indices);
    const material = new THREE.MeshBasicMaterial({
      color: 0xffffff, vertexColors: true, transparent: true, opacity: 0.9,
      depthTest: true, depthWrite: false, side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending, toneMapped: false
    });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.frustumCulled = false;
    return {mesh, update(range, angle, color, strength) {
      const radius = range * Math.tan(THREE.MathUtils.degToRad(angle / 2));
      mesh.scale.set(radius, range, radius);
      mesh.visible = range > 0 && strength > 0;
      material.color.set(color);
      material.opacity = Math.min(1, strength * 1.25);
    }, dispose() {geometry.dispose(); material.dispose();}};
  }

  function emitter(THREE) {
    const haloTexture = emitterTexture(THREE, false), coreTexture = emitterTexture(THREE, true);
    const flareMap = streakTexture(THREE);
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
    const beam = spotBeam(THREE);
    model.add(beam.mesh, flare, halo, core);
    return {T: THREE, model, halo, core, flare, beam, emitter: true, dispose() {
      haloMaterial.dispose(); coreMaterial.dispose(); flareMaterial.dispose();
      haloTexture.dispose(); coreTexture.dispose(); flareMap.dispose(); beam.dispose();
    }};
  }

  // Neutral base plus colored exposure in linear RGB. A light never adds white
  // to the source and cannot alter its alpha or light a pure black channel.
  function attachPlaneExposure(THREE, material) {
    const capacity = 16;
    const count = {value: 0};
    const sources = Array.from({length: capacity}, () => new THREE.Vector4());
    const colors = Array.from({length: capacity}, () => new THREE.Color());
    const directions = Array.from({length: capacity}, () => new THREE.Vector4());
    const shapes = Array.from({length: capacity}, () => new THREE.Vector4());
    material.customProgramCacheKey = () => "tokie-plane-exposure-r170";
    material.onBeforeCompile = shader => {
      shader.uniforms.tokieLightCount = count;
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
        uniform vec4 tokieLightSources[${capacity}];
        uniform vec3 tokieLightColors[${capacity}];
        uniform vec4 tokieLightDirections[${capacity}];
        uniform vec4 tokieLightShapes[${capacity}];
      ` + shader.fragmentShader.replace("#include <color_fragment>", `
        #include <color_fragment>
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
            float planeRadius = sqrt(max(0.0, source.w * source.w - delta.z * delta.z));
            float rotation = atan(direction.y, direction.x);
            vec3 coverage = vec3(0.0);
            int totalDots = max(1, int(shape.z));
            int dots = min(totalDots, 128);
            for (int dotIndex = 0; dotIndex < 128; ++dotIndex) {
              if (dotIndex >= dots) break;
              int dotNumber = dotIndex * totalDots / dots;
              float q = (float(dotNumber) + 0.5) / float(totalDots);
              float angle = float(dotNumber) * 2.39996323 + rotation;
              vec2 center = vec2(cos(angle), sin(angle)) * planeRadius * sqrt(q);
              float hit = max(0.0, 1.0 - length(delta.xy - center) / max(0.001, shape.y));
              float dotGain = gain * hit * pow(1.0 - q, max(0.1, direction.w) * 0.5);
              coverage = 1.0 - (1.0 - coverage) * (1.0 - tokieLightColors[i] * dotGain);
            }
            remaining *= 1.0 - coverage;
            continue;
          }
          remaining *= 1.0 - tokieLightColors[i] * gain;
        }
        diffuseColor.rgb *= 2.0 - remaining;
      `);
    };
    return rows => {
      count.value = Math.min(rows.length, capacity);
      for (let i = 0; i < count.value; i++) {
        const {x, y, z, range, color, gain, falloff, direction, shape} = rows[i];
        sources[i].set(x, y, z, range);
        colors[i].set(color).multiplyScalar(gain);
        directions[i].set(...direction, falloff);
        shapes[i].set(...shape, 0);
      }
    };
  }

  // Physical BRDF with an editor-specific neutral base: the video stays visible
  // without incident lights. Real specular highlights depend on N, L and V.
  function planePBR(THREE, base) {
    const material = new THREE.MeshPhysicalMaterial({
      map: base.map, side: base.side, transparent: base.transparent,
      alphaTest: base.alphaTest, depthWrite: base.depthWrite, toneMapped: false
    });
    material.customProgramCacheKey = () => "tokie-neutral-pbr-r170";
    material.onBeforeCompile = shader => {
      shader.fragmentShader = shader.fragmentShader.replace(
        "#include <emissivemap_fragment>",
        "#include <emissivemap_fragment>\n totalEmissiveRadiance += diffuseColor.rgb;"
      );
    };
    return material;
  }

  function updatePlanePBR(material, settings) {
    material.color.set(settings.color);
    material.roughness = Math.max(0.04, settings.roughness / 100);
    material.metalness = settings.metallic / 100;
    material.specularIntensity = settings.reflectivity / 100;
    material.emissive.set(settings.emissionColor);
    material.emissiveIntensity = settings.emission / 100;
  }

  // Native lights are isolated to one material pass. Artist range is retained
  // as a smooth cutoff; gain is not a calibrated candela value.
  function addPlanePBRLights(THREE, group, rows) {
    for (const row of rows.slice(0, 16)) {
      const {x,y,z,range,color,gain,direction,shape} = row;
      if (gain <= 0) continue;
      const intensity = 2.5 * gain;
      let light;
      if (shape[0] === 1) {
        light = new THREE.SpotLight(color, intensity, range,
          Math.min(Math.PI / 2, shape[1]), shape[2], 0);
        light.position.set(x,y,z);
        light.target.position.set(x+direction[0],y+direction[1],z+direction[2]);
        group.add(light.target);
      } else if (shape[0] === 2) {
        light = new THREE.DirectionalLight(color,intensity);
        light.position.set(-direction[0]*1000,-direction[1]*1000,-direction[2]*1000);
        group.add(light.target);
      } else if (range > 0 && shape[0] === 0) {
        light = new THREE.PointLight(color,intensity,range,0);
        light.position.set(x,y,z);
      } else if (shape[0] === 0) {
        light = new THREE.AmbientLight(color,gain);
      }
      if (light) group.add(light);
    }
  }

  root.TokieRendererLighting = {emitter, attachPlaneExposure, planePBR, updatePlanePBR, addPlanePBRLights};
})(globalThis);
