import base64
import hashlib
import json
import os
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import patch
import zipfile

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
from Cryptodome.PublicKey import ECC
import create_update_bundle as bundle
import local_release as local
import portable_index
import release_assets as assets
import update_trust


class LocalReleaseTest(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        self.out = self.root / "assets"
        self.out.mkdir()
        self.commit = "a" * 40
        # Publicly known test fixture, never a production key.
        self.key = ECC.construct(curve="Ed25519", seed=bytes(range(32)))
        self.raw = self.key.public_key().export_key(format="raw")
        self.encoded = base64.b64encode(self.raw).decode()
        env = patch.dict(os.environ, {"TOKIE_UPDATE_PUBLIC_KEY": self.encoded})
        env.start()
        self.addCleanup(env.stop)
        trust = patch.object(update_trust, "PUBLIC_KEY", self.encoded)
        trust.start()
        self.addCleanup(trust.stop)
        package = self.out / assets.PACKAGE
        with zipfile.ZipFile(package, "w", zipfile.ZIP_DEFLATED) as archive:
            archive.writestr("TokieEditor/.tokie-desktop.json", json.dumps({"format": "onedir-v1", "version": "0.68.2"}))
            archive.writestr("TokieEditor/TokieEditor.exe", b"fixture")
        portable_index.append_index(package, "0.68.2")
        bundle.create("0.68.2", package, self.out, prepare_only=True)
        for name in assets.EXTRAS:
            (self.out / name).write_bytes(b"fixture")
        assets.record(self.out, "0.68.2", self.commit)
        self.key_path = self.root / "fixture.p8"
        self.key_path.write_bytes(self.key.export_key(format="DER", use_pkcs8=True, passphrase=b"fixture password",
                                                      protection="PBKDF2WithHMAC-SHA512AndAES256-CBC"))

    def seal(self):
        with patch.object(local, "check_embedded_public"):
            local.seal(self.out, "0.68.2", self.commit, self.encoded, self.raw, self.key_path, "fixture password")

    def test_signed_assets_and_provenance_are_bound(self):
        self.seal()
        local.verify(self.out, "0.68.2", self.commit, self.encoded, self.raw)
        notes = self.out / "RELEASE-NOTES.md"
        notes.write_bytes(b"changed")
        provenance = self.out / assets.PROVENANCE
        data = json.loads(provenance.read_bytes())
        data["files"][notes.name] = hashlib.sha256(notes.read_bytes()).hexdigest()
        provenance.write_text(json.dumps(data), encoding="utf-8")
        assets.write_sums(self.out)
        with self.assertRaises(ValueError):
            local.verify(self.out, "0.68.2", self.commit, self.encoded, self.raw)

    def test_wrong_key_commit_and_missing_signature_rejected(self):
        self.seal()
        with self.assertRaises(ValueError):
            local.verify(self.out, "0.68.2", "b" * 40, self.encoded, self.raw)
        (self.out / assets.PROVENANCE_SIGNATURE).unlink()
        assets.write_sums(self.out)
        with self.assertRaises(ValueError):
            local.verify(self.out, "0.68.2", self.commit, self.encoded, self.raw)

    def test_plaintext_and_mismatched_keys_rejected(self):
        plaintext = self.root / "plain.der"
        plaintext.write_bytes(self.key.export_key(format="DER", use_pkcs8=True))
        with patch.object(local, "check_embedded_public"), self.assertRaises(ValueError):
            local.seal(self.out, "0.68.2", self.commit, self.encoded, self.raw, plaintext, "fixture password")
        with patch.object(local, "check_embedded_public"), self.assertRaises(ValueError):
            local.seal(self.out, "0.68.2", self.commit, self.encoded, bytes(32), self.key_path, "fixture password")
        self.assertFalse((self.out / assets.SIGNATURE).exists())

    def test_pinned_production_fingerprint(self):
        encoded, raw = local.load_public()
        self.assertEqual(hashlib.sha256(raw).hexdigest(), local.FINGERPRINT)
        self.assertEqual(base64.b64decode(encoded), raw)
        with self.assertRaises(ValueError):
            local.load_public(fingerprint="0" * 64)

    def test_changes_during_preflight_are_never_signed(self):
        def mutate(*_):
            (self.out / "RELEASE-NOTES.md").write_bytes(b"changed during preflight")
        with patch.object(local, "check_embedded_public", side_effect=mutate), self.assertRaises(ValueError):
            local.seal(self.out, "0.68.2", self.commit, self.encoded, self.raw, self.key_path, "fixture password")
        self.assertFalse((self.out / assets.SIGNATURE).exists())


if __name__ == "__main__":
    unittest.main()
