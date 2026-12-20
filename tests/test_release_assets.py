import base64
import json
import os
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import patch
import zipfile

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
import create_update_bundle as bundle
import portable_index
import release_assets as assets
import update_trust
import validate_release_ref as refs
from Cryptodome.Signature import eddsa


class ReleaseAssetsTest(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        self.out = self.root / "assets"
        self.out.mkdir()
        self.seed = bytes(range(32))  # Fixed test fixture only.
        key = eddsa.import_private_key(self.seed)
        self.public = base64.b64encode(key.public_key().export_key(format="raw")).decode()
        self.env = patch.dict(os.environ, {"TOKIE_UPDATE_PUBLIC_KEY": self.public}, clear=False)
        self.env.start()
        self.addCleanup(self.env.stop)
        self.key_patch = patch.object(update_trust, "PUBLIC_KEY", self.public)
        self.key_patch.start()
        self.addCleanup(self.key_patch.stop)
        self.key_env = patch.dict(os.environ)
        self.key_env.start()
        self.addCleanup(self.key_env.stop)
        os.environ.pop("TOKIE_UPDATE_SIGNING_KEY", None)
        os.environ.pop("TOKIE_REQUIRE_SIGNING", None)
        package = self.out / assets.PACKAGE
        with zipfile.ZipFile(package, "w", zipfile.ZIP_DEFLATED) as archive:
            archive.writestr("TokieEditor/.tokie-desktop.json", json.dumps({"format": "onedir-v1", "version": "0.68.2"}))
            archive.writestr("TokieEditor/TokieEditor.exe", b"test executable")
        portable_index.append_index(package, "0.68.2")
        bundle.create("0.68.2", package, self.out, prepare_only=True)
        for name in assets.EXTRAS:
            (self.out / name).write_bytes(b"test")
        self.commit = "a" * 40
        assets.record(self.out, "0.68.2", self.commit)

    def test_seal_and_verify_then_reject_tampering(self):
        with patch.dict(os.environ, {"TOKIE_UPDATE_SIGNING_KEY": base64.b64encode(self.seed).decode()}):
            assets.seal(self.out, "0.68.2", self.commit)
        assets.verify(self.out, "0.68.2", self.commit)
        (self.out / assets.MANIFEST).write_bytes(b"changed")
        with self.assertRaises(ValueError):
            assets.verify(self.out, "0.68.2", self.commit)

    def test_missing_or_different_key_and_wrong_commit_rejected(self):
        with self.assertRaises(ValueError):
            assets.seal(self.out, "0.68.2", self.commit)
        with patch.dict(os.environ, {"TOKIE_UPDATE_SIGNING_KEY": base64.b64encode(bytes(reversed(self.seed))).decode()}):
            with self.assertRaises(ValueError):
                assets.seal(self.out, "0.68.2", self.commit)
        with self.assertRaises(ValueError):
            assets.validate(self.out, "0.68.2", "b" * 40, False)
        self.assertFalse((self.out / assets.SIGNATURE).exists())

    def test_delta_and_full_package_are_bound_to_the_signature(self):
        import shutil
        previous = self.root / "previous.zip"
        with zipfile.ZipFile(previous, "w", zipfile.ZIP_DEFLATED) as archive:
            archive.writestr("TokieEditor/TokieEditor.exe", b"old executable")
        portable_index.append_index(previous, "0.68.1")
        staged = self.root / "delta-assets"
        staged.mkdir()
        shutil.copy2(self.out / assets.PACKAGE, staged / assets.PACKAGE)
        bundle.create("0.68.2", staged / assets.PACKAGE, staged, previous, prepare_only=True)
        for name in assets.EXTRAS:
            (staged / name).write_bytes(b"test")
        assets.record(staged, "0.68.2", self.commit)
        with patch.dict(os.environ, {"TOKIE_UPDATE_SIGNING_KEY": base64.b64encode(self.seed).decode()}):
            assets.seal(staged, "0.68.2", self.commit)
        assets.verify(staged, "0.68.2", self.commit)
        (staged / assets.DELTA).write_bytes(b"modified")
        assets.write_sums(staged)
        with self.assertRaises(ValueError):
            assets.verify(staged, "0.68.2", self.commit)

    def test_unsigned_staging_never_accepts_signing_secret(self):
        with patch.dict(os.environ, {"TOKIE_UPDATE_SIGNING_KEY": "fixture"}):
            with self.assertRaises(ValueError):
                bundle.create("0.68.2", self.out / assets.PACKAGE, self.root / "other", prepare_only=True)

    def test_invalid_inventory_path_and_extra_asset_rejected(self):
        self.assertFalse(assets.safe_name("TokieEditor/../escape"))
        self.assertFalse(assets.safe_name("TokieEditor/C:/escape"))
        (self.out / "extra.exe").write_bytes(b"extra")
        with self.assertRaises(ValueError):
            assets.validate(self.out, "0.68.2", self.commit, False)

    def test_unsigned_or_bad_signature_rejected(self):
        with self.assertRaises(ValueError):
            assets.verify(self.out, "0.68.2", self.commit)
        (self.out / assets.SIGNATURE).write_bytes(base64.b64encode(b"bad signature"))
        assets.write_sums(self.out)
        with self.assertRaises(Exception):
            assets.verify(self.out, "0.68.2", self.commit)

    def test_release_ref_requires_main_and_full_sha(self):
        for tag, commit, ref in (("v0.68.2", self.commit, "refs/heads/feature"),
                                 ("v0.68.2", "short", "refs/heads/main"),
                                 ("../bad", self.commit, "refs/heads/main")):
            with self.assertRaises(ValueError):
                refs.validate(tag, commit, ref)

    def test_release_ref_checks_tag_ancestry_and_version(self):
        def git(*args):
            if args[0] == "rev-parse":
                return self.commit
            return 'APP_VERSION = "0.68.2"'
        with patch.object(refs, "git", side_effect=git), patch.object(refs.subprocess, "run") as run:
            self.assertEqual(refs.validate("v0.68.2", self.commit, "refs/heads/main"), self.commit)
            run.assert_called_once()
            with self.assertRaises(ValueError):
                refs.validate("v0.68.3", self.commit, "refs/heads/main")
            with self.assertRaises(ValueError):
                refs.validate("v0.68.2", "b" * 40, "refs/heads/main")


if __name__ == "__main__":
    unittest.main()
