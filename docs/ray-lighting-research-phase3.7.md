# Phase 3.7 — spatial blue-noise jitter
Reference verified in the user-provided Ray-0.1.0a0-32fd0a4-nightly(2).zip:
- shaders/lib/common/noise.glsl lines 51–59: 128x128 tiled blue-noise lookup, R2 frame offset.
- shaders/program/sky/fog_march.csh lines 168, 172, 180, 188: blue-noise channels supply march jitter.
- shaders/lib/sky/volumetrics.glsl lines 224–230: within-interval jitter; interval length unchanged.
- CREDITS.md line 13: Ulichney's void-and-cluster method.
Tokie creates its own deterministic periodic 32x32 threshold tile with Gaussian energy and cluster/void ranking, quantized to 256 levels. One nearest-filtered R8 lookup per ray, fixed in screen space until temporal accumulation exists. Interval length and 24 steps unchanged; legacy fog unchanged. Lazy allocation and disposal, midpoint fallback if setup throws. No Ray asset or GLSL copied. Static screen-space grain and 32px repetition may be visible; no temporal filtering or measured FPS improvement. GPU compile and actual pixel comparison pending.
