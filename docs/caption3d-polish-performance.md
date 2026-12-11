# V3 surface polish and preview performance

- Shared-edge flips improve the minimum triangle shape quality without changing the boundary, holes or face count. V3 smooths local radius and Z values, fixes rims and flat caps, and uses shared area-weighted surface normals. Existing V2 fallback and silhouette validation remain.
- V3 uses a soft per-caption face budget (16000 target, 512 minimum per region, original faces preserved within existing limits, maximum 4000 per region). This is not a hard total bound when the source is complex.
- Initial V3 mesh generation uses a module Worker where supported; font raster extraction, final projection verification and later geometry edits remain on the main thread. Worker failure or timeout uses the original synchronous path. Compare using ?caption3dworker=0.
- Playback or seek with 3D captions uses a maximum 960px long edge for WebGL and 15fps highlight updates. Paused preview and offline export use original project resolution and 30fps highlights. Geometry, material settings, and camera coordinates stay unchanged. The full-resolution render returns after a short idle period. No GPU shader migration yet.
- Empty timeline gaps no longer clear all caption caches. Recovery candidates are not automatically deleted; a full store avoids repeated project serialization and notifications until a slot is free.
- Device FPS and the exact Safari font appearance still need real-device verification. No project schema or version number changes.
