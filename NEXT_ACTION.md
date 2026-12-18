# Next action

Resume on local `codex/integration-main-migration` at `aa9b0c81d5e335be85897f673e200b108837824d`, based on verified main `acf80fd18460bc8464be710cbcb4bf62694f4c61`.

1. #266 function-level compatibility review is complete. It remains deferred: the saved layer-priority path bypasses shared depth/alpha planning, and safe integration needs a new policy threaded through W1-W4, screen, DOM/WebGL, save/undo, and fixed export. Do not apply the whole patch.
   - #189 remains deferred as recorded: the saved patch does not apply to current preview/index contexts and requires shared-depth design.
2. #190 and dependent #191 remain deferred after compatibility review; #192/#193 fog is replaced by current fog systems. #181 has now been reviewed and remains deferred pending a shared item-local clock design spanning screen/world/subtitle, audio/video and export paths.  #91 camera-lens changes have now been reviewed and remain deferred pending full project/UI/export wiring and browser parity. Next assess optional #103 preview proxies; retain source URL/cancellation/cache guarantees. Then revisit #149 license hold and the Minecraft/plugin candidates only where current code and tests support a narrow safe port.
3. Decide whether to integrate #189 textured solid media, #181 item playback speed, #91 camera lenses, #103 preview proxy, and #107/#114 Minecraft entity/ZIP host features. Their current code paths are absent or incomplete and require feature-specific compatibility tests.
4. Keep #149 blocked pending a complete redistribution license/notice review; FFmpeg is marked GPL in its PR and other dependency versions/notices are incomplete.
5. #102 browser seek regression and all existing Chromium-only screen/timeline/GLB tests remain unverified due the known sandbox launch failure. Do not retry Chromium here.
6. Before final integration report, rerun the full Node/Python suites once after any further code changes, then record outcomes. Keep V5.1/V6 and the current Phase 7 successor.
7. Never push, modify main, or write to GitHub.
