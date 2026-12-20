"""Build an unsigned, fixed local release set from a clean, exact Git commit."""
import argparse
import os
from pathlib import Path
import shutil
import subprocess
import tempfile
import zipfile

import local_release as local
import release_assets as assets


def run(args, cwd, env, log):
    subprocess.run(args, cwd=cwd, env=env, stdout=log, stderr=subprocess.STDOUT, check=True)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--version", required=True)
    parser.add_argument("--commit", required=True)
    parser.add_argument("--output", required=True, type=Path)
    parser.add_argument("--test-results", required=True, type=Path)
    parser.add_argument("--previous-directory", type=Path)
    parser.add_argument("--previous-version")
    parser.add_argument("--previous-commit")
    args = parser.parse_args()
    local.check_source(args.commit, args.version)
    encoded, public = local.load_public()
    output = args.output.resolve()
    assets.require(not output.is_relative_to(local.ROOT) and not output.exists(), "Use a new directory outside source")
    results = args.test_results.resolve(strict=True)
    with zipfile.ZipFile(results) as archive:
        assets.require(archive.namelist() and archive.testzip() is None, "Invalid test results ZIP")
    previous = None
    if args.previous_directory:
        assets.require(args.previous_version and args.previous_commit, "Previous release identity required")
        previous_dir = args.previous_directory.resolve(strict=True)
        local.verify(previous_dir, args.previous_version, args.previous_commit, encoded, public)
        previous = previous_dir / assets.PACKAGE
    else:
        assets.require(not args.previous_version and not args.previous_commit, "Incomplete previous release")
    output.parent.mkdir(parents=True, exist_ok=True)
    output.mkdir()
    env = {k: v for k, v in os.environ.items()
           if k not in ("TOKIE_UPDATE_SIGNING_KEY", "TOKIE_REQUIRE_SIGNING")}
    env["TOKIE_UPDATE_PUBLIC_KEY"] = encoded
    import sys
    python = sys.executable
    with tempfile.TemporaryDirectory(prefix="tokie-release-build-") as temp, \
            output.with_name(output.name + "-build.log").open("xb") as log:
        temp = Path(temp)
        archive = temp / "source.zip"
        with archive.open("wb") as stream:
            subprocess.run(["git", "archive", "--format=zip", args.commit], cwd=local.ROOT, stdout=stream, check=True)
        source = temp / "source"
        with zipfile.ZipFile(archive) as z:
            z.extractall(source)
        run([python, "scripts/stamp_release.py", "v" + args.version], source, env, log)
        run([python, "-m", "PyInstaller", "--clean", "--noconfirm", "tokieeditor.spec"], source, env, log)
        run([python, "scripts/windows/package_portable.py"], source, env, log)
        shutil.copy2(source / "dist" / assets.PACKAGE, output / assets.PACKAGE)
        local.check_embedded_public(output, encoded)
        command = [python, "scripts/create_update_bundle.py", "--version", args.version,
                   "--package", str(output / assets.PACKAGE), "--output", str(output), "--prepare-only"]
        if previous:
            command += ["--previous", str(previous)]
        run(command, source, env, log)
        run([python, "scripts/release_notes.py", args.version, str(output / "RELEASE-NOTES.md")], source, env, log)
        shutil.copy2(source / "dist/TokieEditor/licenses/PYTHON_DEPENDENCIES.txt", output / "LICENSES.txt")
        shutil.copy2(results, output / "test-results.zip")
    local.use_public(encoded)
    assets.record(output, args.version, args.commit)
    print("Unsigned local release prepared. Review the build log and hashes before signing.")


if __name__ == "__main__":
    try:
        main()
    except Exception:
        raise SystemExit("Local build failed; inspect the staging directory and build log before retrying") from None
