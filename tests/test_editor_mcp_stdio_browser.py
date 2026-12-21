"""Real MCP stdio → local HTTP bridge → Chromium editor integration."""
import concurrent.futures
from importlib.util import find_spec
import json
import os
from pathlib import Path
import secrets
import socket
import subprocess
import sys
import tempfile
import time
import unittest

from test_audio_patch_browser import browser_path

ROOT = Path(__file__).resolve().parents[1]


class EditorMcpStdioBrowserTests(unittest.TestCase):
    def test_stdio_to_editor(self):
        if not find_spec("playwright"):
            if os.environ.get("TOKIE_REQUIRE_BROWSER_TEST") == "1":
                self.fail("Playwright required")
            self.skipTest("Playwright unavailable")
        from playwright.sync_api import sync_playwright
        with tempfile.TemporaryDirectory() as temp:
            with socket.socket() as sock:
                sock.bind(("127.0.0.1", 0))
                port = sock.getsockname()[1]
            token = secrets.token_urlsafe(32)
            env = dict(os.environ, TOKIE_PORT=str(port), TOKIE_MCP_TOKEN=token,
                       LOCALAPPDATA=temp, APPDATA=temp)
            env.pop("TOKIE_THUMBNAIL_BRIDGE_TOKEN", None)
            editor = os.environ.get("TOKIE_MCP_TEST_EDITOR")
            editor_command = [editor, "--no-browser"] if editor else [sys.executable, "-B", str(ROOT / "scripts/speech_bridge.py"), "--no-browser"]
            server = subprocess.Popen(editor_command, env=env, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
            try:
                for _ in range(100):
                    if server.poll() is not None:
                        self.fail("Editor server exited")
                    try:
                        with socket.create_connection(("127.0.0.1", port), timeout=.2):
                            break
                    except OSError:
                        time.sleep(.1)
                else:
                    self.fail("Editor server did not start")
                with sync_playwright() as pw:
                    browser = pw.chromium.launch(headless=True, executable_path=browser_path())
                    try:
                        page = browser.new_page()
                        page.goto(f"http://127.0.0.1:{port}/")
                        page.locator(".wsMenu summary").filter(has_text="ツール").click()
                        page.get_by_role("button", name="本編MCP接続").click()
                        page.locator("dialog[open] input").fill(token)
                        page.locator("dialog[open] button").filter(has_text="接続").click()
                        requests = [
                            {"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2024-11-05"}},
                            {"jsonrpc":"2.0","method":"notifications/initialized"},
                            {"jsonrpc":"2.0","id":2,"method":"tools/list"},
                        ]
                        for ident, name, args in ((3,"tokie_status",{}), (4,"tokie_get_project",{}),
                                                   (5,"tokie_get_items",{}), (6,"tokie_seek",{"time":0}),
                                                   (7,"tokie_get_frame",{})):
                            requests.append({"jsonrpc":"2.0","id":ident,"method":"tools/call",
                                             "params":{"name":name,"arguments":args}})
                        light = [{"addLights":[{"start":0,"length":2,"layer":4,
                                  "light":{"lightType":"spot","props":{"intensity":220}}}]}]
                        for ident, name, args in ((8,"tokie_preview_json",{"commands":light}),
                                                   (9,"tokie_run_command",{"source":"/help set"}),
                                                   (10,"tokie_apply_json",{"commands":light}),
                                                   (11,"tokie_get_items",{"kind":"light"})):
                            requests.append({"jsonrpc":"2.0","id":ident,"method":"tools/call",
                                             "params":{"name":name,"arguments":args}})
                        payload = "".join(json.dumps(req) + "\n" for req in requests)
                        worker = os.environ.get("TOKIE_MCP_TEST_WORKER")
                        command = [worker, "--mcp"] if worker else [sys.executable, "-B", str(ROOT / "scripts/speech_bridge.py"), "--mcp"]
                        with concurrent.futures.ThreadPoolExecutor() as pool:
                            future = pool.submit(subprocess.run, command, input=payload, capture_output=True,
                                                 text=True, env=env, timeout=110, check=True)
                            for _ in range(1100):
                                if future.done(): break
                                dialog = page.locator("dialog[open]").filter(has_text="本編MCP")
                                if dialog.count():
                                    dialog.get_by_role("button",name="実行する").click()
                                page.wait_for_timeout(100)
                            run = future.result(timeout=5)
                        replies = {row["id"]:row["result"] for row in map(json.loads, run.stdout.splitlines())}
                        self.assertIn("tokie_get_frame", {t["name"] for t in replies[2]["tools"]})
                        for ident in range(3, 12):
                            self.assertFalse(replies[ident].get("isError"), replies[ident])
                        self.assertTrue(json.loads(replies[10]["content"][0]["text"])["applied"])
                        self.assertEqual(len(json.loads(replies[11]["content"][0]["text"])["items"]), 1)
                        self.assertEqual(replies[7]["content"][0]["mimeType"], "image/png")
                        import base64
                        self.assertTrue(base64.b64decode(replies[7]["content"][0]["data"]).startswith(b"\x89PNG\r\n\x1a\n"))
                    finally:
                        browser.close()
            finally:
                server.terminate()
                server.wait(timeout=10)
