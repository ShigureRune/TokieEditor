import hashlib
import io
import json
import os
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import patch
import urllib.error
import zipfile
from types import SimpleNamespace

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
import create_update_bundle as bundle
import desktop_update as desktop
import fetch_previous_release as previous_release
from portable_index import append_index
from update_versions import version_tuple
from update_releases import ReleaseClient, trusted_url
from update_manager import UpdateManager
import update_manager as updates
import update_trust
from speech_bridge import validate_update_apply


class Response(io.BytesIO):
    def __init__(self, value, headers=None):
        super().__init__(json.dumps(value).encode())
        self.headers = headers or {}


class AutomaticUpdates(unittest.TestCase):
    def test_release_requires_pinned_key_and_valid_signature(self):
        import base64
        from Cryptodome.Signature import eddsa
        private = eddsa.import_private_key(bytes(range(32)))  # Test-only deterministic key
        public = base64.b64encode(private.public_key().export_key(format="raw")).decode()
        raw = b'{"schema":2,"version":"0.68.2"}'
        signature = base64.b64encode(eddsa.new(private, "rfc8032").sign(raw))
        client = ReleaseClient("unused")
        with patch.object(update_trust, "PUBLIC_KEY", ""):
            with self.assertRaisesRegex(ValueError, "公開鍵"):
                client.manifest({})
            with self.assertRaises(ValueError):
                update_trust.verify_signature(raw, signature)
        with patch.object(update_trust, "PUBLIC_KEY", public):
            update_trust.verify_signature(raw, signature)
            for payload, sig in ((raw + b" ", signature), (raw, b"invalid"), (raw, b"")):
                with self.assertRaises(ValueError):
                    update_trust.verify_signature(payload, sig)
            with patch.object(client, "asset", side_effect=ValueError("missing signature")):
                with self.assertRaises(ValueError):
                    client.manifest({})

    def test_release_manifest_rejects_missing_or_tampered_signature(self):
        import base64
        from Cryptodome.Signature import eddsa
        private = eddsa.import_private_key(bytes(range(32)))
        public = base64.b64encode(private.public_key().export_key(format="raw")).decode()
        package = {"size": 10, "sha256": "a" * 64}
        raw = json.dumps({"schema": 2, "version": "0.68.2", "package": package,
                          "entries": [{"path": "TokieEditor/TokieEditor.exe"}]}).encode()
        sig = base64.b64encode(eddsa.new(private, "rfc8032").sign(raw))
        client = ReleaseClient("unused")
        assets = {"TokieEditor-Update.json": raw, "TokieEditor-Update.sig": sig}
        def asset(_release, name, _limit):
            if name == "TokieEditor-Windows.zip":
                return dict(package)
            if name not in assets:
                raise ValueError("missing signature")
            return {"name": name}
        with patch.object(update_trust, "PUBLIC_KEY", public), patch.object(client, "asset", side_effect=asset), \
                patch.object(client, "bytes", side_effect=lambda item, limit: assets[item["name"]]):
            self.assertEqual(client.manifest({"tag_name": "v0.68.2"})["version"], "0.68.2")
            assets["TokieEditor-Update.json"] = raw + b" "
            with self.assertRaises(ValueError):
                client.manifest({"tag_name": "v0.68.2"})
            del assets["TokieEditor-Update.sig"]
            with self.assertRaises(ValueError):
                client.manifest({"tag_name": "v0.68.2"})

    def test_previous_release_without_delta_index_falls_back_to_full_package(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            legacy = root / "legacy.zip"
            portable = root / "portable.zip"
            with zipfile.ZipFile(legacy, "w") as archive:
                archive.writestr("TokieEditor.exe", b"legacy")
            with zipfile.ZipFile(portable, "w") as archive:
                archive.writestr("TokieEditor/.tokie-update-index.json", b"{}")
            self.assertFalse(previous_release.has_portable_update_index(legacy))
            self.assertTrue(previous_release.has_portable_update_index(portable))

    def test_semver_precedence_and_validation(self):
        versions = ["0.27.5", "0.66.0", "0.68.0-alpha", "0.68.0-alpha.2", "0.68.0-alpha.10", "0.68.0-rc.1", "0.68.0"]
        self.assertEqual(sorted(versions, key=version_tuple), versions)
        self.assertEqual(version_tuple("1.2.3+abc"), version_tuple("1.2.3+def"))
        for bad in ("01.2.3", "1.2.3-01", "1.2", "v1.2.3", "1.2.3/evil"):
            with self.assertRaises(ValueError):
                version_tuple(bad)

    def test_channels_and_drafts(self):
        rows = [{"tag_name": "v0.68.0", "prerelease": False}, {"tag_name": "v0.69.0-rc.1", "prerelease": True},
                {"tag_name": "v9.0.0", "draft": True}, {"tag_name": "v8.0.0-rc.1", "prerelease": False}]
        with tempfile.TemporaryDirectory() as tmp:
            c = ReleaseClient(Path(tmp) / "cache", opener=lambda req, **kw: Response(rows[0] if req.full_url.endswith("latest") else rows))
            self.assertEqual(c.release("stable")["tag_name"], "v0.68.0")
            self.assertEqual(c.release("preview")["tag_name"], "v0.69.0-rc.1")

    def test_etag_and_rate_limit_backoff(self):
        with tempfile.TemporaryDirectory() as tmp:
            now = [1000.0]
            calls = []
            def open_page(req, **kw):
                calls.append(req)
                if len(calls) == 1:
                    return Response({"tag_name": "v1.0.0"}, {"ETag": '"abc"'})
                if len(calls) == 2:
                    raise urllib.error.HTTPError(req.full_url, 304, "unchanged", {}, None)
                raise urllib.error.HTTPError(req.full_url, 429, "limited", {"Retry-After": "120"}, None)
            c = ReleaseClient(Path(tmp) / "cache", opener=open_page, clock=lambda: now[0])
            self.assertEqual(c.release("stable"), c.release("stable"))
            self.assertEqual(calls[1].get_header("If-none-match"), '"abc"')
            with self.assertRaises(urllib.error.HTTPError):
                c.release("stable")
            self.assertGreaterEqual(c.retry_at, 1120)
            with self.assertRaises(RuntimeError):
                c.release("stable")
            self.assertEqual(len(calls), 3)
            self.assertGreater(ReleaseClient(Path(tmp) / "cache", clock=lambda: now[0]).retry_at, now[0])

    def test_offline_and_untrusted_urls(self):
        with tempfile.TemporaryDirectory() as tmp:
            c = ReleaseClient(Path(tmp) / "cache", opener=lambda *a, **k: (_ for _ in ()).throw(OSError("offline")))
            with self.assertRaises(OSError):
                c.release("stable")
        for url in ("http://github.com/x", "https://github.com.evil.test/x", "https://user@github.com/x", "file:///tmp/a"):
            with self.assertRaises(ValueError):
                trusted_url(url)

    def test_bundle_skips_unchanged_removes_old_and_rejects_corruption(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            def make(name, version, files):
                path = root / name
                with zipfile.ZipFile(path, "w", zipfile.ZIP_DEFLATED) as z:
                    z.writestr("TokieEditor/.tokie-desktop.json", json.dumps({"format": "onedir-v1", "version": version}))
                    for key, value in files.items():
                        z.writestr("TokieEditor/" + key, value)
                append_index(path, version)
                return path
            old = make("old.zip", "0.66.0", {"TokieEditor.exe": b"old", "_internal/a": b"same", "_internal/obsolete": b"old"})
            new = make("new.zip", "0.68.0", {"TokieEditor.exe": b"new", "_internal/a": b"same"})
            bundle.create("0.68.0", new, root / "assets", old)
            manifest = json.loads((root / "assets/TokieEditor-Update.json").read_text())
            core = {**manifest["package"], "entries": manifest["entries"], "delta": {"baseVersion": "0.66.0"}}
            installed = root / "installed"
            (installed / "_internal").mkdir(parents=True)
            (installed / "_internal/a").write_bytes(b"same")
            staged = desktop.stage_delta_bundle(core, installed, root / "stage", "0.68.0", root / "assets/TokieEditor-Delta.zip")
            self.assertFalse((staged / "_internal/obsolete").exists())
            self.assertEqual((staged / "TokieEditor.exe").read_bytes(), b"new")
            (staged / "TokieEditor.exe").write_bytes(b"corrupt")
            with self.assertRaises(ValueError):
                desktop.verify_staged(staged, core)
            (installed / "_internal/a").write_bytes(b"damaged")
            with self.assertRaises(desktop.RangeUnavailable):
                desktop.stage_delta_bundle(core, installed, root / "stage2", "0.68.0", root / "assets/TokieEditor-Delta.zip")

    def test_bundle_without_compatible_base_contains_only_full_package(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            package = root / "package.zip"
            with zipfile.ZipFile(package, "w") as archive:
                archive.writestr("TokieEditor/.tokie-desktop.json", json.dumps({"format": "onedir-v1", "version": "0.68.1"}))
                archive.writestr("TokieEditor/TokieEditor.exe", b"executable")
            append_index(package, "0.68.1")
            output = root / "assets"
            bundle.create("0.68.1", package, output)
            manifest = json.loads((output / "TokieEditor-Update.json").read_text())
            sums = (output / "SHA256SUMS.txt").read_text(encoding="ascii")
            self.assertNotIn("delta", manifest)
            self.assertFalse((output / "TokieEditor-Delta.zip").exists())
            self.assertEqual([line.split("  ", 1)[1] for line in sums.splitlines()],
                             ["package.zip", "TokieEditor-Update.json"])

    def test_settings_and_downgrade(self):
        with tempfile.TemporaryDirectory() as tmp, patch.dict(os.environ, {"LOCALAPPDATA": tmp, "XDG_DATA_HOME": tmp}):
            m = UpdateManager(tmp)
            self.assertFalse(m.settings["autoDownload"])
            self.assertEqual(m.settings["intervalMinutes"], 60)
            m.save_settings({**m.settings, "channel": "preview"})
            self.assertEqual(UpdateManager(tmp).settings["channel"], "preview")
            with self.assertRaises(ValueError):
                m.save_settings({**m.settings, "intervalMinutes": 1})
            with patch.object(m, "_manifest", return_value={"version": "0.27.5"}):
                m._check_worker()
            self.assertFalse(m.status()["available"])

    def test_manifest_hash_and_path_rejection(self):
        data = b"test"
        c = ReleaseClient("unused", opener=lambda *a, **k: io.BytesIO(data))
        with self.assertRaises(ValueError):
            c.bytes({"url": "https://github.com/x", "size": len(data), "sha256": "0" * 64}, 100)
        entry = {"path": "TokieEditor/../evil", "size": 1, "compressedSize": 1, "offset": 0, "method": 0, "sha256": hashlib.sha256(b"a").hexdigest()}
        with self.assertRaises(ValueError):
            desktop.validate_inventory({"size": 10, "entries": [entry]})

    def test_user_folders_preserved_and_conflicts_rejected(self):
        with tempfile.TemporaryDirectory() as tmp:
            root, new = Path(tmp) / "old", Path(tmp) / "new"
            (root / "plugins").mkdir(parents=True)
            (root / "plugins/custom.json").write_text("user")
            (root / "my-project.tkie").write_text("project")
            (root / "custom-assets").mkdir()
            (root / "custom-assets/image.txt").write_text("asset")
            desktop.preserve_user_folders(root, new)
            self.assertEqual((new / "plugins/custom.json").read_text(), "user")
            self.assertEqual((new / "my-project.tkie").read_text(), "project")
            self.assertEqual((new / "custom-assets/image.txt").read_text(), "asset")
            (new / "plugins/custom.json").write_text("different")
            with self.assertRaises(ValueError):
                desktop.preserve_user_folders(root, new)

    def test_update_history_includes_transaction_results(self):
        with tempfile.TemporaryDirectory() as tmp, patch.dict(os.environ, {"LOCALAPPDATA": tmp, "XDG_DATA_HOME": tmp}):
            manager = UpdateManager(tmp)
            manager.record("scheduled", "0.68.0")
            desktop.record_update_result(manager.root.parent, "test-result", "rolled-back", "0.68.0")
            self.assertEqual([row["event"] for row in manager.display_history()], ["scheduled", "rolled-back"])

    def test_apply_requires_saved_idle_and_explicit_confirmation(self):
        safe = {"confirmed": True, "unsaved": False, "rendering": False}
        validate_update_apply(safe)
        for bad in ({}, {**safe, "unsaved": True}, {**safe, "rendering": True}, {**safe, "confirmed": 1}):
            with self.assertRaises(ValueError):
                validate_update_apply(bad)
        with self.assertRaises(RuntimeError):
            validate_update_apply(safe, SimpleNamespace(active=lambda: True))

    def test_signed_manifest_verification(self):
        import base64
        from Cryptodome.Signature import eddsa
        from update_trust import verify_signature
        private = eddsa.import_private_key(bytes(range(32)))
        key = base64.b64encode(private.public_key().export_key(format="raw")).decode()
        sig = base64.b64encode(eddsa.new(private, "rfc8032").sign(b"manifest"))
        with patch.object(update_trust, "PUBLIC_KEY", key):
            verify_signature(b"manifest", sig)
            with self.assertRaises(ValueError):
                verify_signature(b"changed", sig)
        with patch.object(update_trust, "PUBLIC_KEY", base64.b64encode(bytes(reversed(range(32)))).decode()):
            with self.assertRaises(ValueError):
                verify_signature(b"manifest", sig)

    def test_interrupted_full_download_leaves_no_prepared_installation(self):
        class Interrupted(io.BytesIO):
            def read(self, size=-1):
                if self.tell():
                    raise OSError("connection interrupted")
                return super().read(3)

        with tempfile.TemporaryDirectory() as tmp, patch.dict(os.environ, {"LOCALAPPDATA": tmp, "XDG_DATA_HOME": tmp}), \
                patch.object(updates, "sys", SimpleNamespace(frozen=True, platform="win32", executable=sys.executable)), \
                patch.object(updates, "platform_key", return_value="windows-x64"), \
                patch.object(updates, "stage_portable_delta", side_effect=desktop.RangeUnavailable), \
                patch.object(updates, "trusted_open", return_value=Interrupted(b"partial")):
            manager = UpdateManager(tmp)
            core = {"format": "onedir-v1", "url": "https://github.com/example", "size": 7, "sha256": hashlib.sha256(b"partial").hexdigest()}
            manager._apply_worker({"version": "999.0.0", "platforms": {"windows-x64": core}}, prepare_only=True)
            self.assertEqual(manager.status()["phase"], "error")
            self.assertIn("connection interrupted", manager.status()["error"])
            self.assertIsNone(manager.prepared)
            self.assertFalse(list(manager.root.glob("desktop-*")))
            self.assertFalse((manager.root / "prepared.json").exists())

    def test_full_package_fallback_is_verified_before_preparation(self):
        archive = io.BytesIO()
        with zipfile.ZipFile(archive, "w") as zipped:
            zipped.writestr("TokieEditor/.tokie-desktop.json", json.dumps({"format": "onedir-v1", "version": "999.0.0"}))
            zipped.writestr("TokieEditor/TokieEditor.exe", b"executable")
            zipped.writestr("TokieEditor/_internal/runtime", b"runtime")
        payload = archive.getvalue()
        core = {"format": "onedir-v1", "url": "https://github.com/example", "size": len(payload), "sha256": hashlib.sha256(payload).hexdigest()}
        with tempfile.TemporaryDirectory() as tmp, patch.dict(os.environ, {"LOCALAPPDATA": tmp, "XDG_DATA_HOME": tmp}), \
                patch.object(updates, "sys", SimpleNamespace(frozen=True, platform="win32", executable=sys.executable)), \
                patch.object(updates, "platform_key", return_value="windows-x64"), \
                patch.object(updates, "stage_portable_delta", side_effect=desktop.RangeUnavailable), \
                patch.object(updates, "trusted_open", side_effect=lambda *a, **kw: io.BytesIO(payload)):
            manager = UpdateManager(tmp)
            manager._apply_worker({"version": "999.0.0", "platforms": {"windows-x64": core}}, prepare_only=True)
            self.assertEqual(manager.status()["phase"], "ready")
            self.assertEqual((manager.prepared[0] / "TokieEditor.exe").read_bytes(), b"executable")
