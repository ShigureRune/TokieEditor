"""Stamp a checked-out release tag before building its portable package."""
import base64
import os
from pathlib import Path
import sys
from build_info import APP_VERSION
from update_versions import version_tuple
from write_update_manifest import ROOT, write_build_info

tag = sys.argv[1]
if not tag.startswith("v"):
    raise ValueError("Release tag must start with v")
version = tag[1:]
parts = version_tuple(version)
if any(n > 65535 for n in parts[:3]) or parts[:3] != version_tuple(APP_VERSION)[:3]:
    raise ValueError("Release tag must match the source version")
public = os.environ.get("TOKIE_UPDATE_PUBLIC_KEY", "")
if not public:
    raise ValueError("正式公開には TOKIE_UPDATE_PUBLIC_KEY が必要です")
if public:
    if len(base64.b64decode(public, validate=True)) != 32:
        raise ValueError("Expected a raw base64 Ed25519 public key")
    path = ROOT / "scripts/update_trust.py"
    text = path.read_text(encoding="utf-8")
    if 'PUBLIC_KEY = ""' not in text:
        raise ValueError("Public key already pinned")
    path.write_text(text.replace('PUBLIC_KEY = ""', "PUBLIC_KEY = " + repr(public)), encoding="utf-8")
for name in ("index.html", "manifest.webmanifest"):
    path = ROOT / name
    path.write_bytes(path.read_bytes().replace(APP_VERSION.encode(), version.encode()))
write_build_info(version)
