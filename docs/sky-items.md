# Sky item foundation (v0.58.0 development)

Sky is a separate editor category for Sun, Moon, Stars and global Fog. The underlying persisted representation intentionally remains a light clip, with existing directionalMode, ambientMode or fog settings. This retains .tkie files, legacy addLights and /light commands, keyframes, copy/paste, rendering and exports. The original local particle/effect fog remains available as a distinct effect.

Add Sky on the desktop timeline or mobile Add menu; the initial item is Sun. The inspector changes between Sun/Moon, Stars and Fog. Normal lights no longer expose sky visual groups unless a legacy mode track exists. Existing light clips using the sky modes automatically display as Sky without rewriting the file.

JSON example:

```json
[{"addSkies":[{"name":"太陽","start":0,"length":5,"layer":1,"sky":{"skyType":"sun","props":{"rotationX":90}}},{"name":"星空","start":0,"length":5,"layer":2,"sky":{"skyType":"stars","props":{"starDensity":180}}}]}]
```

Use `skyType` = `sun`, `moon`, `stars`, `fog`. Optional `props` and `keys` follow the underlying light schema; legacy mode keys still work. No new rendering algorithms or executable release in this phase.
