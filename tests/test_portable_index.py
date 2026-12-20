import io
import json
from pathlib import Path
import sys
import tempfile
import os
import unittest
from unittest.mock import patch
import zipfile

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
import portable_index as index
import update_manager


class PortableIndexTest(unittest.TestCase):
    def setUp(self):
        self.profile = tempfile.TemporaryDirectory()
        self.env = patch.dict(os.environ, {"LOCALAPPDATA": self.profile.name, "XDG_DATA_HOME": self.profile.name})
        self.env.start()
        self.addCleanup(self.env.stop)
        self.addCleanup(self.profile.cleanup)
    def test_older_github_release_never_downloads_or_offers_update(self):
        release = {"tag_name": "v0.27.5", "assets": [
            {"name": "TokieEditor-Windows.zip",
             "browser_download_url": update_manager.RELEASE_PREFIX + "v0.27.5/TokieEditor-Windows.zip",
             "size": 1234, "digest": "sha256:" + "a" * 64}]}
        manager = update_manager.UpdateManager(".")
        with patch("update_releases.trusted_open", return_value=io.BytesIO(json.dumps(release).encode())) as fetch, \
                patch.object(update_manager, "read_remote_index") as read_index:
            manager._check_worker()
        self.assertFalse(manager.status()["available"])
        self.assertIsNone(manager.manifest)
        self.assertEqual(fetch.call_count, 1)
        read_index.assert_not_called()

    def test_release_needs_only_zip_and_github_digest(self):
        url = update_manager.RELEASE_PREFIX + "v9.0.0/TokieEditor-Windows.zip"
        release = {"tag_name": "v9.0.0", "assets": [
            {"name": "TokieEditor-Windows.zip", "browser_download_url": url,
             "size": 1234, "digest": "sha256:" + "a" * 64}]}
        with patch("update_releases.trusted_open", return_value=io.BytesIO(json.dumps(release).encode())), \
                patch.object(update_manager, "read_remote_index", return_value=[{"path": "example"}]):
            manifest = update_manager.UpdateManager(".")._manifest()
        self.assertEqual(manifest["platforms"]["windows-x64"]["url"], url)
        self.assertEqual(manifest["platforms"]["windows-x64"]["entries"], [{"path": "example"}])
        release["assets"][0]["digest"] = None
        with patch("update_releases.trusted_open", return_value=io.BytesIO(json.dumps(release).encode())):
            with self.assertRaises(RuntimeError):
                update_manager.UpdateManager(".")._manifest()

    def test_single_zip_index_can_be_read_with_ranges(self):
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / "app.zip"
            with zipfile.ZipFile(path, "w", zipfile.ZIP_DEFLATED) as archive:
                archive.writestr("TokieEditor/TokieEditor.exe", b"example")
            index.append_index(path, "0.67.2")
            blob = path.read_bytes()
            def fetch(request, **kwargs):
                start, end = map(int, request.get_header("Range").removeprefix("bytes=").split("-"))
                response = io.BytesIO(blob[start:end + 1])
                response.status = 206
                response.headers = {"Content-Range": f"bytes {start}-{end}/{len(blob)}"}
                return response
            with patch.object(index.urllib.request, "urlopen", side_effect=fetch):
                entries = index.read_remote_index("https://example.test/app.zip", len(blob), "0.67.2")
                self.assertEqual(entries[0]["path"], "TokieEditor/TokieEditor.exe")
                with self.assertRaises(ValueError):
                    index.read_remote_index("https://example.test/app.zip", len(blob), "0.67.1")
            with zipfile.ZipFile(path) as archive:
                self.assertEqual(json.loads(archive.read(index.INDEX))["version"], "0.67.2")
