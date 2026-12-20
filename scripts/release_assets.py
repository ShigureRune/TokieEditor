"""Record, sign and verify release assets. Signing code runs from trusted main."""
import argparse
import base64
import hashlib
import json
import os
from pathlib import Path, PureWindowsPath
import re
import stat
import struct
import zipfile

PACKAGE = "TokieEditor-Windows.zip"
DELTA = "TokieEditor-Delta.zip"
MANIFEST = "TokieEditor-Update.json"
SIGNATURE = "TokieEditor-Update.sig"
PROVENANCE = "release-provenance.json"
PROVENANCE_SIGNATURE = "release-provenance.sig"
SUMS = "SHA256SUMS.txt"
INDEX = "TokieEditor/.tokie-update-index.json"
EXTRAS = {"RELEASE-NOTES.md", "LICENSES.txt", "test-results.zip"}
MAX_PACKAGE = 1024 ** 3
MAX_INDEX = 8 * 1024 ** 2


def require(ok, message):
    if not ok:
        raise ValueError(message)


def digest(stream):
    h = hashlib.sha256()
    for chunk in iter(lambda: stream.read(1024 * 1024), b""):
        h.update(chunk)
    return h.hexdigest()


def file_hash(path):
    with path.open("rb") as stream:
        return digest(stream)


def public_key():
    raw = base64.b64decode(os.environ.get("TOKIE_UPDATE_PUBLIC_KEY", ""), validate=True)
    require(len(raw) == 32, "A raw 32-byte public key is required")
    return raw


def safe_name(name):
    if not isinstance(name, str) or "\\" in name or "\x00" in name:
        return False
    parts = name.split("/")
    return len(parts) >= 2 and parts[0] == "TokieEditor" and all(
        p not in ("", ".", "..") and ":" not in p and not p.endswith((" ", "."))
        and not PureWindowsPath(p).is_reserved() for p in parts)


def load_json(path, limit=MAX_INDEX):
    require(path.stat().st_size <= limit, "JSON too large")
    return json.loads(path.read_bytes())


def files_for(directory, signed, provenance_signed=False):
    names = {p.name for p in directory.iterdir()}
    required = {PACKAGE, MANIFEST, PROVENANCE, SUMS} | EXTRAS
    if signed:
        required.add(SIGNATURE)
    if provenance_signed:
        require(signed, "Provenance signature requires a signed manifest")
        required.add(PROVENANCE_SIGNATURE)
    require(names in (required, required | {DELTA}), "Unexpected or missing release assets")
    require(all(p.is_file() and not p.is_symlink() for p in directory.iterdir()), "Invalid release asset")
    return names


def write_sums(directory):
    paths = sorted((p for p in directory.iterdir() if p.name != SUMS), key=lambda p: p.name.casefold())
    (directory / SUMS).write_text("".join(file_hash(p) + "  " + p.name + "\n" for p in paths), encoding="ascii")


def check_sums(directory):
    checksum_file = directory / SUMS
    require(checksum_file.is_file() and not checksum_file.is_symlink(), "Invalid checksum file")
    raw = checksum_file.read_bytes().decode("ascii")
    normalized = raw.replace("\r\n", "\n")
    require("\r" not in normalized and normalized.endswith("\n"), "Invalid checksum line endings")
    entries = {}
    folded = set()
    for line in normalized[:-1].split("\n"):
        match = re.fullmatch(r"([0-9a-f]{64})  ([A-Za-z0-9][A-Za-z0-9._-]*)", line)
        require(match is not None, "Invalid checksum entry")
        digest_value, name = match.groups()
        require(name != SUMS and name.casefold() not in folded, "Duplicate checksum entry")
        folded.add(name.casefold())
        entries[name] = digest_value
    paths = [p for p in directory.iterdir() if p.name != SUMS]
    require(all(p.is_file() and not p.is_symlink() for p in paths), "Invalid checksum target")
    expected = {p.name: file_hash(p) for p in paths}
    require(entries == expected, "Checksum list mismatch")


def check_archive_info(info):
    require(not info.is_dir() and not stat.S_ISLNK(info.external_attr >> 16)
            and info.file_size <= 256 * 1024 ** 2 and info.compress_type in (0, 8),
            "Invalid ZIP member")


def check_package(directory, manifest, version):
    package = directory / PACKAGE
    require(package.stat().st_size <= MAX_PACKAGE, "Package too large")
    require(manifest.get("schema") == 2 and manifest.get("version") == version, "Manifest version mismatch")
    require(manifest.get("package") == {"size": package.stat().st_size, "sha256": file_hash(package)},
            "Package digest mismatch")
    entries = manifest.get("entries")
    require(isinstance(entries, list) and 0 < len(entries) <= 100000, "Invalid inventory")
    expected = {}
    seen = set()
    total = 0
    for entry in entries:
        name = entry.get("path")
        require(safe_name(name) and name.casefold() not in seen, "Invalid inventory path")
        seen.add(name.casefold())
        expected[name] = entry
        total += entry["size"]
    require(0 <= total <= MAX_PACKAGE, "Expanded package too large")
    with zipfile.ZipFile(package) as archive, package.open("rb") as raw:
        infos = archive.infolist()
        names = [i.filename for i in infos]
        require(len(names) == len(set(n.casefold() for n in names))
                and set(names) == set(expected) | {INDEX}, "Package inventory mismatch")
        index = archive.getinfo(INDEX)
        check_archive_info(index)
        require(index.file_size <= MAX_INDEX, "Index too large")
        index_data = json.loads(archive.read(index))
        require(index_data == {"schema": 1, "version": version, "entries": entries}, "Index mismatch")
        require("TokieEditor/TokieEditor.exe" in expected and "TokieEditor/.tokie-desktop.json" in expected,
                "Portable application is missing")
        require(json.loads(archive.read("TokieEditor/.tokie-desktop.json")) ==
                {"format": "onedir-v1", "version": version}, "Portable version mismatch")
        for name, entry in expected.items():
            info = archive.getinfo(name)
            check_archive_info(info)
            raw.seek(info.header_offset)
            header = raw.read(30)
            require(header[:4] == b"PK\x03\x04", "Invalid ZIP header")
            name_size, extra_size = struct.unpack_from("<HH", header, 26)
            require(entry["size"] == info.file_size and entry["compressedSize"] == info.compress_size
                    and entry["method"] == info.compress_type
                    and entry["offset"] == info.header_offset + 30 + name_size + extra_size,
                    "ZIP index mismatch")
            with archive.open(info) as stream:
                require(digest(stream) == entry["sha256"], "ZIP member digest mismatch")
    delta = manifest.get("delta")
    require((directory / DELTA).exists() == bool(delta), "Delta presence mismatch")
    if delta:
        path = directory / DELTA
        require(delta.get("size") == path.stat().st_size and delta.get("sha256") == file_hash(path),
                "Delta digest mismatch")
        with zipfile.ZipFile(path) as archive:
            infos = archive.infolist()
            names = [i.filename for i in infos]
            require(len(names) == len(set(n.casefold() for n in names)) and "delta.json" in names,
                    "Invalid delta members")
            for info in infos:
                check_archive_info(info)
            require(archive.getinfo("delta.json").file_size <= MAX_INDEX, "Delta metadata too large")
            data = json.loads(archive.read("delta.json"))
            require(data.get("version") == version and data.get("baseVersion") == delta.get("baseVersion"),
                    "Delta version mismatch")
            require(all(safe_name(n) and n not in expected for n in data.get("removed", [])), "Invalid removal")
            for info in infos:
                if info.filename == "delta.json":
                    continue
                require(info.filename.startswith("files/"), "Invalid delta path")
                name = info.filename[6:]
                require(name in expected and info.file_size == expected[name]["size"], "Invalid delta file")
                with archive.open(info) as stream:
                    require(digest(stream) == expected[name]["sha256"], "Delta member digest mismatch")


def record(directory, version, commit):
    require(re.fullmatch(r"[0-9a-f]{40}", commit), "Invalid source commit")
    names = {p.name for p in directory.iterdir()}
    payloads = {PACKAGE, MANIFEST} | EXTRAS
    require(names in (payloads | {SUMS}, payloads | {SUMS, DELTA}), "Unexpected build output")
    manifest = load_json(directory / MANIFEST)
    check_package(directory, manifest, version)
    provenance = {"version": version, "commit": commit, "publicKeySha256": hashlib.sha256(public_key()).hexdigest(),
                  "files": {n: file_hash(directory / n) for n in sorted(names - {SUMS})}}
    (directory / PROVENANCE).write_text(json.dumps(provenance, sort_keys=True, separators=(",", ":")) + "\n", encoding="utf-8")
    write_sums(directory)


def validate(directory, version, commit, signed, provenance_signed=False):
    require(re.fullmatch(r"[0-9a-f]{40}", commit), "Invalid source commit")
    names = files_for(directory, signed, provenance_signed)
    check_sums(directory)
    provenance = load_json(directory / PROVENANCE)
    payloads = names - {PROVENANCE, SUMS, SIGNATURE, PROVENANCE_SIGNATURE}
    require(provenance == {"version": version, "commit": commit,
                           "publicKeySha256": hashlib.sha256(public_key()).hexdigest(),
                           "files": {n: file_hash(directory / n) for n in sorted(payloads)}},
            "Build provenance mismatch")
    check_package(directory, load_json(directory / MANIFEST), version)


def seal(directory, version, commit):
    validate(directory, version, commit, False)
    from Cryptodome.Signature import eddsa
    seed = base64.b64decode(os.environ.get("TOKIE_UPDATE_SIGNING_KEY", ""), validate=True)
    require(len(seed) == 32, "A raw 32-byte signing seed is required")
    key = eddsa.import_private_key(seed)
    require(key.public_key().export_key(format="raw") == public_key(), "Signing key does not match")
    raw = (directory / MANIFEST).read_bytes()
    (directory / SIGNATURE).write_bytes(base64.b64encode(eddsa.new(key, "rfc8032").sign(raw)))
    write_sums(directory)
    verify(directory, version, commit)


def verify(directory, version, commit):
    validate(directory, version, commit, True)
    from Cryptodome.Signature import eddsa
    key = eddsa.import_public_key(public_key())
    signature = base64.b64decode((directory / SIGNATURE).read_bytes(), validate=True)
    eddsa.new(key, "rfc8032").verify((directory / MANIFEST).read_bytes(), signature)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("mode", choices=("record", "seal", "verify"))
    parser.add_argument("directory", type=Path)
    parser.add_argument("version")
    parser.add_argument("commit")
    args = parser.parse_args()
    try:
        {"record": record, "seal": seal, "verify": verify}[args.mode](args.directory, args.version, args.commit)
    except Exception:
        raise SystemExit("Release asset validation or signing failed") from None
    print("Release assets validated")
