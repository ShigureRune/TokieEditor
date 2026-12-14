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

    function dispose() {
      if (disposed) return;
      disposed = true;
      canvas.removeEventListener("webglcontextlost", handleLoss);
      canvas.removeEventListener("webglcontextrestored", handleRestore);
      renderer.dispose();
      renderer.forceContextLoss();
      canvas.remove();
    }

    return {canvas, available, render, dispose};
  }

  root.TokieRendererCore = {create};
})(globalThis);
