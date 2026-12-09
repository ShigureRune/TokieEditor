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

  root.TokieRendererLighting = {emitterTexture, emitter};
})(globalThis);
