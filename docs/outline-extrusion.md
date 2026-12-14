# Outline extrusion Phase 2

Static image asset → RGBA → chroma alpha mask → thresholded grid → indexed front/back caps and boundary walls → self-contained GLB. Front/back share the baked texture, sides use the edge pixel, internal walls are omitted. Cap runs are merged vertically where intervals match; side walls are per edge pixel. A hole remains open. Independent from Minecraft plugins.

Select an image in a new orthographic Tokie project, open the inspector's image outline extrusion panel, choose depth and threshold and create a GLB. The generated asset appears in the media bin; place it on an empty layer. Original source and clip are unchanged. Rebuild manually after changing chroma settings; no live link.

Limits: max 256px long side (nearest resize), 16MP source, 60k quads, 32MiB GLB, static image only. Only chroma stages are baked, not other filter stages or transforms. Ordinary alpha blend, not glass/refraction; opaque/transparent sorting not exact. No smooth outline, bevel or per-pixel thickness. No new project schema.
