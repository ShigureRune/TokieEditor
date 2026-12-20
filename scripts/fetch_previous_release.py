"""Fetch the previous stable ZIP in CI; validate GitHub's asset digest."""
import json
from pathlib import Path
import subprocess
import sys
import zipfile
from desktop_update import file_hash
from update_versions import version_tuple

UPDATE_INDEX = "TokieEditor/.tokie-update-index.json"


def has_portable_update_index(path):
    with zipfile.ZipFile(path) as archive:
        return UPDATE_INDEX in archive.namelist()


def main(version, destination):
    destination = Path(destination)
    result = subprocess.run(["gh", "api", "repos/ShigureRune/TokieEditor/releases/latest"], capture_output=True, text=True)
    if result.returncode:
        if "404" in result.stderr:
            print("No previous stable release")
            return
        raise RuntimeError(result.stderr)
    release = json.loads(result.stdout)
    tag = release["tag_name"]
    if not tag.startswith("v") or version_tuple(tag[1:]) >= version_tuple(version):
        raise ValueError("Previous release must precede the requested version")
    asset = next((a for a in release.get("assets", []) if a["name"] == "TokieEditor-Windows.zip"), None)
    if not asset:
        print("Previous portable package not available")
        return
    digest = asset.get("digest") or ""
    if not digest.startswith("sha256:"):
        raise ValueError("Previous package has no GitHub SHA-256")
    destination.parent.mkdir(parents=True, exist_ok=True)
    subprocess.run(["gh", "release", "download", tag, "--repo", "ShigureRune/TokieEditor", "--pattern", "TokieEditor-Windows.zip",
                    "--output", str(destination)], check=True)
    if destination.stat().st_size != asset["size"] or file_hash(destination) != digest[7:]:
        raise ValueError("Previous package failed verification")
    if not has_portable_update_index(destination):
        destination.unlink()
        print("Previous package predates portable delta updates; building a full package")


if __name__ == "__main__":
    main(sys.argv[1], Path(sys.argv[2]))
