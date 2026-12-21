"""Chromium fixed-frame capture through the editor MCP bridge."""
import base64
import json
import os
import unittest
from importlib.util import find_spec
from urllib.parse import urlsplit

from test_audio_patch_browser import browser_path
from test_screen_container_browser import render_browser


class EditorMcpBrowserTests(unittest.TestCase):
    def test_png_capture(self):
        if not find_spec("playwright"):
            if os.environ.get("TOKIE_REQUIRE_BROWSER_TEST") == "1":
                self.fail("Playwright required")
            self.skipTest("Playwright unavailable")
        from playwright.sync_api import sync_playwright
        chunks, results = [], []
        sent = False

        def serve(route):
            nonlocal sent
            url = urlsplit(route.request.url)
            if url.path == "/api/editor-bridge":
                message = route.request.post_data_json
                action = message["action"]
                if action == "poll":
                    reply = {"request": None if sent else {"id":"test", "command":{"op":"frame","time":0}}}
                    sent = True
                elif action == "chunk":
                    chunks.append(message["chunk"])
                    reply = {"ok":True}
                elif action == "complete":
                    results.append(message["result"])
                    reply = {"ok":True}
                else:
                    route.abort()
                    return
                route.fulfill(json=reply)
                return
            path = render_browser.local_static(url.path)
            if path:
                route.fulfill(path=str(path))
            else:
                route.abort()

        with sync_playwright() as pw:
            browser = pw.chromium.launch(headless=True, executable_path=browser_path())
            try:
                page = browser.new_page()
                page.route("**/*", serve)
                page.goto(render_browser.render_url())
                page.locator(".wsMenu summary").filter(has_text="ツール").click()
                page.get_by_role("button", name="本編MCP接続").click()
                page.locator("dialog[open] input").fill("test-" * 8)
                page.locator("dialog[open] button").filter(has_text="接続").click()
                for _ in range(150):
                    page.wait_for_timeout(200)
                    if results:
                        break
                self.assertEqual(results, [{"image":True}])
                png = base64.b64decode("".join(chunks), validate=True)
                self.assertTrue(png.startswith(b"\x89PNG\r\n\x1a\n"))
                self.assertGreater(len(png), 100)
            finally:
                browser.close()
