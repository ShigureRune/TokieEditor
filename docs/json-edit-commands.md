# JSON edit commands — native spatial items

Existing match/set, add, addLines, addSrt and addParticles remain supported. All examples are JSON arrays for the existing command input. /previewjson previews the planned changes; applying uses the existing confirmation, placement, lock and undo/redo path. Times are seconds, layers are zero-based. New additions are moved to an available lower layer if required. Selectors match the original current scene (not additions in the same batch).

## Create spatial items

```json
[
  {"addItems":[
    {"kind":"light","start":0,"length":5,"layer":0,"light":{"lightType":"fog","props":{"intensity":40,"color":"#aab5c5"}}},
    {"kind":"camera","start":0,"length":5,"layer":1,"cameraItem":{"projection":"perspective","fov":55}},
    {"kind":"compression","start":0,"length":5,"layer":2,"compression":{"rate":1000}}
  ]}
]
```

Common fields: kind, start, length, layer (required); name, fadeIn, fadeOut, visible (optional). The nested settings are optional and use native defaults. Light types: point, spot, directional, area, ambient, mirrorBall, fog. Camera creation requires project-level camera effects/view/keys to be inactive. Native .tkie only.

## Change settings / keyframes

```json
[
  {"match":{"kind":"light","ids":[10]},"set":{"light":{"props":{"intensity":75},"keys":[{"time":1,"field":"intensity","value":20,"ease":"linear"}]}}},
  {"match":{"kind":"camera","ids":[11]},"set":{"cameraItem":{"fov":60},"lookAt":{"mode":"point","x":0,"y":0,"z":0}}},
  {"match":{"kind":"compression","ids":[12]},"set":{"compression":{"rate":10000,"keys":[{"time":2,"rate":100000,"ease":"smooth"}]}}}
]
```

Settings are patched, not reset. Supplied keys arrays replace the existing dedicated keyframe array; [] clears it. Light keys use item-local time, field, value, ease (linear/smooth/hold). Camera keys follow engine/tokie-camera.js; compression keys use time/rate/ease (linear/smooth/hold/exponential). Set lookAt to null to clear it; otherwise use mode off/point/item and native fields. Native validation rejects unsupported properties and invalid values.

## New selectors

- ids: array of numeric IDs
- nameEquals / textEquals: exact string
- assetNameIncludes: substring of linked asset name
- endRange: inclusive range of item end times
- overlapRange: half-open interval, selects items with a positive-duration intersection
- kind now also accepts light, camera, compression, model
- All conditions combine with AND; no matches is an error.

Existing limitations: no new media import or deletion, splitting, group/layer editing or project-wide settings via this addition. New items cannot be selected within the same batch. Preview lists planned values, not actual final layer relocation. No schema change to the native project format.
