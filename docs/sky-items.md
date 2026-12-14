# Sky item foundation (v0.58.0 development)

Sky is a separate editor category for Sun, Moon, Stars and global Fog. The underlying persisted representation intentionally remains a light clip, with existing directionalMode, ambientMode or fog settings. This retains .tkie files, legacy addLights and /light commands, keyframes, copy/paste, rendering and exports. Local 3D fog and particle mist are now classified as Sky as well; their stored particle payloads remain unchanged.

Add Sky on the desktop timeline or mobile Add menu; the picker lists celestial, weather, nature and cosmic items. The inspector changes between Sun/Moon, Stars and Fog. Normal lights no longer expose sky visual groups unless a legacy mode track exists. Existing light clips using the sky modes automatically display as Sky without rewriting the file.

JSON example:

```json
[{"addSkies":[{"name":"太陽","start":0,"length":5,"layer":1,"sky":{"skyType":"sun","props":{"rotationX":90}}},{"name":"星空","start":0,"length":5,"layer":2,"sky":{"skyType":"stars","props":{"starDensity":180}}}]}]
```

Use `skyType` = `sun`, `moon`, `stars`, `fog`. Optional `props` and `keys` follow the underlying light schema; legacy mode keys still work. No new rendering algorithms or executable release in this phase.

## Environmental migration

`addSkies` also accepts `localFog` (existing particle fog), `mist`, `rain`, `snow`, `lightning`, `leaves`, `petals`, `fireflies`, `dust`, and `blackHole`. These remain particle clips under the hood. The regular effect picker hides moved types, except lightning which is shared. Existing lightning clips display as Sky; the original lightning effect is unchanged, not a new physical weather simulation. Smoke, flame, decorative stars, sparkle, light pillars and other effects remain in Effects. Existing attached effects and legacy addParticles JSON remain compatible. Particle properties are passed as sky.props; use the existing particle animation workflow rather than sky.keys.
