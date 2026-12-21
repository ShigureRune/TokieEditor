import json
import os
from pathlib import Path
import socket
import subprocess
import sys
import tempfile
import threading
import time
import unittest
import urllib.error
import urllib.request
from unittest.mock import patch

from thumbnail_bridge import ThumbnailBridge
from thumbnail_mcp import live_call


class ThumbnailBridgeTests(unittest.TestCase):
    def test_authentication_and_expiration(self):
        disabled = ThumbnailBridge("")
        self.assertFalse(disabled.authorized("x" * 32))
        bridge = ThumbnailBridge("test-" * 8)
        self.assertFalse(bridge.authorized("wrong"))
        self.assertTrue(bridge.authorized("test-" * 8))
        with self.assertRaises(ValueError):
            bridge.handle({"action": "submit", "command": {"op": "unknown"}})
        with self.assertRaises(ValueError):
            bridge.handle({"action": "submit", "command": {"op": "status"}}, timeout=0)
        self.assertIsNone(bridge.handle({"action": "poll"})["request"])
        with self.assertRaises(ValueError):
            bridge.handle({"action": "complete", "id": "expired"})

    def test_http_mcp_roundtrip(self):
        with tempfile.TemporaryDirectory() as td:
            with socket.socket() as sock:
                sock.bind(("127.0.0.1", 0))
                port = sock.getsockname()[1]
            token = "test-local-bridge-" * 3
            env = dict(os.environ, TOKIE_PORT=str(port), TOKIE_THUMBNAIL_BRIDGE_TOKEN=token,
                       LOCALAPPDATA=td, APPDATA=td, HOME=td)
            script = Path(__file__).resolve().parents[1] / "scripts" / "speech_bridge.py"
            proc = subprocess.Popen([sys.executable, str(script), "--no-browser"], env=env,
                                    stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
            url = f"http://127.0.0.1:{port}/api/thumbnail-bridge"

            def post(body, key=token, origin=None):
                headers = {"Content-Type": "application/json"}
                if key is not None:
                    headers["X-Tokie-Thumbnail-Token"] = key
                if origin:
                    headers["Origin"] = origin
                request = urllib.request.Request(url, json.dumps(body).encode(), headers)
                with urllib.request.urlopen(request, timeout=2) as response:
                    return json.load(response)

            try:
                for _ in range(100):
                    try:
                        post({"action": "poll"}, key=None)
                    except urllib.error.HTTPError as exc:
                        self.assertEqual(exc.code, 403)
                        break
                    except (urllib.error.URLError, OSError):
                        if proc.poll() is not None:
                            self.fail("Local server exited")
                        time.sleep(.1)
                else:
                    self.fail("Local server did not start")
                with self.assertRaises(urllib.error.HTTPError) as exc:
                    post({"action": "poll"}, origin="https://example.org")
                self.assertEqual(exc.exception.code, 403)
                results = []
                def submit():
                    try:
                        results.append(live_call({"op": "status"}))
                    except Exception as error:
                        results.append(error)
                with patch.dict(os.environ, {"TOKIE_PORT": str(port), "TOKIE_THUMBNAIL_BRIDGE_TOKEN": token}):
                    thread = threading.Thread(target=submit)
                    thread.start()
                    for _ in range(100):
                        request = post({"action": "poll"})["request"]
                        if request:
                            break
                        time.sleep(.05)
                    else:
                        self.fail("MCP request did not arrive")
                    self.assertEqual(request["command"]["op"], "status")
                    post({"action": "complete", "id": request["id"], "result": {"active": True}})
                    thread.join(3)
                self.assertEqual(results, [{"active": True}])
            finally:
                proc.terminate()
                proc.wait(timeout=5)
