# Integration log

## 2026-12-18 — Inventory start

- Confirmed main SHA via GitHub API: `acf80fd18460bc8464be710cbcb4bf62694f4c61`.
- Current PR search found 62 open PRs. Fetched current metadata and changed path lists once; saved in `PR_INVENTORY.json`.
- Known chain #268 → #269 → #270 → #272. #272 head 80e0d0b, CI #924 passed.
- #149 head 7afd2b5, base e2ccedcc, mergeability false; CI #364 success observed earlier; license review outstanding.
- Direct Git HTTPS blocked by environment proxy. No code changes or merges.


## 2026-12-18 — Machine ancestry census

- Compared all 62 open PR heads to main SHA acf80fd and stored compact compare metadata. 34 heads are behind-only (head is already an ancestor of main), 6 are ahead-only, 22 diverge.
- Retrieved all 277 branch names and compared each head to main. 153 behind, 112 diverged, 8 ahead-only, 1 identical, 3 errors.
- Extracted merge-base-to-head changed paths for 90 ahead branches without an open PR; 164 unique file paths, commonly index.html and README.md. Saved in BRANCH_INVENTORY.json.
- Exact patch-id cannot be calculated without Git objects. Environment repository-change request for an additional main checkout did not complete; no config changed.

## 2026-12-18 — Integration branch and offline dependency review

- Created remote `codex/integration-main-migration` from verified main SHA `acf80fd18460bc8464be710cbcb4bf62694f4c61`; branch is empty and is not main.
- Reviewed PR #149 offline runtime preparation/workflow/spec and recorded dependency pins, ranges, FFmpeg GPL-components statement and unresolved notices in `WINDOWS_DEPENDENCY_REVIEW.md`.
- Environment change to add a separate main checkout did not complete; no settings changed. Local integration awaits a main Git object checkout.

## 2026-12-18 — Patch-id Windows handoff

- Retried direct Git remote access for current `main` and existing `codex/integration-main-migration`; proxy connection failed again. No local refs or branches were changed.
- Reused the persisted PR/branch inventories without repeating Phase 1.
- Built `TokieEditor-patch-id-kit.zip` containing `Measure-PRPatchIds.ps1`, the saved 62-PR and 277-branch inventory JSON, and run instructions. The script fetches remote-tracking refs only and writes `PATCH_ID_RESULTS.json` with patch IDs, PR head drift, aggregate patch matches, and read-only merge-tree data.
- PowerShell is unavailable in this Linux environment, so execution remains pending on Windows. Existing integration branch remains the target; `main` is unchanged.


## 2026-12-18 — Local patch-id resume

- Environment is running. Reused `PR_INVENTORY.json` and `BRANCH_INVENTORY.json`; did not query GitHub or retry the previously denied remote.
- Verified saved main commit object exists locally, but did not treat it as latest main. Computed stable patch IDs for the 776 non-merge commits in that saved main snapshot.
- Analyzed available PR head/base objects: 34 already-in-saved-main by ancestry; four #268/#269/#270/#272 heads are not exact patch matches to saved main; 24 PRs cannot be patch-id checked due missing local objects. Exact patch reuse across #268/#269/#270 matches the known stacked chain. Results saved in `PATCH_ID_RESULTS.json`.
- Saved branch inventory gives `feat/v6-independent-regions` as 3 ahead / 419 behind the historical main, but no tip SHA or object, so Phase 7 diff cannot be reviewed.
- Ran existing `tests/tokie-caption3d-v2.test.cjs` as a baseline: pass, 0 failures. No code changes or integration commits made.
- Next input required: current-main patch-id JSON from the Windows kit and a Git bundle containing current main, the existing integration branch, `feat/v6-independent-regions`, and relevant unresolved PR head refs.


## 2026-12-18 — GitHub ref recovery and safe integration

- Minimal GitHub calls confirmed current main and the existing remote integration branch at `acf80fd18460bc8464be710cbcb4bf62694f4c61`; Phase 7 head `b0279a64ff98e68b485e2739c6c2d6ec2ec465ea`; PR #272 unchanged at `80e0d0b69dd07ed02908c0adbb35ff3d886fc9a2`. No push or main mutation.
- Verified Phase 7 functionality is already in main through #134 (`5a28e90`), followed by V6 bevel refinements #136–#143. Kept the newer main implementation; did not apply the stale three-commit branch.
- Fetched patch/ref data for the 24 previously unavailable PRs in four small batches; saved in `PR_PATCH_BATCH_RESULTS.json`, `pr-*-aggregate.diff`, and `pr-commit-patches/`. No exact patch ID from these PR diffs matched an individual main commit. First six have per-commit IDs; 18 remain aggregate-only.
- Reused the existing integration branch name locally at verified SHA and committed PR #264 as `26111327fbf1d762b7cd2a05949d9f0e2101df0c`. Six relevant Node test files passed; diff check passed. Chromium tests could not launch due environment permissions and remain unverified.
- Trial merge of local #272 stack exposed conflicts in 8 files; aborted cleanly before commit to preserve the branch. PR #266 also conflicts with #264. Details and next steps are in `NEXT_ACTION.md`.

## 2026-12-18 08:20 UTC — local stack integration

- Reused `codex/integration-main-migration` and committed resolved local merge as `54f22f716a1f7cc6cb6f8ad7321f8510d830e17b`. This incorporates #268 → #269 → #270 → #272 after PR #264, retaining both feature sets. No push/main write.
- Conflicts resolved in README, shared-rendering docs, mobile export, model preview, index, manifest, build metadata, and fixed-container browser tests. No deleted paths; no unresolved index entries.
- Full Node suite: 160 files passed. Python screen-export suite: 3 passed. Chromium browser suites remain blocked by container permissions/SIGTRAP.
- Updated classification: 34 already reflected in main, 5 locally integrated, 23 pending/unresolved; 18 still need per-commit overlap checks.

## 2026-12-18 08:24 UTC — first six aggregate-only PRs

- Reused saved aggregate diffs for #191/#189/#182 and fetched per-commit patch series only for multi-commit #190/#185 and the anomalous one-commit #181. Computed stable patch IDs locally and compared with saved main IDs.
- All six now have per-commit-level coverage; none has an exact patch-ID match in main. This does not decide whether the feature is still needed. Saved responses under `pr-*-commit-patches.patch`.
- Coverage is now 50/62 (80.6%); 12 PRs remain aggregate-only.

## 2026-12-18 08:27 UTC — second six aggregate-only PRs

- Checked per-commit patch IDs for #159/#158/#138/#127/#125/#123 using three fetched multi-commit patch series and the saved one-commit diffs. None exactly matches main.
- Per-commit coverage is 56/62 (90.3%); only #114/#107/#103/#102/#99/#91 remain aggregate-only.

## 2026-12-18 08:31 UTC — final aggregate-only PR batch

- Completed per-commit patch-ID checks for #114/#107/#103/#102/#99/#91; no aggregate-only PRs remain. Total coverage is 62/62.
- #158 and #159 have partial exact patch overlap with current main, so they are flagged for manual feature-level review. Other patches have no exact match; that alone does not establish whether a feature is needed.

## 2026-12-18 — feature review and local integrations

- On `codex/integration-main-migration`, added PR #102 video-seek texture retention (`38bc84a`), PR #182 spatial fields in AI edit preview (`934b576`), and PR #99 guarded duplicate/delete TCL (`9186edd`). Updated the renderer-effects test boundary (`3a13ec1`).
- Targeted Node tests passed; final full Node suite passed 160/160. The first full run exposed one source-boundary assertion tied to the old render loop; updated the assertion and reran the suite once.
- #266 exact-main scratch patch test passed, but its merge attempt conflicted in five files/19 blocks and was aborted; branch returned clean at HEAD before later feature commits.
- Reviewed all remaining 23 feature candidates. Ten were present/replaced by later implementation, two integrated, #102 implemented with browser validation pending, and ten unique/license candidates deferred with reasons in PR_INVENTORY.json.
- Browser/Chromium remains unverified after prior permission/SIGTRAP failures; no repeat. #149 license remains unresolved.

## 2026-12-18 — isolated #190/#191 review

- Applied saved #190 aggregate on exact historical base `a3a3159`; visual-filter/effect/text tests passed. Applied #191 after it; outline-extrusion/filter/effect tests passed.
- Attempted a local merge into the current integration branch; conflicts affected 7 files, including `engine/visual-filters.js`, `index.html`, generated version docs, and effect tests. Aborted without retaining any source changes.
- #190 → #191 dependency recorded; #192/#193 remain superseded by current fog systems.

- Progress checkpoint commits: `2a4461a` and `5867d05`; latest local branch head for resume is `5867d0508b6c6780844e66fbd717ec628aa43d1f`.

## Continuation review: PR #189

- Reused saved `/workspace/integration-progress/pr-189-aggregate.diff`; no GitHub request or Phase 1 rescan.
- `git apply --check` against the integration branch failed in README, model preview, index, manifest, and build metadata contexts. The PR changes a textured solid-media path that does not exist in the current PBR/GLB plane flow.
- No source changes were applied. Keep #189 as a unique deferred feature pending a function-level shared-depth port and focused tests.
- Integration branch remained at `5867d0508b6c6780844e66fbd717ec628aa43d1f` during this review.

## Continuation review: PR #266

- Reused saved `/workspace/integration-progress/pr-266-aggregate.diff` and existing scratch-test result; no API request, patch-id scan, or whole-file retry.
- Compared `TokieSpatial.depthRows`, `showFrame` order assignment, `drawModels`/fixed-export calls, and `TokieModelPreview.timelineRenderer` shared depth/alpha pass planning.
- The #266 setting requires state/schema/history changes and must flow through W1-W4, screens, DOM planes, GLB/V5.1/V6, PBR/lights/bloom, preview, and fixed export. Its `layerPriority` renderer path bypasses current shared-depth/alpha planner; its test only checks sort helpers.
- Decision: no safe narrow port established; defer #266 and record the required render-policy design. No #266 code was integrated. Proceed with independently scoped #190 chroma review.

## Continuation review: PRs #190 and #191

- Reused `/workspace/integration-progress/pr-190-aggregate.diff` and `pr-191-aggregate.diff`; did not repeat historical scratch tests or the previously recorded conflicted merge attempt.
- #190 requires matching SVG/CSS chroma and Pillow alpha behavior through current visual-chain, project validation, fixed export and mobile/screen paths. The browser-specific output cannot be checked after the known Chromium sandbox launch failure.
- #191 builds a textured static-image GLB and depends on chroma for optional baked alpha; the new asset flow needs current shared-depth/PBR and save/reopen validation.
- Decision: defer both without source changes; advance next action to #181 review. #192/#193 remain superseded by current fog systems.

## Continuation review: PR #181

- Reused the saved PR #181 diff; no network request or repeated patch-id work.
- Compared its playback-rate/source-clock edits with current media seek, compression, screen-key, portrait, subtitle, camera/light, mobile and fixed-export time calculations.
- Decision: defer until one shared item-local clock and its serialization/default behavior are designed across the current pipeline. No source changes or tests were needed.

## Continuation review: PR #91

- Reused the saved PR #91 diff and current camera API. No GitHub request or full-tree read was performed.
- The change introduces a new timeline-backed project property and global postprocess across UI, workflow capture, preflight, preview and browser export. It is not equivalent to current camera frame/view/effects.
- Decision: defer until the global optical track can be wired and tested end-to-end; no source code was changed.

## Continuation review: PR #103

- Reused the saved PR #103 aggregate diff and current seek-retention implementation; no GitHub request or patch-id rescan.
- Proxy generation is optional and only for interactive preview. Its media-recording behavior needs browser validation and must preserve the #102 decoded-texture retention and fixed-export freshness checks.
- Decision: defer without source changes. Exact next review is the saved Minecraft #107/#114 plugin/entity and ZIP-host candidates.

## Continuation review: PRs #107 and #114

- Reused saved #107/#114 aggregate diffs and current importer/plugin APIs; no API request or full-source dump.
- #107 adds Java entity geometry/pose/motion extraction and GLB paths beyond the current bounded GUI/audio/particle/item/block importer.
- #114 patch history begins with the #107 entity import and then adds a host for one SHA-256-pinned ZIP. The host dynamically loads package code and explicitly is not a sandbox; its exact package, license, archive bounds and rollback need review.
- Decision: defer both; preserve dependency order #107 → #114. No source changes made.
