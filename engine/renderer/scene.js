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

    function render(surface, pass, casters = [], renderScale = 1) {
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
      const borrowed = [], temporary = [], hiddenNodes = [];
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
        for (const row of pass) {objects.add(row.node.extraLights);objects.add(row.node.pivot);if(hasShadows)mark(row,false);}
        if (hasShadows) for (const row of casters) {
          if (pass.includes(row) || !eligibleCaster(row)) continue;
          objects.add(row.node.pivot);mark(row,true);
        }
        return surface.render(scene, camera, Math.max(1,Math.round(v.width*renderScale)), Math.max(1,Math.round(v.height*renderScale)));
      } finally {
        for (const {mesh,material,cast,receive} of borrowed) {mesh.material=material;mesh.castShadow=cast;mesh.receiveShadow=receive;}
        for (const [node,visible] of hiddenNodes) node.visible=visible;
        for (const material of temporary) material.dispose();
        objects.clear();
      }
    }

    return {render};
  }

  root.TokieRendererScene = {create};
})(globalThis);
