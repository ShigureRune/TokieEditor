import json
import io
from pathlib import Path
import tempfile
import unittest
import sys
from unittest.mock import Mock, patch
import zipfile

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
import desktop_update as desktop
import update_manager as updates
import write_update_manifest as manifests


class DesktopUpdateTest(unittest.TestCase):
    def test_directory_switch_retries_only_transient_windows_errors(self):
        error = PermissionError("sharing violation")
        error.winerror = 5
        source, destination = Mock(), Mock()
        destination.exists.return_value = False
        source.rename.side_effect = [error, None]
        with patch.object(desktop.os, "name", "nt"), patch.object(desktop.time, "sleep") as sleep:
            desktop.rename_update_directory(source, destination)
        self.assertEqual(source.rename.call_count, 2)
        sleep.assert_called_once()
        source.rename.reset_mock()
        source.rename.side_effect = error
        destination.exists.return_value = True
        with patch.object(desktop.os, "name", "nt"), self.assertRaises(PermissionError):
            desktop.rename_update_directory(source, destination)
        source.rename.assert_called_once()

    def test_delta_reuses_files_and_verifies_downloads(self):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            archive = root / "TokieEditor-Windows.zip"
            marker = json.dumps({"format": "onedir-v1", "version": "0.67.0"}).encode()
            with zipfile.ZipFile(archive, "w", zipfile.ZIP_DEFLATED) as z:
                z.writestr("TokieEditor/" + desktop.MARKER, marker)
                z.writestr("TokieEditor/TokieEditor.exe", b"new executable")
                z.writestr("TokieEditor/_internal/runtime", b"unchanged")
            with patch.object(manifests, "ROOT", root), patch.object(manifests, "write_build_info", return_value="a" * 64):
                manifests.write_manifest("0.67.0", archive, None, root / "manifest.json")
            core = json.loads((root / "manifest.json").read_text())["platforms"]["windows-x64"]
            installed = root / "installed"
            (installed / "_internal").mkdir(parents=True)
            (installed / "_internal/runtime").write_bytes(b"unchanged")
            requests = []
            def fetch(request, **kwargs):
                start, end = map(int, request.get_header("Range").removeprefix("bytes=").split("-"))
                requests.append((start, end))
                response = io.BytesIO(archive.read_bytes()[start:end + 1])
                response.status = 206
                response.headers = {"Content-Range": f"bytes {start}-{end}/{archive.stat().st_size}"}
                return response
            with patch.object(desktop.urllib.request, "urlopen", side_effect=fetch):
                staged = desktop.stage_portable_delta(core, installed, root / "stage", "0.67.0")
            self.assertEqual((staged / "_internal/runtime").read_bytes(), b"unchanged")
            self.assertEqual((staged / "TokieEditor.exe").read_bytes(), b"new executable")
            def no_ranges(request, **kwargs):
                raise desktop.urllib.error.HTTPError(request.full_url, 416, "Range unsupported", {}, None)
            with self.assertRaises(desktop.RangeUnavailable):
                desktop.stage_portable_delta(core, installed, root / "no-range", "0.67.0", no_ranges)
            self.assertEqual(len(requests), 2)
            core["entries"][1]["sha256"] = "0" * 64
            with patch.object(desktop.urllib.request, "urlopen", side_effect=fetch), self.assertRaises(ValueError):
                desktop.stage_portable_delta(core, installed, root / "bad", "0.67.0")

    def test_versions_are_numeric_and_downgrades_blocked(self):
        self.assertLess(desktop.version_tuple("0.27.5"), desktop.version_tuple("0.66.0"))
        self.assertGreater(desktop.version_tuple("0.100.0"), desktop.version_tuple("0.67.0"))
        for value in ("v1.2.3", "../1.2.3", "", None):
            with self.assertRaises(ValueError):
                desktop.version_tuple(value)
        with tempfile.TemporaryDirectory() as folder:
            manager = updates.UpdateManager(folder)
            with patch.object(manager, "_manifest", return_value={"version": "0.27.5"}):
                manager._check_worker()
            self.assertFalse(manager.status()["available"])
            self.assertIsNone(manager.manifest)
            manager._apply_worker({"version": "0.27.5"})
            self.assertEqual(manager.status()["phase"], "error")

    def test_extract_requires_marker_and_rejects_traversal(self):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            archive = root / "app.zip"
            with zipfile.ZipFile(archive, "w") as z:
                z.writestr("TokieEditor/../escape", "bad")
            with self.assertRaises(ValueError):
                desktop.extract_portable(archive, root / "out", "0.67.0")
            with zipfile.ZipFile(archive, "w") as z:
                z.writestr("TokieEditor/" + desktop.MARKER, json.dumps({"format": "onedir-v1", "version": "0.67.0"}))
                z.writestr("TokieEditor/TokieEditor.exe", "exe")
                z.writestr("TokieEditor/_internal/test", "runtime")
            self.assertTrue(desktop.extract_portable(archive, root / "out2", "0.67.0").is_dir())
            with self.assertRaises(ValueError):
                desktop.extract_portable(archive, root / "out3", "0.68.0")

    def test_failed_startup_restores_original_folder(self):
        with tempfile.TemporaryDirectory() as folder:
            base = Path(folder)
            app, staged = base / "installed", base / "staged"
            for path, version in ((app, "0.66.0"), (staged, "0.67.0")):
                path.mkdir()
                (path / desktop.MARKER).write_text(json.dumps({"format": "onedir-v1", "version": version}), encoding="utf-8")
                (path / "TokieEditor.exe").write_text(version, encoding="utf-8")
            plan = base / "plan.json"
            plan.write_text(json.dumps({"root": str(app), "staged": str(staged), "data": str(base / "data"),
                                        "version": "0.67.0", "parent": 123, "token": "test"}), encoding="utf-8")
            with patch.object(desktop, "wait_for_parent"), patch.object(desktop.subprocess, "Popen") as launch, \
                    patch.object(desktop.logging, "basicConfig"), patch.object(desktop.logging, "exception"):
                launch.return_value.poll.return_value = 1
                with self.assertRaises(RuntimeError):
                    desktop.run_helper(plan)
            self.assertEqual((app / "TokieEditor.exe").read_text(encoding="utf-8"), "0.66.0")
            self.assertEqual(launch.call_count, 2)
