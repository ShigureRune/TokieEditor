"""Chromium pixel checks for sequential particle-output chaining."""
import json
import os
import shutil
import sys
import unittest
from pathlib import Path
from urllib.parse import unquote

ROOT=Path(__file__).resolve().parent.parent
sys.path.insert(0,str(ROOT/"scripts"))
import render_browser


class ParticleChainBrowserTests(unittest.TestCase):
    def test_chain_inspector_applies_and_round_trips_in_project_snapshot(self):
        try:
            from playwright.sync_api import sync_playwright
        except ImportError:
            if os.environ.get("TOKIE_REQUIRE_BROWSER_TEST")=="1": self.fail("Playwright is required for particle-chain UI checks")
            self.skipTest("optional Playwright particle-chain UI integration")
        prefix="http://tokie.test/TokieEditor/"
        def route_static(route):
            if not route.request.url.startswith(prefix): route.abort(); return
            path=render_browser.local_static(unquote(route.request.url[len(prefix):].split("?",1)[0]))
            if path is None: route.abort(); return
            route.fulfill(path=str(path),headers={"Cache-Control":"no-store"})
        with sync_playwright() as pw:
            bundled=Path(pw.chromium.executable_path)
            executable=shutil.which("chromium") if not bundled.is_file() else None
            try: browser=pw.chromium.launch(headless=True,executable_path=executable,args=["--enable-unsafe-swiftshader"])
            except Exception as error:
                if os.environ.get("TOKIE_REQUIRE_BROWSER_TEST")=="1": raise
                self.skipTest(str(error))
            try:
                page=browser.new_page(viewport={"width":1024,"height":800},service_workers="block")
                page.route("**/*",route_static)
                page.goto(prefix,wait_until="load")
                page.locator("#tlEffects").click()
                page.locator("#effectEdit").click()
                page.locator('#effectsChoice option[value="particle:particleChain"]').wait_for()
                page.locator("#effectsChoice").select_option("particle:particleChain")
                page.locator("#effectsApply").click()
                page.locator("#particleType").evaluate("element=>{element.closest('details').open=true}")
                panel=page.locator("#particleChainStages")
                panel.locator(":scope > li").nth(3).get_by_role("button",name="削除").click()
                page.locator("#particleChainStageType").select_option("flame")
                page.locator("#particleChainStageAdd").click()
                panel.locator(":scope > li").nth(3).get_by_role("button",name="上へ").click()
                duration=panel.locator('[aria-label="破砕の時間（秒）"]')
                duration.fill("1.6")
                page.locator("#particleChainApply").click()
                status=page.locator("#particleStatus").inner_text()
                panel_visible=page.locator("#particleChainPanel").is_visible()
                stage_count=panel.locator(":scope > li").count()
                page.on("dialog",lambda dialog:dialog.accept("Particle Chain Test"))
                page.locator('.wsMenu[data-access="f"] summary').click()
                with page.expect_download() as download_info:
                    page.locator("#nativeSave").click()
                saved=json.loads(Path(download_info.value.path()).read_text(encoding="utf-8"))
                item=next(row for row in saved["items"] if row["kind"]=="particle")
                result={"panelVisible":panel_visible,"stageCount":stage_count,"appliedDuration":item["particle"]["stages"][0]["duration"],"savedStages":[stage["type"] for stage in item["particle"]["stages"]],"status":status}
                self.assertTrue(result["panelVisible"],result)
                self.assertEqual(result["stageCount"],4,result)
                self.assertEqual(result["appliedDuration"],1.6,result)
                self.assertEqual(result["savedStages"],["shatter3d","flame","flame","dissolveAsh"],result)
                self.assertEqual(result["status"],"適用しました。",result)
            finally:
                browser.close()

    def test_shards_feed_flame_then_ash_and_final_disappearance(self):
        try:
            from playwright.sync_api import sync_playwright
        except ImportError:
            if os.environ.get("TOKIE_REQUIRE_BROWSER_TEST")=="1": self.fail("Playwright is required for particle-chain pixel checks")
            self.skipTest("optional Playwright particle-chain integration")
        prefixes=("http://tokie.test/TokieEditor/","http://127.0.0.1:8765/")
        def route_static(route):
            prefix=next((value for value in prefixes if route.request.url.startswith(value)),None)
            if not prefix: route.abort(); return
            path=render_browser.local_static(unquote(route.request.url[len(prefix):].split("?",1)[0]))
            if path is None: route.abort(); return
            route.fulfill(path=str(path),headers={"Cache-Control":"no-store"})
        with sync_playwright() as pw:
            bundled=Path(pw.chromium.executable_path)
            executable=shutil.which("chromium") if not bundled.is_file() else None
            try: browser=pw.chromium.launch(headless=True,executable_path=executable,args=["--enable-unsafe-swiftshader"])
            except Exception as error:
                if os.environ.get("TOKIE_REQUIRE_BROWSER_TEST")=="1": raise
                self.skipTest(str(error))
            try:
                page=browser.new_page(viewport={"width":640,"height":480},service_workers="block")
                page.route("**/*",route_static)
                page.goto(prefixes[0],wait_until="load")
                result=page.evaluate("""()=>{
                    const p=EnvironmentParticles,base=p.defaultParticleChain();
                    const canvas=document.createElement('canvas');canvas.width=320;canvas.height=180;
                    const ctx=canvas.getContext('2d',{willReadFrequently:true});
                    function chain(seed){const stages=JSON.parse(JSON.stringify(base.stages));stages[0].settings.seed=seed;return p.normalize({type:p.particleChainType,stages});}
                    function frame(spec,time){p.draw(ctx,spec,time,canvas.width,canvas.height,p.particleChainRenderCount(spec));const pixels=ctx.getImageData(0,0,canvas.width,canvas.height).data;let count=0,sum=0,hash=2166136261;for(let i=0;i<pixels.length;i+=4){if(pixels[i+3]>12)count++;sum+=pixels[i+3];hash=Math.imul(hash^pixels[i+3],16777619)>>>0;}return {count,sum,hash};}
                    const spec=chain(41),shards=frame(spec,.8),fire=frame(spec,1.8),ash=frame(spec,2.8),fade=frame(spec,3.95),gone=frame(spec,4.3),otherSeed=frame(chain(42),1.8);
                    return {shards,fire,ash,fade,gone,otherSeed};
                }""")
                self.assertGreater(result["shards"]["count"],100)
                self.assertGreater(result["fire"]["count"],0)
                self.assertGreater(result["ash"]["count"],0)
                self.assertGreater(result["fade"]["count"],0)
                self.assertNotEqual(result["fire"]["hash"],result["otherSeed"]["hash"],"downstream fire must depend on the rendered shard input")
                self.assertEqual(result["gone"]["count"],0)
            finally:
                browser.close()


if __name__=="__main__":
    unittest.main()
