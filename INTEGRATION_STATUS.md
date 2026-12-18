# Integration status

- Latest verified main: `acf80fd18460bc8464be710cbcb4bf62694f4c61`.
- Reused integration branch: `codex/integration-main-migration`; latest local HEAD `26a02f726d44ab3704170c51dd725067dddcec1d`.
- No push, main write, or GitHub-side write.
- Saved Phase 1/38-PR classification retained. All 62 PRs still have patch-id/ancestry coverage; no duplicate Phase 1 scan was run.

## Progress measures

- Patch-id classification: **62/62 (100%)**.
- Remaining-23 functional dispositions: **23/23 recorded**: 10 present/superseded, 2 integrated locally, 1 implemented with browser validation pending, 10 unique candidates deferred/blocked.
- Fully reflected PR heads: 34 already in main + 7 locally integrated PRs (#264/#268/#269/#270/#272/#99/#182) = **41/62 (66.1%)**. This is PR-level reflection/integration.
- New local feature code from the original 62: **7/62 (11.3%)**; PR #102 is tracked separately as implemented with browser validation pending.
- PRs #158/#159 have partial exact commit overlap, but feature review found their useful behavior present or superseded. They are not counted as full PR merges.

## This continuation

- PR #102 video seek retention: interactive preview keeps its last decoded WebGL texture during seeking; fixed-frame export still rejects stale frames. Local commits `38bc84a` and test-boundary follow-up `3a13ec1`.
- PR #182: AI edit preview JSON preserves material/light/camera/compression/look-at data. Commit `934b576`.
- PR #99: added `/duplicate` and `/delete` TCL commands with group/lock guards, no ripple deletion, confirmation, and ordinary undo/redo. Commit `9186edd`.
- PR #266 render-order policy: isolated unit test passed on latest-main scratch worktree. Integration attempt was aborted after conflicts in 5 files (19 conflict blocks) affecting index/model preview/version files; no #266 code remains in the branch.

## Functional classification of the remaining 23

- Present or replaced by later/current implementation: #158, #159, #245, #193, #192, #185, #138, #127, #125, #123.
- Integrated locally: #99, #182.
- Implemented; browser validation pending: #102.
- Unique/deferred or license hold: #149, #266, #191, #190, #189, #181, #114, #107, #103, #91.
- Dependency chain recorded: #190 → #191 → #192 → #193. The old fog implementation (#192/#193) is replaced by current fog systems; do not reapply it.

- #190/#191 tests pass only in a scratch tree on their historical base; their integration attempt into this branch conflicted in 7 files and was aborted.

## Tests

- Full Node: **160 passed, 0 failed, 0 skipped** after updating one brittle source-boundary assertion for the new video-presented flag.
- Focused Node: model-preview/frame renderer/V6 postprocessing and TCL/AI-preview tests passed.
- Browser/Chromium suites remain unverified after the known environment launch failure (`setsockopt: Operation not permitted`, Chromium SIGTRAP). No repeated launch attempt.
- Windows offline runtime redistribution remains on hold: PR #149 includes GPL FFmpeg and incomplete dependency/notice audit.

See `PR_INVENTORY.json` for per-PR rationale, `TEST_RESULTS.json` for command results, and `NEXT_ACTION.md` for the precise next steps.

## PR #266 function-level review

- No source changes were made for #266. Existing order calculation and shared render passes were compared with the saved PR diff.
- Current `showFrame` assigns one order map to DOM overlays/screens and GLB/V5.1/V6 WebGL rows; the WebGL renderer also plans shared depth, alpha, PBR and bloom passes.
- #266 adds persisted render-order modes and threads layer priority through preview/export, but its layer path bypasses current shared-depth/alpha planning. Its added unit test only checks sort helpers; it does not cover the requested renderer combinations.
- Safe integration requires a policy threaded through W1-W4 world selection, screens, DOM and WebGL rows, shared pass planning, save/undo and fixed export. Marked as a unique deferred feature; no feature is counted integrated.

## PR #190 and #191 compatibility review

- Reused saved aggregate diffs and historical scratch-test results. No source code or test files were changed.
- #190 introduces two distinct chroma paths (SVG/CSS for interactive preview and Pillow alpha processing for offline raster output), plus effect-target/schema changes. The current filter-chain abstractions can host a chroma stage, but end-to-end behavior across fixed export/mobile/screen paths is not established; browser validation is blocked by the known sandbox restriction.
- #191 depends on #190 and creates textured GLBs from static images. It must be validated against current GLB/PBR/shared-depth loading, alpha modes, media relinking and export/reopen behavior. Historical synthetic geometry tests do not establish this compatibility.
- Both remain unique deferred features; neither is counted integrated. #192/#193 fog remains superseded by the current fog implementation.

## PR #181 playback-rate review

- No item playback-rate property exists in the current runtime/native schema. The saved patch changes source sampling, local animation/compression clocks, fades, portrait timing, interactive/mobile playback, fixed WebCodecs export and FFmpeg guard behavior.
- Current screen-key timing, W1-W4 world moves, V5.1/V6 subtitle clocks, camera/light sampling and fixed-frame paths also need a defined rate scope. The older patch cannot be safely applied as isolated timing substitutions.
- #181 remains a unique deferred feature; no code was integrated. Existing audio/video behavior remains unchanged.

## PR #91 camera-lens review

- #91 adds a separate cameraLenses timeline and global postprocessing (defocus, vignette, exposure, saturation and motion blur) across project serialization, UI, workflow capture, render preflight and browser export.
- Current TokieCamera has frame/view/effects but no matching global optical track. Safe integration needs project-state and export wiring plus preview/browser parity; the saved tests mostly exercise helpers and wiring assertions.
- #91 remains a unique deferred feature; no source change was made.

## PR #103 preview-proxy review

- #103 is an optional interactive-preview performance path. It creates short downscaled proxies while retaining original asset URLs, with cancellation, size caps and blob cleanup.
- Current #102 intentionally preserves the last decoded WebGL texture during interactive seeks and rejects stale frames for fixed export. Proxy substitution must preserve those semantics and leave audio/offline/export sources untouched.
- Existing tests cover manager cancellation and static integration wiring only; actual MediaRecorder and seek behavior remains unverified under the Chromium sandbox restriction. Deferred; no source changes made.

## PR #107 and #114 Minecraft review

- Current local ZIP importer is bounded and already supports GUI/audio/particle/item/block assets. #107 adds Java entity-model, pose and motion extraction plus generated GLB/model-preview paths; it is a broad new importer subsystem and remains deferred.
- Saved #114 patch sequence starts with the #107 entity-importer commit, so dependency order is #107 then #114. #114 adds a host for one SHA-256-pinned ZIP and loads its modules through a Blob script; the host explicitly says it is not a sandbox.
- Before integrating #114, review the exact pinned package and license, bounded archive parsing, runtime replacement/rollback and plugin lifecycle. Neither PR changed source code.
