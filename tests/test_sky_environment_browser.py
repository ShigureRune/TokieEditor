import os
import unittest
import urllib.request
from pathlib import Path
from importlib.util import find_spec

from test_screen_container_browser import project, render_browser
from test_audio_patch_browser import browser_path
from test_fixed_container_browser import MODULE_URL


class SkyEnvironmentBrowserTests(unittest.TestCase):
    def test_composite_sky_ui_and_fixed_frame(self):
        if not find_spec("playwright"):
            if os.environ.get("TOKIE_REQUIRE_BROWSER_TEST") == "1":
                self.fail("Playwright required")
            self.skipTest("optional Chromium integration")
        from playwright.sync_api import sync_playwright
        with sync_playwright() as pw:
            browser = pw.chromium.launch(headless=True, executable_path=browser_path())
            try:
                page = browser.new_page()
                errors = []
                bundle = None
                page.on("pageerror", lambda e: errors.append(str(e)))

                def serve(route):
                    if route.request.url == MODULE_URL and bundle is not None:
                        route.fulfill(body=bundle, content_type="application/javascript",
                                      headers={"Access-Control-Allow-Origin": "*"})
                        return
                    path = render_browser.local_static(route.request.url.split("127.0.0.1:8765/", 1)[-1].split("?")[0])
                    if not path:
                        route.abort()
                    elif path.name == "index.html":
                        html = path.read_text(encoding="utf8").replace(
                            "function setPresetMode(on){",
                            """globalThis.skyTest={
                            load:d=>{d.items=[{...d.items[1],kind:'light',light:TokieLights.createSky('environment',
                              {envSunEnabled:true,envMoonEnabled:true,envFogEnabled:true,envFogIntensity:150,envStarsEnabled:true,starMapMode:'procedural'})}];
                              d.assets=[];nativeInstall(nativeValidate(d));select(clips[0],true);},
                            rows:()=>sampleLightRows(clips).map(r=>TokieLights.skyType(r.item)),
                            fog:enabled=>{const c=clips[0];c.light=TokieLights.create('ambient',{...c.light.props,envFogEnabled:enabled});lightRefresh(c);show();},
                            add:()=>applyCodeText(JSON.stringify([{addSkies:[{start:0,length:1,layer:2,
                              sky:{skyType:'environment',props:{envFogEnabled:true,envMoonEnabled:true}}}]}]),false),
                            cloud:()=>applyCodeText(JSON.stringify([{addSkies:[{start:0,length:1,layer:4,
                              sky:{skyType:'cloud',props:{skyCloudWind:0,skyCloudSpeed:0}}}]}]),false),
                            capture:async()=>Array.from(new Uint8Array(await (await thumbnailCaptureFrame(0.25)).arrayBuffer())),
                            save:nativeSnapshot};
                            function setPresetMode(on){""")
                        route.fulfill(content_type="text/html", body=html)
                    else:
                        route.fulfill(path=str(path))

                page.route("**/*", serve)
                page.goto(render_browser.render_url())
                page.evaluate("d=>skyTest.load(d)", project())
                self.assertEqual(page.evaluate("()=>skyTest.rows()"), ["atmosphere", "sun", "moon", "fog", "stars"])
                self.assertTrue(page.locator("fieldset").filter(has_text="統合環境・霧").first.is_visible())
                with_fog = page.evaluate("()=>skyTest.capture()")
                page.evaluate("()=>skyTest.fog(false)")
                without_fog = page.evaluate("()=>skyTest.capture()")
                self.assertNotEqual(with_fog, without_fog)
                self.assertFalse(page.evaluate("()=>skyTest.save().items[0].light.props.envFogEnabled"))
                page.locator('[data-light-prop="envFogEnabled"]').check()
                self.assertTrue(page.evaluate("()=>skyTest.save().items[0].light.props.envFogEnabled"))
                self.assertTrue(page.evaluate("()=>skyTest.add()"))
                self.assertEqual(len(page.evaluate("()=>skyTest.save().items")), 2)
                self.assertTrue(page.evaluate("()=>skyTest.cloud()"))
                try:
                    bundle_path = os.environ.get("TOKIE_MEDIABUNNY_BUNDLE")
                    if bundle_path:
                        bundle = Path(bundle_path).read_bytes()
                    else:
                        with urllib.request.urlopen(MODULE_URL, timeout=20) as response:
                            bundle = response.read(8 * 1024 * 1024 + 1)
                except OSError as error:
                    if os.environ.get("TOKIE_REQUIRE_BROWSER_TEST") == "1":
                        raise
                    self.skipTest("Pinned encoder unavailable: " + str(error))
                self.assertLessEqual(len(bundle), 8 * 1024 * 1024)
                page.evaluate("""()=>{
                  document.getElementById("renderOpen").click();
                  const format=document.getElementById("renderFormat");format.value="webm";format.dispatchEvent(new Event("change"));
                  const audio=document.getElementById("renderWebAudio");audio.checked=false;audio.dispatchEvent(new Event("change"));
                  const rate=document.getElementById("renderFps");rate.value="1";rate.dispatchEvent(new Event("input"));
                }""")
                page.evaluate("()=>document.getElementById('renderStart').click()")
                page.wait_for_function("""()=>{
                  const link=document.getElementById("renderDownload"),status=document.getElementById("renderJobStatus").textContent;
                  return (!link.hidden&&link.href.startsWith("blob:"))||status.startsWith("フレーム確定描画停止:");
                }""", timeout=90000)
                self.assertTrue(page.locator("#renderJobStatus").inner_text().startswith("書き出し完了"),
                                page.locator("#renderJobStatus").inner_text())
                self.assertTrue(page.evaluate("""async()=>{
                  const b=await (await fetch(document.getElementById("renderDownload").href)).blob();
                  return b.type==="video/webm"&&b.size>100;
                }"""))
                self.assertFalse(errors)
            finally:
                browser.close()
