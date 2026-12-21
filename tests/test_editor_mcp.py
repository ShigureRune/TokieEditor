
import concurrent.futures
import sys
import time
import unittest
from pathlib import Path
from unittest.mock import patch
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
from thumbnail_bridge import ThumbnailBridge
import thumbnail_mcp

class EditorMcpTests(unittest.TestCase):
    def test_status_roundtrip_and_reject_edits(self):
        bridge = ThumbnailBridge("x"*32, operations=("status",))
        self.assertTrue(bridge.authorized("x"*32))
        self.assertFalse(bridge.authorized("y"*32))
        with self.assertRaises(ValueError):
            bridge.handle({"action":"submit","command":{"op":"apply"}})
        with concurrent.futures.ThreadPoolExecutor() as pool:
            pending = pool.submit(bridge.handle, {"action":"submit","command":{"op":"status"}}, 2)
            for _ in range(100):
                req = bridge.handle({"action":"poll"})["request"]
                if req: break
                time.sleep(.01)
            self.assertIsNotNone(req)
            bridge.handle({"action":"complete","id":req["id"],"result":{"editor":"main"}})
            self.assertEqual(pending.result()["result"], {"editor":"main"})

    def test_tool_dispatch(self):
        with patch.object(thumbnail_mcp, "live_call", return_value={"editor":"main"}) as call:
            self.assertEqual(thumbnail_mcp.call("tokie_status", {}), {"editor":"main"})
            call.assert_called_once_with({"op":"status"}, editor=True)
        with self.assertRaises(ValueError):
            thumbnail_mcp.call("tokie_status", {"unexpected":1})

    def test_http_editor_status(self):
        import json, os, socket, subprocess, tempfile, urllib.request, urllib.error
        with tempfile.TemporaryDirectory() as td:
            with socket.socket() as sock:
                sock.bind(("127.0.0.1", 0))
                port = sock.getsockname()[1]
            token = "editor-test-" * 4
            env = dict(os.environ, TOKIE_PORT=str(port), TOKIE_MCP_TOKEN=token,
                       LOCALAPPDATA=td, APPDATA=td, HOME=td)
            script = Path(__file__).resolve().parents[1] / "scripts/speech_bridge.py"
            proc = subprocess.Popen([sys.executable, str(script), "--no-browser"], env=env,
                                    stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
            def post(body, key=token):
                req = urllib.request.Request(f"http://127.0.0.1:{port}/api/editor-bridge",
                    json.dumps(body).encode(), {"Content-Type":"application/json", "X-Tokie-Editor-Token":key})
                with urllib.request.urlopen(req, timeout=3) as response:
                    return json.load(response)
            try:
                for _ in range(100):
                    try:
                        post({"action":"poll"}, "invalid")
                    except urllib.error.HTTPError as exc:
                        self.assertEqual(exc.code, 403)
                        break
                    except OSError:
                        if proc.poll() is not None: self.fail("Server exited")
                        time.sleep(.1)
                else: self.fail("Server did not start")
                with self.assertRaises(urllib.error.HTTPError) as exc:
                    post({"action":"submit","command":{"op":"apply"}})
                self.assertEqual(exc.exception.code, 400)
                with concurrent.futures.ThreadPoolExecutor() as pool:
                    with patch.dict(os.environ, {"TOKIE_PORT":str(port), "TOKIE_MCP_TOKEN":token}):
                        pending = pool.submit(thumbnail_mcp.call, "tokie_status", {})
                        for _ in range(100):
                            request = post({"action":"poll"})["request"]
                            if request: break
                            time.sleep(.02)
                        self.assertIsNotNone(request)
                        post({"action":"complete","id":request["id"],"result":{"editor":"main"}})
                        self.assertEqual(pending.result(), {"editor":"main"})
            finally:
                proc.terminate()
                proc.wait(timeout=5)

    def test_readonly_tool_arguments(self):
        with patch.object(thumbnail_mcp, "live_call", return_value={}) as call:
            thumbnail_mcp.call("tokie_get_project", {})
            call.assert_called_with({"op":"project"}, editor=True)
            thumbnail_mcp.call("tokie_get_items", {"offset":5,"limit":10,"kind":"light"})
            call.assert_called_with({"op":"items","offset":5,"limit":10,"kind":"light"}, editor=True)
        for args in ({"limit":51},{"offset":-1},{"kind":4},{"extra":True}):
            with self.assertRaises(ValueError):
                thumbnail_mcp.call("tokie_get_items", args)

    def test_frame_chunks_and_invalid_requests(self):
        import base64
        bridge = ThumbnailBridge("x"*32, operations=("frame", "status"))
        png = base64.b64encode(b"\x89PNG\r\n\x1a\n" + b"test").decode()
        with concurrent.futures.ThreadPoolExecutor() as pool:
            pending = pool.submit(bridge.handle, {"action":"submit","command":{"op":"frame"}})
            for _ in range(100):
                req = bridge.handle({"action":"poll"})["request"]
                if req: break
                time.sleep(.01)
            self.assertIsNotNone(req)
            ident = req["id"]
            with self.assertRaises(ValueError):
                bridge.handle({"action":"chunk","id":ident,"chunk":"!!!!"})
            bridge.handle({"action":"chunk","id":ident,"chunk":png[:8]})
            bridge.handle({"action":"chunk","id":ident,"chunk":png[8:]})
            bridge.handle({"action":"complete","id":ident,"result":{"image":True}})
            self.assertEqual(pending.result()["result"], {"png":png})

    def test_frame_tool_arguments_and_image_response(self):
        import io, json
        with patch.object(thumbnail_mcp, "live_call", return_value={"png":"abc"}) as call:
            thumbnail_mcp.call("tokie_get_frame", {"time":1.5})
            call.assert_called_once_with({"op":"frame","time":1.5}, editor=True)
            request = '{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"tokie_get_frame"}}\n'
            with patch.object(sys, "stdin", io.StringIO(request)), patch("sys.stdout", new_callable=io.StringIO) as out:
                thumbnail_mcp.main()
            content = json.loads(out.getvalue())["result"]["content"][0]
            self.assertEqual(content, {"type":"image","mimeType":"image/png","data":"abc"})
        for args in ({"time":-1}, {"time":float("nan")}, {"time":True}, {"extra":1}):
            with self.assertRaises(ValueError):
                thumbnail_mcp.call("tokie_get_frame", args)

    def test_edit_dispatch(self):
        commands = [{"match":{"id":1},"set":{"text":"new"}}]
        with patch.object(thumbnail_mcp, "live_call", return_value={}) as call:
            thumbnail_mcp.call("tokie_preview_edit", {"commands":commands})
            call.assert_called_with({"op":"preview_edit","commands":commands}, editor=True)
            thumbnail_mcp.call("tokie_apply_edit", {"commands":commands})
            call.assert_called_with({"op":"edit","commands":commands}, editor=True)
        for args in ({}, {"commands":[]}, {"commands":commands,"extra":1}):
            with self.assertRaises(ValueError):
                thumbnail_mcp.call("tokie_apply_edit", args)

    def test_navigation_dispatch(self):
        with patch.object(thumbnail_mcp, "live_call", return_value={}) as call:
            thumbnail_mcp.call("tokie_seek", {"time":1.25})
            call.assert_called_with({"op":"seek","time":1.25}, editor=True)
            thumbnail_mcp.call("tokie_history", {"direction":"undo"})
            call.assert_called_with({"op":"history","direction":"undo"}, editor=True)
        for name,args in (("tokie_seek", {"time":-1}), ("tokie_seek", {"time":float("inf")}),
                          ("tokie_seek", {"time":True}), ("tokie_history", {"direction":"all"})):
            with self.assertRaises(ValueError):
                thumbnail_mcp.call(name,args)

    def test_full_json_and_slash_dispatch(self):
        commands = [{"addLights":[{"lightType":"point"}]}]
        with patch.object(thumbnail_mcp, "live_call", return_value={}) as call:
            for tool,op in (("tokie_preview_json","preview_json"), ("tokie_apply_json","apply_json")):
                thumbnail_mcp.call(tool, {"commands":commands})
                call.assert_called_with({"op":op,"source":'[{"addLights":[{"lightType":"point"}]}]'}, editor=True)
            thumbnail_mcp.call("tokie_run_command", {"source":"/get #1"})
            call.assert_called_with({"op":"command","source":"/get #1"}, editor=True)
        for tool,args in (("tokie_apply_json", {"commands":[]}), ("tokie_run_command", {"source":"python x"})):
            with self.assertRaises(ValueError):
                thumbnail_mcp.call(tool,args)
