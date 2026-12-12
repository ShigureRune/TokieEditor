"""Windows-only releases do not require a Linux archive."""
import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch
from scripts import write_update_manifest as manifest


class WriteUpdateManifestTest(unittest.TestCase):
    def test_windows_only_and_optional_legacy_linux(self):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            windows = root / "TokieEditor-Windows.zip"
            windows.write_bytes(b"windows fixture")
            linux = root / "TokieEditor-Linux.zip"
            output = root / "update-manifest.json"
            with patch.object(manifest, "ROOT", root), patch.object(manifest, "write_build_info", return_value="a" * 64):
                manifest.write_manifest("v1.2.3", windows, None, output)
                data = json.loads(output.read_text(encoding="utf-8"))
                self.assertEqual(set(data["platforms"]), {"windows-x64"})
                self.assertEqual(data["platforms"]["windows-x64"]["sha256"], manifest.sha256(windows))
                self.assertEqual(data["version"], "1.2.3")
                linux.write_bytes(b"legacy linux fixture")
                manifest.write_manifest("v1.2.3", windows, linux, output)
                self.assertEqual(set(json.loads(output.read_text(encoding="utf-8"))["platforms"]), {"windows-x64", "linux-x64"})
