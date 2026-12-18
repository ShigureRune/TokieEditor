# Next action

Resume on local `codex/integration-main-migration` at `3a13ec1cf07747f24ca598f4183b1d2b8392eedb`, based on verified main `acf80fd18460bc8464be710cbcb4bf62694f4c61`.

1. Review #266 render-order changes at function level, then port against the current W1-W4 + screen + V5.1/V6 rendering pipeline. The scratch unit test passed, but the merge was aborted after 5-file/19-block conflicts. Do not retry whole-file resolution.
2. Port #190 chroma and #191 image extrusion selectively. Their isolated tests pass on the historical base, but the current-branch merge conflicts in 7 files; preserve the current filter chain and #272 screen renderer. #192/#193 fog is already replaced by current effect/volume fog.
3. Decide whether to integrate #189 textured solid media, #181 item playback speed, #91 camera lenses, #103 preview proxy, and #107/#114 Minecraft entity/ZIP host features. Their current code paths are absent or incomplete and require feature-specific compatibility tests.
4. Keep #149 blocked pending a complete redistribution license/notice review; FFmpeg is marked GPL in its PR and other dependency versions/notices are incomplete.
5. #102 browser seek regression and all existing Chromium-only screen/timeline/GLB tests remain unverified due the known sandbox launch failure. Do not retry Chromium here.
6. Before final integration report, rerun the full Node/Python suites once after any further code changes, then record outcomes. Keep V5.1/V6 and the current Phase 7 successor.
7. Never push, modify main, or write to GitHub.
