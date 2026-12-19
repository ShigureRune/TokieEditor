# v0.68.1 Windows distribution verification

## Scope

The regular PyInstaller onedir distribution is built from the local source and tested from a fresh extraction in a workspace folder. The user's v0.67.2 installation, configuration, projects, and plugins are not used as the test target. The GitHub publishing workflow, release tag, and public release are not run or changed.

## Checks

| Area | Result |
| --- | --- |
| Portable ZIP / EXE version resources | ZIP integrity passed. `VERSION.txt`, portable marker, file version, and product version are all `0.68.1`. ZIP is 74,018,905 bytes. SHA-256 `c03ff93f8c852748c66a138ee59cb9dbc97794743afc9188378bdbcc9b531ba1`. |
| Python regression tests | 77 tests passed, including legacy-package fallback and full-package-only first release generation. |
| JavaScript regression tests | 1,045 tests passed. |
| Chromium rendering/export tests | 125 tests passed against the v0.68.1 source. |
| Fresh Windows GUI startup | Extracted the normal ZIP to a new workspace folder. `TokieEditor.exe` opened the WebView2 window and logged version `0.68.1`. |
| Automatic and manual GitHub update checks | Both checks were invoked from the extracted Windows app. Live GitHub resolution failed in this environment with a DNS error. An earlier cached latest value of `0.27.5` remained classified as an older version and was not offered. The release API flow was separately exercised with a local GitHub-compatible fixture. |
| VOICEVOX streaming talk styles and synthesis | VOICEVOX Engine 0.26.2 returned 44 speakers. The packaged bridge recognized 128 `streaming_talk` styles and generated a valid 113,708-byte WAV. |
| Update assets and data retention | Mock release changed v0.68.0 to v0.68.1 using 8 files and a 14,526,214-byte delta. Restart reported v0.68.1. Test project, settings, and custom plugin remained present. Delta SHA-256 `b9bdbbca273b2682d6c5d8089701fbed7bceeb4d133bd4946722d35815c3cc7e`; manifest SHA-256 `5928c6a306aedfae949a4a6da82dd5eefe6e89856a38fc18fb57b6443aa9a637`. |
| MP4 and WebM worker exports | Packaged `TokieWorker.exe` produced both formats. `ffprobe` verified audio and video streams in each file. |
| GitHub Actions publication | Workflow and release documents are prepared. Workflow, tag creation, and publication were not run. |

## Limitations

The actual `v0.68.1` GitHub release cannot be checked until it is authorized and published. The app's live GitHub request was blocked by DNS resolution in this environment, so the manual and startup checks only demonstrate the app's offline failure handling here. The delta test used a separate v0.68.0 test client and a local release fixture. The retained project, settings, and plugin were disposable compatibility fixtures, not the user's real data. Update-manifest Ed25519 signing and Authenticode signing are not configured for this build. The user's v0.67.2 installation was not used or modified.
