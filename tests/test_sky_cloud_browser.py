import unittest
from importlib.util import find_spec

from test_audio_patch_browser import browser_path
from test_screen_container_browser import project, render_browser


@unittest.skipUnless(find_spec('playwright'), 'Playwright unavailable')
class SkyCloudBrowserTests(unittest.TestCase):
    def test_cloud_settings_persist_without_lighting(self):
        from playwright.sync_api import sync_playwright
        with sync_playwright() as pw:
            browser = pw.chromium.launch(headless=True, executable_path=browser_path())
            try:
                page = browser.new_page()
                errors = []
                page.on('pageerror', lambda e: errors.append(str(e)))

                def serve(route):
                    path = render_browser.local_static(route.request.url.split('127.0.0.1:8765/', 1)[-1].split('?')[0])
                    if not path:
                        route.abort()
                    elif path.name == 'index.html':
                        html = path.read_text(encoding='utf8').replace(
                            'function setPresetMode(on){',
                            "globalThis.cloudTest={load:d=>nativeInstall(nativeValidate(d)),save:nativeSnapshot,add:d=>applyCodeText(JSON.stringify(d),false),capture:async()=>Array.from(new Uint8Array(await (await thumbnailCaptureFrame(0.25)).arrayBuffer()))};\nfunction setPresetMode(on){")
                        route.fulfill(content_type='text/html', body=html)
                    else:
                        route.fulfill(path=str(path))

                page.route('**/*', serve)
                page.goto(render_browser.render_url())
                document = project()
                document['assets'] = []
                document['items'] = [document['items'][1]]
                page.evaluate('d=>cloudTest.load(d)', document)
                page.locator('#tlSky').click()
                page.locator('#skyChoice').select_option('cloud')
                page.locator('#skyApply').click()
                seed = page.locator('[data-light-prop="skyCloudSeed"]')
                self.assertTrue(seed.is_visible())
                density = page.locator('[data-light-prop="skyCloudDensity"]')
                density.fill('80')
                density.dispatch_event('change', {'bubbles': True})
                saved = page.evaluate('()=>cloudTest.save()')
                clouds = [i for i in saved['items'] if i.get('light', {}).get('props', {}).get('ambientMode') == 'cloud']
                self.assertEqual(len(clouds), 1)
                self.assertEqual(clouds[0]['light']['props']['skyCloudDensity'], 80)
                self.assertEqual(clouds[0]['light']['props']['intensity'], 0)
                before = page.evaluate('()=>cloudTest.capture()')
                self.assertTrue(page.evaluate("()=>cloudTest.add([{addSkies:[{start:0,length:1,layer:4,sky:{skyType:'temperature',props:{skyTemperature:-12.5}}}]}])"))
                temperatures = [i for i in page.evaluate('()=>cloudTest.save()')['items'] if i.get('light', {}).get('props', {}).get('ambientMode') == 'temperature']
                self.assertEqual(temperatures[0]['light']['props']['skyTemperature'], -12.5)
                self.assertEqual(before, page.evaluate('()=>cloudTest.capture()'))
                page.locator('#tlSky').click()
                page.locator('#skyChoice').select_option('temperature')
                page.locator('#skyApply').click()
                temperature = page.locator('[data-light-prop="skyTemperature"]')
                self.assertTrue(temperature.is_visible())
                temperature.fill('31.5')
                temperature.dispatch_event('change', {'bubbles': True})
                self.assertEqual(page.evaluate("()=>cloudTest.save().items.filter(i=>i.light?.props?.ambientMode==='temperature').at(-1).light.props.skyTemperature"), 31.5)
                self.assertFalse(errors)
            finally:
                browser.close()
