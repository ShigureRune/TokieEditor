"""Create a release manifest and optional previous-version delta from a portable ZIP."""
import argparse
import base64
import hashlib
import json
import os
from pathlib import Path
import zipfile
from update_versions import version_tuple
from desktop_update import file_hash, validate_inventory
import update_trust

INDEX = "TokieEditor/.tokie-update-index.json"


def inventory(path):
    with zipfile.ZipFile(path) as archive:
        info = json.loads(archive.read(INDEX))
    return info


def create(version, package, output, previous=None, prepare_only=False):
    if prepare_only and (not update_trust.PUBLIC_KEY or os.environ.get("TOKIE_UPDATE_SIGNING_KEY")
                         or os.environ.get("TOKIE_REQUIRE_SIGNING") == "1"):
        raise ValueError("Unsigned staging requires a pinned public key and no signing secret")
    version_tuple(version)
    output = Path(output)
    output.mkdir(parents=True, exist_ok=True)
    package = Path(package)
    index = inventory(package)
    if index["version"] != version:
        raise ValueError("Package version mismatch")
    core = {"size": package.stat().st_size, "sha256": file_hash(package)}
    validate_inventory({**core, "entries": index["entries"]})
    old = inventory(previous) if previous else {"version": None, "entries": []}
    if old["version"] and version_tuple(old["version"]) >= version_tuple(version):
        raise ValueError("Previous version must be older")
    before = {e["path"]: e["sha256"] for e in old["entries"]}
    after = {e["path"]: e["sha256"] for e in index["entries"]}
    changed = [p for p, digest in after.items() if before.get(p) != digest]
    delta = output / "TokieEditor-Delta.zip"
    manifest = {"schema": 2, "version": version, "package": core, "entries": index["entries"]}
    if old["version"]:
        with zipfile.ZipFile(package) as src, zipfile.ZipFile(delta, "w", zipfile.ZIP_DEFLATED, compresslevel=6) as dst:
            dst.writestr("delta.json", json.dumps({"version": version, "baseVersion": old["version"],
                       "removed": sorted(set(before) - set(after))}, separators=(",", ":")))
            for name in changed:
                dst.writestr("files/" + name, src.read(name))
        manifest["delta"] = {"baseVersion": old["version"], "size": delta.stat().st_size, "sha256": file_hash(delta)}
    else:
        delta.unlink(missing_ok=True)
    target = output / "TokieEditor-Update.json"
    raw = json.dumps(manifest, ensure_ascii=False, separators=(",", ":")).encode()
    target.write_bytes(raw)
    key = os.environ.get("TOKIE_UPDATE_SIGNING_KEY", "")
    if os.environ.get("TOKIE_REQUIRE_SIGNING") == "1" and not (key and update_trust.PUBLIC_KEY):
        raise ValueError("正式公開には署名鍵と固定公開鍵が必要です")
    if update_trust.PUBLIC_KEY and not key and not prepare_only:
        raise ValueError("Pinned public key requires a signing key")
    if key:
        from Cryptodome.Signature import eddsa
        private = eddsa.import_private_key(base64.b64decode(key, validate=True))
        public = base64.b64encode(private.public_key().export_key(format="raw")).decode()
        if not update_trust.PUBLIC_KEY or public != update_trust.PUBLIC_KEY:
            raise ValueError("Signing key does not match the pinned public key")
        (output / "TokieEditor-Update.sig").write_bytes(base64.b64encode(eddsa.new(private, "rfc8032").sign(raw)))
    signed_assets = [package, target]
    if delta.is_file():
        signed_assets.insert(1, delta)
    if key:
        signed_assets.append(output / "TokieEditor-Update.sig")
    (output / "SHA256SUMS.txt").write_text("".join(file_hash(p) + "  " + p.name + "\n" for p in signed_assets), encoding="ascii")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--version", required=True)
    parser.add_argument("--package", required=True, type=Path)
    parser.add_argument("--output", required=True, type=Path)
    parser.add_argument("--previous", type=Path)
    parser.add_argument("--prepare-only", action="store_true")
    args = parser.parse_args()
    create(args.version, args.package, args.output, args.previous, args.prepare_only)
