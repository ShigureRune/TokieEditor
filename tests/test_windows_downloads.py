import hashlib
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import Mock, patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
import windows_downloads as downloads


class DownloadPreparationTest(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        self.file = self.root / "desktop.dll"
        self.file.write_bytes(b"pinned")
        self.pins = {"desktop.dll": hashlib.sha256(b"pinned").hexdigest()}

    def test_unmarked_needs_no_consent(self):
        consent = Mock()
        with patch.object(downloads, "DESKTOP_ASSEMBLIES", self.pins), patch.object(downloads, "has_download_mark", return_value=False), patch.object(downloads, "remove_download_mark") as remove:
            downloads.prepare_desktop_assemblies(self.root, consent)
        consent.assert_not_called()
        remove.assert_not_called()

    def test_verified_marked_file_requires_consent(self):
        with patch.object(downloads, "DESKTOP_ASSEMBLIES", self.pins), patch.object(downloads, "has_download_mark", return_value=True), patch.object(downloads, "remove_download_mark") as remove:
            with self.assertRaisesRegex(RuntimeError, "中止"):
                downloads.prepare_desktop_assemblies(self.root, lambda: False)
            remove.assert_not_called()
            downloads.prepare_desktop_assemblies(self.root, lambda: True)
            remove.assert_called_once_with(self.file)

    def test_mismatch_never_removes_mark(self):
        self.file.write_bytes(b"tampered")
        consent = Mock(return_value=True)
        with patch.object(downloads, "DESKTOP_ASSEMBLIES", self.pins), patch.object(downloads, "has_download_mark", return_value=True), patch.object(downloads, "remove_download_mark") as remove:
            with self.assertRaisesRegex(RuntimeError, "検証"):
                downloads.prepare_desktop_assemblies(self.root, consent)
        consent.assert_not_called()
        remove.assert_not_called()

    def test_change_after_consent_is_rejected(self):
        def consent():
            self.file.write_bytes(b"changed")
            return True
        with patch.object(downloads, "DESKTOP_ASSEMBLIES", self.pins), patch.object(downloads, "has_download_mark", return_value=True), patch.object(downloads, "remove_download_mark") as remove:
            with self.assertRaisesRegex(RuntimeError, "変更"):
                downloads.prepare_desktop_assemblies(self.root, consent)
        remove.assert_not_called()

    @unittest.skipUnless(sys.platform == "win32", "Windows alternate data streams")
    def test_real_zone_stream(self):
        with open(str(self.file) + ":Zone.Identifier", "wb") as stream:
            stream.write(b"[ZoneTransfer]\r\nZoneId=3\r\n")
        with patch.object(downloads, "DESKTOP_ASSEMBLIES", self.pins):
            downloads.prepare_desktop_assemblies(self.root, lambda: True)
        self.assertFalse(downloads.has_download_mark(self.file))
        self.assertEqual(self.file.read_bytes(), b"pinned")
