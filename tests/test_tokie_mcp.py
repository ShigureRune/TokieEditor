import io
import json
import os
import sys
import tempfile
import threading
import time
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "scripts"))

import tokie_mcp_bridge as bridge_module
import tokie_mcp_server as server_module


class TokieMcpTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.token_path = Path(self.temp.name) / "config" / "mcp-token"
        self.env_patch = patch.dict(os.environ, {"TOKIE_MCP_TOKEN_PATH": str(self.token_path)})
        self.env_patch.start()
        self.bridge = bridge_module.TokieMcpBridge()

    def tearDown(self):
        self.bridge.close()
        self.env_patch.stop()
        self.temp.cleanup()

    def _round_trip(self, tool, arguments, blob_name=None, blob_data=None):
        session = self.bridge.register()
        self.bridge.heartbeat(session, focused=True, visible=True)
        if blob_name is not None:
            uploaded = self.bridge.store_blob(
                blob_name,
                "image/png",
                len(blob_data),
                io.BytesIO(blob_data),
            )
            arguments = {**arguments, "blobId": uploaded["blobId"]}
        result_box = []
        error_box = []

        def submit():
            try:
                result_box.append(self.bridge.submit(tool, arguments, timeout=3))
            except Exception as exc:
                error_box.append(exc)

        worker = threading.Thread(target=submit)
        worker.start()
        request = None
        deadline = time.monotonic() + 2
        while request is None and time.monotonic() < deadline:
            request = self.bridge.next_request(session, focused=True, visible=True)
            if request is None:
                time.sleep(0.01)
        self.assertIsNotNone(request, "MCP call was not queued for the Tokie page")
        if blob_name is not None:
            uploaded_blob = self.bridge.blob_for_session(session, arguments["blobId"])
            self.assertEqual(uploaded_blob["name"], "素材 sample.png")
            self.assertEqual(uploaded_blob["path"].read_bytes(), blob_data)
        self.bridge.complete(session, request["id"], {"accepted": True})
        worker.join(timeout=3)
        self.assertFalse(worker.is_alive(), "MCP call did not finish")
        self.assertEqual(error_box, [])
        if blob_name is not None:
            self.assertNotIn(arguments["blobId"], self.bridge.blobs)
        return request, result_box[0]

    def test_auth_token_is_stable_and_authorized(self):
        token = bridge_module.load_or_create_auth_token()
        self.assertEqual(bridge_module.load_or_create_auth_token(), token)
        self.assertTrue(self.bridge.authorized("Bearer " + token))
        self.assertFalse(self.bridge.authorized("Bearer " + token + "x"))

    def test_request_queue_round_trip(self):
        request, result = self._round_trip("tokie_status", {})
        self.assertEqual(request["tool"], "tokie_status")
        self.assertEqual(result, {"accepted": True})

    def test_encoded_japanese_media_name_and_one_time_blob(self):
        _, result = self._round_trip(
            "tokie_import_media",
            {"name": "素材 sample.png"},
            blob_name="%E7%B4%A0%E6%9D%90%20sample.png",
            blob_data=b"png-data",
        )
        self.assertEqual(result, {"accepted": True})

    def test_media_paths_are_limited_to_configured_directory(self):
        allowed = Path(self.temp.name) / "media"
        blocked = Path(self.temp.name) / "outside.png"
        allowed.mkdir()
        (allowed / "clip.png").write_bytes(b"png")
        blocked.write_bytes(b"png")
        with patch.dict(os.environ, {"TOKIE_MCP_MEDIA_DIRS": str(allowed)}):
            path, size = bridge_module.resolve_media_path(str(allowed / "clip.png"))
            self.assertEqual((path, size), (allowed / "clip.png", 3))
            with self.assertRaises(bridge_module.BridgeError):
                bridge_module.resolve_media_path(str(blocked))

    def test_tool_schema_and_utf8_stdio(self):
        initialize = server_module._dispatch({
            "jsonrpc": "2.0",
            "id": 1,
            "method": "initialize",
            "params": {"protocolVersion": "2025-06-18"},
        })
        self.assertEqual(initialize["result"]["serverInfo"]["name"], "tokie-editor")
        tools = server_module._dispatch({"jsonrpc": "2.0", "id": 2, "method": "tools/list"})
        self.assertEqual(len(tools["result"]["tools"]), 11)
        with self.assertRaises(bridge_module.BridgeError):
            server_module._validate_tool_arguments("tokie_get_item", {"id": True})

        class BinaryStream:
            def __init__(self, data=b""):
                self.buffer = io.BytesIO(data)

        stdin = BinaryStream(b'{"jsonrpc":"2.0","id":3,"method":"initialize"}\n')
        stdout = BinaryStream()
        with patch.object(server_module.sys, "stdin", stdin), patch.object(server_module.sys, "stdout", stdout):
            server_module.run_stdio()
        response = json.loads(stdout.buffer.getvalue().decode("utf-8"))
        self.assertIn("TokieEditor", response["result"]["instructions"])


if __name__ == "__main__":
    unittest.main()
