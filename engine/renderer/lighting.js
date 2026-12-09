/* Depth-tested, camera-facing emissive geometry for positional light sources. */
(function (root) {
  "use strict";

  function emitterTexture(THREE) {
    const size = 64;
    const data = new Uint8Array(size * size * 4);
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const radius = 2 * Math.hypot(x + 0.5 - size / 2, y + 0.5 - size / 2) / size;
        const i = (y * size + x) * 4;
        data.fill(255, i, i + 3);
        data[i + 3] = Math.round(255 * Math.max(0, 1 - radius) ** 2);
      }
    }
    const texture = new THREE.DataTexture(data, size, size);
    texture.magFilter = texture.minFilter = THREE.LinearFilter;
    texture.needsUpdate = true;
    return texture;
  }

  function emitter(THREE, texture) {
    const material = new THREE.SpriteMaterial({
      map: texture, transparent: true, depthWrite: false, toneMapped: false
    });
    return {T: THREE, model: new THREE.Sprite(material), emitter: true, dispose: () => material.dispose()};
  }

  // Neutral base plus colored exposure in linear RGB. A light never adds white
  // to the source and cannot alter its alpha or light a pure black channel.
  function attachPlaneExposure(THREE, material) {
    const capacity = 16;
    const count = {value: 0};
    const sources = Array.from({length: capacity}, () => new THREE.Vector4());
    const colors = Array.from({length: capacity}, () => new THREE.Color());
    const falloffs = new Float32Array(capacity);
    material.customProgramCacheKey = () => "tokie-plane-exposure-r170";
    material.onBeforeCompile = shader => {
      shader.uniforms.tokieLightCount = count;
      shader.uniforms.tokieLightSources = {value: sources};
      shader.uniforms.tokieLightColors = {value: colors};
      shader.uniforms.tokieLightFalloffs = {value: falloffs};
      shader.vertexShader = "varying vec3 tokieWorldPosition;\n" + shader.vertexShader.replace(
        "#include <project_vertex>",
        "tokieWorldPosition = (modelMatrix * vec4(transformed, 1.0)).xyz;\n#include <project_vertex>"
      );
      shader.fragmentShader = `
        varying vec3 tokieWorldPosition;
        uniform int tokieLightCount;
        uniform vec4 tokieLightSources[${capacity}];
        uniform vec3 tokieLightColors[${capacity}];
        uniform float tokieLightFalloffs[${capacity}];
      ` + shader.fragmentShader.replace("#include <color_fragment>", `
        #include <color_fragment>
        vec3 remaining = vec3(1.0);
        for (int i = 0; i < ${capacity}; ++i) {
          if (i >= tokieLightCount) break;
          vec4 source = tokieLightSources[i];
          float gain = source.w > 0.0
            ? pow(max(0.0, 1.0 - distance(source.xyz, tokieWorldPosition) / source.w), tokieLightFalloffs[i])
            : 1.0;
          remaining *= 1.0 - tokieLightColors[i] * gain;
        }
        diffuseColor.rgb *= 2.0 - remaining;
      `);
    };
    return rows => {
      count.value = Math.min(rows.length, capacity);
      for (let i = 0; i < count.value; i++) {
        const {x, y, z, range, color, gain, falloff} = rows[i];
        sources[i].set(x, y, z, range);
        colors[i].set(color).multiplyScalar(gain);
        falloffs[i] = falloff;
      }
    };
  }

  root.TokieRendererLighting = {emitterTexture, emitter, attachPlaneExposure};
})(globalThis);
