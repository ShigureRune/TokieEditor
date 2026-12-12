# TokieEditor development rules

## Mandatory version bump

- Every update merged into `main`, no matter how small (bug fix, UI adjustment, documentation or maintenance), must increment the application version in the same change. Intermediate commits within one PR may share that PR's version.
- Use a patch increment for small changes; increment minor or major as appropriate for larger changes. Always start from the latest `main` version and avoid duplicate versions across concurrent PRs.
- Keep `index.html` (title, About, visible version, export metadata and relevant asset revision strings), `README.md`, `manifest.webmanifest`, and `scripts/build_info.py` synchronized. Update any other current application version references when necessary; do not alter historical version references or independent plugin versions.
- Run the existing version consistency and regression tests; preserve project format compatibility unless explicitly requested otherwise.
- App version increments do not require a public Release or tag each time; retain the existing batched desktop Release policy unless the owner directs otherwise.
