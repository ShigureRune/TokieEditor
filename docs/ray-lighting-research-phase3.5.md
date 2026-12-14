# Phase 3.5 — colored volumetric scattering research
Reference: Ray 0.1.0a0-32fd0a4 nightly, user-supplied archive. Algorithm research only; no shader source copied.
- shaders/lib/common/shadow_volume.glsl lines 83–112: opaque visibility and translucent visibility evaluated separately; RGB transmission applies only to the translucent contribution.
- shaders/lib/sky/volumetrics.glsl lines 72–80, 251–284: light-space RGB visibility at each march sample, accumulated with extinction and remaining transmittance.
- shaders/lib/surface/sun_shadow.glsl lines 13–14, 148–155, 242–259: distinct depth maps for opaque and translucent shadows; color lookup.
Tokie reuses its own Phase 2.4 transmission render pass and Phase 3.3/3.4 depth maps. At each four-tap shadow sample, opaque blockers take priority; the nearest eligible glass filters visible light only behind its depth. RGB scattering is accumulated and peak-normalized for the existing additive material. At most two 512px glass maps, allocated only for eligible glass. No new project properties.
Limitations: no stacked glass absorption, texture-based glass, water caustics, temporal filtering, or physically exact multiple scattering. GPU/browser validation required. Phase 3.4 bounded proxy limitations remain. Separate fog effect PR #193 is not duplicated.
