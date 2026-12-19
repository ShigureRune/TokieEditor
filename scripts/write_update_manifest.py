"""Generate embedded build metadata and a GitHub Release update manifest."""
import hashlib
import json
import os
import re
import struct
import sys
import zipfile
from pathlib import Path
from urllib.parse import quote
from update_versions import version_tuple

ROOT = Path(__file__).resolve().parent.parent


def core_hash():
    paths = sorted([*ROOT.joinpath("scripts").glob("*.py"), ROOT / "scripts/requirements-desktop.txt", ROOT / "tokieeditor.spec"])
    digest = hashlib.sha256()
    for path in paths:
        if path.name == "build_info.py":
            continue
        rel = path.relative_to(ROOT).as_posix().encode("utf-8")
        digest.update(len(rel).to_bytes(4, "big")); digest.update(rel)
        data = path.read_bytes()
        digest.update(len(data).to_bytes(8, "big")); digest.update(data)
    return digest.hexdigest()


def write_build_info(version):
    version = version.removeprefix("v")
    version_tuple(version)
    value = f'"""Generated release version and core source hash."""\nAPP_VERSION = {version!r}\nCORE_HASH = {core_hash()!r}\n'
    (ROOT / "scripts/build_info.py").write_text(value, encoding="utf-8")
    return core_hash()


def sha256(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def write_manifest(version, windows_zip, linux_zip, destination):
    version = version.removeprefix("v")
    tag = "v" + version
    files = []
    roots = ["index.html", "manifest.webmanifest", "sw.js", "icon.svg", "engine", "ui", "assets", "presets"]
    candidates = []
    for name in roots:
        path = ROOT / name
        if path.is_file():
            candidates.append(path)
        elif path.is_dir():
            candidates.extend(p for p in path.rglob("*") if p.is_file())
    for path in sorted(candidates):
        rel = path.relative_to(ROOT).as_posix()
        allowed = {".js", ".css", ".svg", ".png", ".json"} if path.parent != ROOT else {".html", ".webmanifest", ".js", ".svg"}
        if path.suffix.lower() not in allowed and rel != "engine/vendor/three-r170/LICENSE":
            continue
        files.append({"path": rel, "size": path.stat().st_size, "sha256": sha256(path), "url": f"https://raw.githubusercontent.com/ShigureRune/TokieEditor/{quote(tag, safe='')}/{quote(rel, safe='/')}"})
    platforms = {}
    archives = [("windows-x64", Path(windows_zip))]
    if linux_zip is not None:
        archives.append(("linux-x64", Path(linux_zip)))
    for key, path in archives:
        if not path.is_file():
            raise FileNotFoundError(path)
        platforms[key] = {"url": f"https://github.com/ShigureRune/TokieEditor/releases/download/{tag}/{path.name}", "size": path.stat().st_size, "sha256": sha256(path)}
        if key == "windows-x64" and zipfile.is_zipfile(path):
            with zipfile.ZipFile(path) as archive:
                marker = "TokieEditor/.tokie-desktop.json"
                if marker in archive.namelist():
                    info = json.loads(archive.read(marker))
                    if info != {"format": "onedir-v1", "version": version}:
                        raise ValueError("Portable package version mismatch")
                    platforms[key]["format"] = "onedir-v1"
                    entries = []
                    with path.open("rb") as raw:
                        for item in archive.infolist():
                            if item.is_dir():
                                continue
                            raw.seek(item.header_offset)
                            header = raw.read(30)
                            if header[:4] != b"PK\x03\x04":
                                raise ValueError("Invalid ZIP local header")
                            name_len, extra_len = struct.unpack_from("<HH", header, 26)
                            digest = hashlib.sha256()
                            with archive.open(item) as content:
                                for chunk in iter(lambda: content.read(1024 * 1024), b""):
                                    digest.update(chunk)
                            entries.append({"path": item.filename, "size": item.file_size,
                                            "sha256": digest.hexdigest(), "method": item.compress_type,
                                            "offset": item.header_offset + 30 + name_len + extra_len,
                                            "compressedSize": item.compress_size})
                    platforms[key]["entries"] = entries
    document = {"schema": 1, "version": version, "coreHash": write_build_info(version), "platforms": platforms, "files": files}
    Path(destination).write_text(json.dumps(document, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")


def main():
    if len(sys.argv) == 2 and sys.argv[1] == "build-info":
        write_build_info(os.environ["TOKIE_RELEASE_REF"]); return
    if len(sys.argv) == 4 and sys.argv[1] == "manifest":
        write_manifest(os.environ["TOKIE_RELEASE_REF"], sys.argv[2], None, sys.argv[3]); return
    if len(sys.argv) == 5 and sys.argv[1] == "manifest":
        write_manifest(os.environ["TOKIE_RELEASE_REF"], sys.argv[2], sys.argv[3], sys.argv[4]); return
    raise SystemExit("usage: write_update_manifest.py build-info | manifest WINDOWS_ZIP [LINUX_ZIP] OUTPUT")


if __name__ == "__main__":
    main()
