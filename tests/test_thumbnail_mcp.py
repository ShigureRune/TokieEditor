import json
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest

SCRIPT = Path(__file__).resolve().parents[1] / "scripts" / "thumbnail_mcp.py"


class ThumbnailMcpTests(unittest.TestCase):
    def test_protocol_and_copy(self):
        with tempfile.TemporaryDirectory() as td:
            source, output = Path(td) / "source.tkie", Path(td) / "copy.tkie"
            scene = {"schema": "tokie-project/1", "layerCount": 4, "position": 0,
                     "assets": [], "items": [{"id": 1, "kind": "text", "text": "old", "layer": 0}]}
            original = dict(scene, thumbnailDocument=scene)
            source.write_text(json.dumps(original), encoding="utf8")
            messages = [
                {"jsonrpc": "2.0", "id": 1, "method": "initialize", "params": {"protocolVersion": "2024-11-05"}},
                {"jsonrpc": "2.0", "id": 2, "method": "tools/list"},
                {"jsonrpc": "2.0", "id": 3, "method": "tools/call", "params": {
                    "name": "thumbnail_edit_copy", "arguments": {"path": str(source), "output": str(output),
                    "operations": [{"id": 1, "text": "new"}, {"addText": "title"}]}}},
                {"jsonrpc": "2.0", "id": 4, "method": "tools/call", "params": {
                    "name": "thumbnail_edit_copy", "arguments": {"path": str(source), "output": str(output),
                    "operations": [{"id": 1, "text": "overwrite"}]}}},
            ]
            run = subprocess.run([sys.executable, str(SCRIPT)], input="\n".join(map(json.dumps, messages)) + "\n",
                                 capture_output=True, text=True, check=True)
            results = [json.loads(line)["result"] for line in run.stdout.splitlines()]
            self.assertEqual({t["name"] for t in results[1]["tools"]}, {"tokie_preview_json", "tokie_apply_json", "tokie_run_command", "tokie_seek", "tokie_history", "tokie_preview_edit", "tokie_apply_edit", "tokie_get_frame", "tokie_get_project", "tokie_get_items", "tokie_status", "thumbnail_inspect", "thumbnail_edit_copy", "thumbnail_create_variant", "thumbnail_live_status", "thumbnail_live_edit", "thumbnail_live_resample"})
            self.assertTrue(results[3]["isError"])
            saved = json.loads(output.read_text(encoding="utf8"))
            self.assertEqual(saved["items"][0]["text"], "old")
            self.assertEqual(saved["thumbnailDocument"]["items"][0]["text"], "new")
            self.assertEqual(len(saved["thumbnailDocument"]["items"]), 2)
            self.assertEqual(json.loads(source.read_text(encoding="utf8")), original)

    def test_stdio_utf8_paths_and_text(self):
        with tempfile.TemporaryDirectory() as td:
            source, output = Path(td) / "素材.tkie", Path(td) / "複製.tkie"
            scene = {"schema":"tokie-project/1","items":[],"assets":[]}
            source.write_text(json.dumps(dict(scene, thumbnailDocument=scene)), encoding="utf8")
            req = {"jsonrpc":"2.0","id":1,"method":"tools/call","params":{
                "name":"thumbnail_create_variant","arguments":{"path":str(source),"output":str(output),"name":"日本語"}}}
            import os
            worker = os.environ.get("TOKIE_MCP_TEST_WORKER")
            command = [worker, "--mcp"] if worker else [sys.executable, "-B", str(SCRIPT)]
            run = subprocess.run(command, input=(json.dumps(req,ensure_ascii=False)+"\n").encode("utf8"),
                                 capture_output=True, check=True)
            result = json.loads(run.stdout)["result"]
            self.assertFalse(result.get("isError"), result)
            self.assertEqual(json.loads(output.read_text(encoding="utf8"))["thumbnailVariants"][0]["name"], "日本語")
