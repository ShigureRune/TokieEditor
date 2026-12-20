# Next action

Resume on local `codex/integration-main-migration` at `26a02f726d44ab3704170c51dd725067dddcec1d`, based on verified main `acf80fd18460bc8464be710cbcb4bf62694f4c61`.

1. #266 function-level review is complete and deferred. Its `layerPriority` path bypasses current shared depth/alpha planning; safe integration requires a policy across W1-W4, screens, DOM/WebGL, save/undo, preview and fixed export. Do not apply the aggregate patch.
2. #189 remains deferred. Reevaluate only after a compatible #266/shared-depth design exists.
3. #190/#191 are deferred pending coordinated CSS/Pillow/WebGL chroma and textured-GLB integration plus current browser/render tests. #192/#193 fog is already replaced by current fog systems.
4. #181 item playback rate is deferred until a shared item-local clock spans screen/world/subtitle, camera/light, audio/video and all export paths.
5. #91 camera lenses are deferred until the separate optical timeline is wired through project state, UI, workflow and browser export.
6. #103 preview proxies are optional and deferred; preserve #102 seek retention, source URLs, cancellation and export behavior. Chromium recording/seek tests are unverified.
7. #107/#114 review found a stacked dependency: entity importer first, then the SHA-256-pinned ZIP host. Both remain deferred pending current entity/GLB tests and exact archive/code/license/runtime-boundary review; the ZIP host executes package code and explicitly is not a sandbox. #149 remains blocked pending dependency redistribution license/notice review. No other unique candidate is safe for a narrow port without its required render/browser/export checks.
8. Preserve the saved 62-PR classifications and prior test results. After any code integration, run related tests, commit that work unit, update all progress files, then run full Node/Python suites at the end. Do not retry Chromium here.
9. Never push, modify main, or write to GitHub. Preserve V5.1/V6 and independent Phase 7.
