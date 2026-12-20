import base64
import contextlib
import io
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
import provision_update_key as custody
from Cryptodome.PublicKey import ECC


class CustodyTest(unittest.TestCase):
    def test_encrypted_backup_and_registration_use_only_test_fixture(self):
        key = ECC.construct(curve="Ed25519", seed=bytes(range(32)))
        public = custody.public_bytes(key)
        password = "test-only-long-passphrase"
        encrypted = custody.encrypt_key(key, password)
        self.assertNotIn(key.seed, encrypted)
        custody.check_pair(ECC.import_key(encrypted, passphrase=password), public)
        with tempfile.TemporaryDirectory() as folder:
            vault = Path(folder)
            (vault / "tokie-ed25519.p8").write_bytes(encrypted)
            (vault / "tokie-ed25519.pub").write_bytes(base64.b64encode(public))
            with patch("builtins.input", return_value="REGISTER TOKIE SIGNING SECRET"), \
                    patch.object(custody.getpass, "getpass", return_value=password), \
                    patch.object(custody.subprocess, "run") as upload,                     contextlib.redirect_stdout(io.StringIO()):
                custody.register(vault, custody.fingerprint(public))
            args, kwargs = upload.call_args
            self.assertEqual(args[0], ["gh", "secret", "set", custody.SECRET, "--env",
                                       custody.ENVIRONMENT, "--repo", custody.REPO])
            self.assertEqual(kwargs["input"], base64.b64encode(key.seed))
            self.assertEqual(kwargs["stdout"], custody.subprocess.DEVNULL)

    def test_generation_uses_csprng_and_writes_only_encrypted_backup(self):
        key = ECC.construct(curve="Ed25519", seed=bytes(range(32)))
        with tempfile.TemporaryDirectory() as folder:
            vault = Path(folder)
            with patch("builtins.input", return_value="GENERATE TOKIE PRODUCTION KEY"),                     patch.object(custody.getpass, "getpass", return_value="test-only-long-passphrase"),                     patch.object(custody.ECC, "generate", return_value=key) as generate,                     patch.object(custody, "encrypt_key", return_value=b"encrypted fixture"),                     patch.object(custody.ECC, "import_key", return_value=key),                     contextlib.redirect_stdout(io.StringIO()):
                custody.generate(vault)
            generate.assert_called_once_with(curve="Ed25519", randfunc=custody.secrets.token_bytes)
            self.assertEqual((vault / "tokie-ed25519.p8").read_bytes(), b"encrypted fixture")
            self.assertEqual(base64.b64decode((vault / "tokie-ed25519.pub").read_bytes()), custody.public_bytes(key))
            self.assertEqual({p.name for p in vault.iterdir()}, {"tokie-ed25519.p8", "tokie-ed25519.pub"})

    def test_mismatch_and_cancel_do_not_generate_or_upload(self):
        with tempfile.TemporaryDirectory() as folder:
            vault = Path(folder)
            with patch("builtins.input", return_value="cancel"), patch.object(custody.ECC, "generate") as generate:
                with self.assertRaises(ValueError):
                    custody.generate(vault)
                generate.assert_not_called()
            (vault / "tokie-ed25519.pub").write_bytes(base64.b64encode(bytes(range(32))))
            with patch.object(custody.subprocess, "run") as upload:
                with self.assertRaises(ValueError):
                    custody.register(vault, "0" * 64)
                upload.assert_not_called()


if __name__ == "__main__":
    unittest.main()
