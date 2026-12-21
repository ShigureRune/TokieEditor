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
            self.assertEqual(len(results[1]["tools"]), 6)
            self.assertTrue(results[3]["isError"])
            saved = json.loads(output.read_text(encoding="utf8"))
            self.assertEqual(saved["items"][0]["text"], "old")
            self.assertEqual(saved["thumbnailDocument"]["items"][0]["text"], "new")
            self.assertEqual(len(saved["thumbnailDocument"]["items"]), 2)
            self.assertEqual(json.loads(source.read_text(encoding="utf8")), original)
