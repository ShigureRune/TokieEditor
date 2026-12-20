import sys
import tempfile
import threading
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import Mock, patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
from desktop_window import default_desktop, run_desktop


class FakeServer:
    def __init__(self):
        self.stopped = threading.Event()
        self.shutdown_count = 0

    def serve_forever(self):
        self.stopped.wait()

    def shutdown(self):
        self.shutdown_count += 1
        self.stopped.set()


class FakeEvent:
    def __init__(self):
        self.handlers = []

    def __iadd__(self, handler):
        self.handlers.append(handler)
        return self


def fake_window():
    window = Mock()
    window.events.loaded = FakeEvent()
    return window


class DesktopWindowTest(unittest.TestCase):
    def test_default_only_for_frozen_windows(self):
        self.assertTrue(default_desktop(True, "win32"))
        self.assertFalse(default_desktop(False, "win32"))
        self.assertFalse(default_desktop(True, "linux"))

    def test_close_shuts_down_server_and_keeps_profile(self):
        server = FakeServer()
        window = fake_window()
        fake = SimpleNamespace(settings={}, create_window=Mock(return_value=window),
                               start=Mock())
        with tempfile.TemporaryDirectory() as directory, patch.dict(sys.modules, {"webview": fake}), patch("desktop_window.profile_path", return_value=Path(directory)):
            run_desktop(server, "http://127.0.0.1:8765/")
        self.assertEqual(server.shutdown_count, 1)
        self.assertTrue(fake.settings["ALLOW_DOWNLOADS"])
        self.assertFalse(fake.start.call_args.kwargs["private_mode"])
        self.assertEqual(fake.start.call_args.kwargs["gui"], "edgechromium")
        window.destroy.assert_not_called()

    def test_server_stop_closes_window_for_update(self):
        server = FakeServer()
        window = fake_window()
        def start(callback, **kwargs):
            server.shutdown()
            callback()
        fake = SimpleNamespace(settings={}, create_window=Mock(return_value=window), start=start)
        with tempfile.TemporaryDirectory() as directory, patch.dict(sys.modules, {"webview": fake}), patch("desktop_window.profile_path", return_value=Path(directory)):
            run_desktop(server, "http://127.0.0.1:8765/")
        window.destroy.assert_called_once()

    def test_gui_failure_shuts_down_server(self):
        server = FakeServer()
        fake = SimpleNamespace(settings={}, create_window=Mock(return_value=fake_window()), start=Mock(side_effect=RuntimeError("GUI failed")))
        with tempfile.TemporaryDirectory() as directory, patch.dict(sys.modules, {"webview": fake}), patch("desktop_window.profile_path", return_value=Path(directory)):
            with self.assertRaisesRegex(RuntimeError, "GUI failed"):
                run_desktop(server, "http://127.0.0.1:8765/")
        self.assertEqual(server.shutdown_count, 1)
