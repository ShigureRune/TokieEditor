"""Regression test for Windows portable build license collection."""
import importlib.util
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path


class WindowsLicenseMetadataTest(unittest.TestCase):
    @unittest.skipUnless(importlib.util.find_spec("packaging"), "packaging is required")
    def test_collects_normalized_distribution_name(self):
        script = Path(__file__).resolve().parents[1] / "scripts/windows/collect-license-metadata.py"
        with tempfile.TemporaryDirectory() as folder:
            subprocess.run(
                [sys.executable, str(script), "--output", folder, "Packaging"],
                check=True, capture_output=True, text=True,
            )
            inventory = (Path(folder) / "PYTHON_DEPENDENCIES.txt").read_text(encoding="utf-8")
            self.assertIn("packaging ", inventory.lower())
