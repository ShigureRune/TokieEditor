/* Reusable scene and cameras for layers that share a projection and lighting. */
(function (root) {
  "use strict";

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

    function render(surface, pass) {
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
      const hasTimelineLights=pass.some(row=>row.hasTimelineLights);
      fill.visible = key.visible = !first.pbr&&!hasTimelineLights;
      for (const {node} of pass) objects.add(node.extraLights);
      for (const {node} of pass) objects.add(node.pivot);
      try {
        return surface.render(scene, camera, v.width, v.height);
      } finally {
        // Each pass borrows the current objects. Their payloads are owned by the clip.
        objects.clear();
      }
    }

    return {render};
  }

  root.TokieRendererScene = {create};
})(globalThis);
