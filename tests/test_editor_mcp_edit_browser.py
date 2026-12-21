"""Exercise the main editor's actual JSON planner and confirmation dialog."""
import os
import unittest
from importlib.util import find_spec
from urllib.parse import urlsplit
from test_audio_patch_browser import browser_path
from test_screen_container_browser import render_browser


class EditorMcpEditBrowserTests(unittest.TestCase):
    def test_confirmed_edit_and_undo(self):
        if not find_spec("playwright"):
            if os.environ.get("TOKIE_REQUIRE_BROWSER_TEST") == "1":
                self.fail("Playwright required")
            self.skipTest("Playwright unavailable")
        from playwright.sync_api import sync_playwright
        queue, results, dialogs = [], [], []

        def serve(route):
            url = urlsplit(route.request.url)
            if url.path == "/api/editor-bridge":
                msg = route.request.post_data_json
                action = msg["action"]
                if action == "poll":
                    reply = {"request":queue.pop(0) if queue else None}
                elif action == "ready":
                    reply = {"ok":True}
                elif action == "complete":
                    results.append(msg["result"])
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
                import json
                page.evaluate('document.getElementById("codeOpen").click()')
                page.locator("#codeEditor").fill(json.dumps([{"addSrt":{"layer":2,"content":"1\n00:00:00,000 --> 00:00:02,500\nold"}}]))
                page.once("dialog", lambda d: d.accept())
                page.locator("#codeApply").click()
                page.locator("#codeClose").click()
                def confirm(dialog):
                    dialogs.append(dialog.message)
                    if len(dialogs) == 1:
                        dialog.dismiss()
                    else:
                        dialog.accept()
                page.on("dialog", confirm)
                page.locator(".wsMenu summary").filter(has_text="ツール").click()
                page.get_by_role("button", name="本編MCP接続").click()
                page.locator("dialog[open] input").fill("test-" * 8)
                page.locator("dialog[open] button").filter(has_text="接続").click()
                queue.append({"id":"items","command":{"op":"items"}})
                for _ in range(100):
                    page.wait_for_timeout(100)
                    if results: break
                item_id = results.pop(0)["items"][0]["id"]
                commands = [{"match":{"id":item_id},"set":{"text":"new"}}]
                for op in ("preview_edit", "edit", "edit"):
                    queue.append({"id":"test","command":{"op":op,"commands":commands}})
                    count = len(results)
                    for _ in range(100):
                        page.wait_for_timeout(100)
                        if len(results) > count:
                            break
                    self.assertGreater(len(results), count)
                self.assertEqual(results[0]["changes"][0]["before"]["text"], "old")
                self.assertEqual(results[1], {"applied":False})
                self.assertTrue(results[2]["applied"])
                def request(command):
                    count = len(results)
                    queue.append({"id":"workflow","command":command})
                    for _ in range(100):
                        page.wait_for_timeout(100)
                        if len(results)>count: return results[-1]
                    self.fail("MCP request timed out")
                self.assertAlmostEqual(request({"op":"seek","time":1})["position"], 1)
                self.assertTrue(request({"op":"history","direction":"undo"})["applied"])
                self.assertEqual(request({"op":"preview_edit","commands":commands})["changes"][0]["before"]["text"], "old")
                self.assertTrue(request({"op":"history","direction":"redo"})["applied"])
                self.assertEqual(request({"op":"preview_edit","commands":commands})["changes"][0]["before"]["text"], "new")
                self.assertIn("error",request({"op":"seek","time":999}))
                self.assertEqual(item_id,request({"op":"command","source":"/get #"+str(item_id)})["output"]["data"]["id"])
                self.assertIn("lines",request({"op":"command","source":"/help set"})["output"]["data"])
                broad = [{"match":{"id":item_id},"set":{"props":{"bold":True}}}]
                self.assertIn("preview",request({"op":"preview_json","source":json.dumps(broad)}))
                def approve_request(command, accept):
                    count = len(results)
                    queue.append({"id":"approval","command":command})
                    for _ in range(100):
                        page.wait_for_timeout(100)
                        d = page.locator("dialog[open]").filter(has_text="本編MCP")
                        if d.count():
                            d.get_by_role("button",name="実行する" if accept else "キャンセル").click()
                            break
                    for _ in range(100):
                        page.wait_for_timeout(100)
                        if len(results)>count: return results[-1]
                    self.fail("Approval request timed out")
                self.assertEqual(approve_request({"op":"command","source":"/delete #"+str(item_id)},False), {"applied":False})
                self.assertTrue(approve_request({"op":"command","source":'/set #'+str(item_id)+' text "slash"'},True)["accepted"])
                self.assertTrue(approve_request({"op":"apply_json","source":json.dumps(broad)},True)["applied"])
                item=request({"op":"command","source":"/get #"+str(item_id)})["output"]["data"]
                self.assertEqual(item["text"],"slash")
                self.assertTrue(item["props"]["bold"])
                light = [{"addLights":[{"start":0,"length":2,"layer":4,
                           "light":{"lightType":"spot","props":{"intensity":220}}}]}]
                self.assertIn("preview",request({"op":"preview_json","source":json.dumps(light)}))
                self.assertTrue(approve_request({"op":"apply_json","source":json.dumps(light)},True)["applied"])
                light_id = request({"op":"items","kind":"light"})["items"][0]["id"]
                self.assertTrue(approve_request({"op":"command","source":"/light #"+str(light_id)+" intensity 150"},True)["accepted"])
                self.assertEqual(request({"op":"command","source":"/get #"+str(light_id)})["output"]["data"]["light"]["props"]["intensity"],150)
                self.assertIsInstance(request({"op":"command","source":"/plugin list"})["output"]["data"],list)
                self.assertIn("error",approve_request({"op":"apply_json","source":'[{"match":{"id":999999},"set":{"text":"bad"}}]'},True))
                self.assertEqual(request({"op":"command","source":"/get #"+str(item_id)})["output"]["data"]["text"],"slash")
            finally:
                browser.close()
