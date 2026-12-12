# 3D mesh shatter (phase 1)

- Effect capability: `2d`, `both`, `3d`. Existing 2D shatter remains unchanged; the shared shatter3d catalog entry dispatches native GLB and 3D text to meshShatter. No new 3D-only catalog entry yet.
- Native mesh: triangle-centroid grid, preserved source UV/normals/material groups, deterministic local XYZ travel/spin, gravity, hold and fade. Seekable from clip time. Source restored when removed or rewound. No destructive mesh editing.
- Settings in inspector; project JSON/undo uses existing effects storage. 3D caption engine itself is untouched.
- Limits: surface fragments only, no cut-face caps or volumetric Boolean fracture; grid count is approximate (2–5 cells per axis). Static meshes only; skinned/instanced/morph meshes and overly complex models fall back intact with a preview warning. Limits: 250k triangles, 512 material batches. No fragment effect chaining yet. If 3D text is disabled, the saved native effect is dormant and can still be removed. Existing 2D-only caption effects can still force the legacy flat fallback; avoid stacking them with 3D shatter in this phase.
- Test targets: effect library dispatch, deterministic pose, original geometry preservation. Browser/Windows visual and export validation still required; Linux builds not requested.
