import unittest
import os
import shutil
import subprocess
import tempfile
from pathlib import Path
from importlib.util import find_spec

from test_audio_patch_browser import browser_path
from test_screen_container_browser import project, render_browser


@unittest.skipUnless(find_spec('playwright'), 'Playwright unavailable')
class SkyCloudBrowserTests(unittest.TestCase):
    def test_natural_distribution_fixed_export(self):
        if not all(shutil.which(tool) for tool in ('ffmpeg', 'ffprobe')):
            if os.environ.get('TOKIE_REQUIRE_BROWSER_TEST') == '1':
                self.fail('FFmpeg and ffprobe required')
            self.skipTest('FFmpeg and ffprobe required')
        doc = project()
        doc['assets'] = []
        doc['items'] = [dict(id=9, kind='light', text='clouds', name='clouds', asset=None,
            start=0, length=1, layer=4, worldId=1, offset=0, fadeIn=0, fadeOut=0,
            props={'visible': True}, animation={}, effects={}, light={'lightType': 'ambient',
            'props': {'ambientMode': 'cloud', 'skyCloudMode': 'field', 'skyCloudCount': 8,
                'skyCloudBase': 1000, 'skyCloudZ': -140000, 'skyCloudWidth': 40000,
                'skyCloudDepth': 30000, 'skyCloudThickness': 20000, 'skyCloudSpreadX': 240000,
                'skyCloudSpreadZ': 180000, 'skyCloudWind': 0}, 'keys': []})]
        with tempfile.TemporaryDirectory() as tmp:
            for ext in ('mp4', 'webm'):
                frames = []
                for mode, variation in (('classic', 0), ('natural', 0), ('natural', 95)):
                    doc['items'][0]['light']['props']['skyCloudDistribution'] = mode
                    doc['items'][0]['light']['props']['skyCloudShapeVariation'] = variation
                    output = Path(tmp) / (mode + str(variation) + '.' + ext)
                    render_browser.render(doc, Path(tmp), output, fps=1)
                    frames.append(subprocess.check_output(['ffmpeg', '-v', 'error', '-i', str(output),
                        '-map', '0:v:0', '-pix_fmt', 'rgb24', '-threads', '1', '-f', 'rawvideo', 'pipe:1']))
                self.assertEqual(len(frames[0]), len(frames[1]))
                self.assertGreater(sum(abs(a-b) for a,b in zip(frames[0], frames[1])), 10000, ext)
                self.assertGreater(sum(abs(a-b) for a,b in zip(frames[1], frames[2])), 10000, ext)

    def test_storm_fixed_export(self):
        if not all(shutil.which(tool) for tool in ('ffmpeg', 'ffprobe')):
            if os.environ.get('TOKIE_REQUIRE_BROWSER_TEST') == '1':
                self.fail('FFmpeg and ffprobe required')
            self.skipTest('FFmpeg and ffprobe required')
        doc = project()
        doc['assets'] = []
        doc['items'] = [dict(id=9, kind='light', text='storm', name='storm', asset=None,
            start=0, length=1, layer=4, worldId=1, offset=0, fadeIn=0, fadeOut=0,
            props={'visible': True}, animation={}, effects={}, light={'lightType': 'ambient',
            'props': {'ambientMode': 'cloud', 'skyCloudMode': 'single', 'skyCloudStorm': True,
                'skyCloudStormLightning': True, 'skyCloudStormInterval': 1,
                'skyCloudStormRain': 90, 'skyCloudBase': 500, 'skyCloudZ': -3000,
                'skyCloudWidth': 2600, 'skyCloudDepth': 2200, 'skyCloudThickness': 1800,
                'skyCloudWind': 0, 'skyCloudSeed': 42}, 'keys': []})]
        with tempfile.TemporaryDirectory() as tmp:
            for ext in ('mp4', 'webm'):
                frames = []
                for enabled in (False, True):
                    doc['items'][0]['light']['props']['skyCloudStormLightning'] = enabled
                    output = Path(tmp) / (str(enabled) + '.' + ext)
                    render_browser.render(doc, Path(tmp), output, fps=8)
                    frames.append(subprocess.check_output(['ffmpeg', '-v', 'error', '-i', str(output),
                        '-map', '0:v:0', '-pix_fmt', 'rgb24', '-threads', '1', '-f', 'rawvideo', 'pipe:1']))
                self.assertEqual(len(frames[0]), len(frames[1]))
                self.assertGreater(sum(abs(a-b) for a,b in zip(*frames)), 1000, ext)

    def test_cumulus_pc_fixed_export(self):
        if not all(shutil.which(tool) for tool in ('ffmpeg', 'ffprobe')):
            if os.environ.get('TOKIE_REQUIRE_BROWSER_TEST') == '1':
                self.fail('FFmpeg and ffprobe required')
            self.skipTest('FFmpeg and ffprobe required')
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            frames = []
            for density in (0, 80):
                doc = project()
                doc['assets'] = []
                doc['items'] = [doc['items'][1]]
                doc['items'][0]['props']['visible'] = False
                doc['items'].append(dict(id=9, kind='light', text='cloud', name='cloud', asset=None,
                    start=0, length=1, layer=4, offset=0, fadeIn=0, fadeOut=0,
                    props={'visible': True}, animation={}, effects={}, light={'lightType': 'ambient',
                    'props': {'ambientMode': 'cloud', 'intensity': 0, 'skyCloudDensity': density,
                              'skyCloudBase': 12000, 'skyCloudZ': -140000, 'skyCloudWind': 0}, 'keys': []}))
                output = root / f'cloud-{density}.webm'
                self.assertEqual(render_browser.render(doc, root, output, fps=1), output)
                frames.append(subprocess.check_output(['ffmpeg', '-v', 'error', '-i', str(output),
                    '-map', '0:v:0', '-pix_fmt', 'rgb24', '-threads', '1', '-f', 'rawvideo', 'pipe:1']))
            self.assertEqual(len(frames[0]), len(frames[1]))
            self.assertGreater(sum(abs(a-b) for a,b in zip(*frames)), 10000)

    def test_ground_cloud_shadow_fixed_export(self):
        if not all(shutil.which(tool) for tool in ('ffmpeg', 'ffprobe')):
            if os.environ.get('TOKIE_REQUIRE_BROWSER_TEST') == '1':
                self.fail('FFmpeg and ffprobe required')
            self.skipTest('FFmpeg and ffprobe required')
        from PIL import Image
        doc=project()
        doc['assets']=[dict(id=20,kind='image',name='ground.png',duration=1)]
        doc['items']=[
            dict(id=1,kind='image',text='ground',name='ground',asset=20,start=0,length=1,
                 layer=1,worldId=1,offset=0,fadeIn=0,fadeOut=0,animation={},effects={},
                 props=dict(visible=True,x=0,y=0,z=-3000,scale=1000,rotationX=60)),
            dict(id=10,kind='light',text='sun',name='sun',asset=None,start=0,length=1,
                 layer=5,worldId=1,offset=0,fadeIn=0,fadeOut=0,props={'visible':True},animation={},effects={},
                 light={'lightType':'directional','props':{'directionalMode':'sun','rotationX':0,'intensity':100},'keys':[]}),
            dict(id=11,kind='light',text='cloud',name='cloud',asset=None,start=0,length=1,
                 layer=6,worldId=1,offset=0,fadeIn=0,fadeOut=0,props={'visible':True},animation={},effects={},
                 light={'lightType':'ambient','props':{'ambientMode':'cloud','skyCloudMode':'single',
                 'skyCloudBase':1000,'skyCloudZ':-3000,'skyCloudWidth':3000,'skyCloudDepth':3000,
                 'skyCloudThickness':1500,'skyCloudWind':0},'keys':[]})]
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp)
            Image.new('RGB',(320,180),'white').save(root/'ground.png')
            for pbr in (False,True):
                if pbr:
                    doc['items'][0]['material']={'color':'#ffffff','receiveLight':True,'roughness':100}
                for ext in ('mp4','webm'):
                    frames=[]
                    for enabled in (False,True):
                        doc['items'][-1]['light']['props']['skyCloudGroundShadows']=enabled
                        output=root/(str(pbr)+str(enabled)+'.'+ext)
                        render_browser.render(doc,root,output,fps=1)
                        frames.append(subprocess.check_output(['ffmpeg','-v','error','-i',str(output),
                            '-map','0:v:0','-pix_fmt','rgb24','-threads','1','-f','rawvideo','pipe:1']))
                    self.assertEqual(len(frames[0]),len(frames[1]))
                    self.assertGreater(max(frames[0]),80,(pbr,ext))
                    self.assertGreater(max(frames[1]),20,(pbr,ext))
                    self.assertGreater(sum(abs(a-b) for a,b in zip(*frames)),10000, (pbr,ext))

    def test_cloud_shadow_in_fog_fixed_export(self):
        if not all(shutil.which(tool) for tool in ('ffmpeg', 'ffprobe')):
            if os.environ.get('TOKIE_REQUIRE_BROWSER_TEST') == '1':
                self.fail('FFmpeg and ffprobe required')
            self.skipTest('FFmpeg and ffprobe required')
        doc = project()
        doc['assets'] = []
        doc['items'] = [
            dict(id=10, kind='light', text='sun', name='sun', asset=None, start=0, length=1,
                 layer=5, worldId=1, offset=0, fadeIn=0, fadeOut=0, props={'visible': True},
                 animation={}, effects={}, light={'lightType':'directional',
                 'props':{'directionalMode':'sun','rotationX':0,'intensity':100},'keys':[]}),
            dict(id=11, kind='light', text='cloud', name='cloud', asset=None, start=0, length=1,
                 layer=6, worldId=1, offset=0, fadeIn=0, fadeOut=0, props={'visible': True},
                 animation={}, effects={}, light={'lightType':'ambient','props':{'ambientMode':'cloud',
                 'skyCloudMode':'single','skyCloudBase':1000,'skyCloudZ':-3000,
                 'skyCloudWidth':9000,'skyCloudDepth':9000,'skyCloudThickness':2000},'keys':[]}),
            dict(id=12, kind='particle', text='fog', name='fog', asset=None, start=0, length=1,
                 layer=3, worldId=1, offset=0, fadeIn=0, fadeOut=0, props={'visible':True},
                 animation={}, effects={}, particle={'type':'fog','fogVolume':1,'fogDensity':100,
                 'fogX':0,'fogY':0,'fogZ':-3000,'fogWidth':6000,'fogHeight':2000,'fogDepth':2000,
                 'fogNoise':0,'fogEdge':0,'fogQuality':1})]
        frames = []
        with tempfile.TemporaryDirectory() as tmp:
            for enabled in (0, 1):
                doc['items'][-1]['particle']['fogCloudShadows'] = enabled
                output = Path(tmp) / (str(enabled) + '.webm')
                render_browser.render(doc, Path(tmp), output, fps=1)
                frames.append(subprocess.check_output(['ffmpeg','-v','error','-i',str(output),
                    '-map','0:v:0','-pix_fmt','rgb24','-threads','1','-f','rawvideo','pipe:1']))
        self.assertGreater(sum(abs(a-b) for a,b in zip(*frames)), 1000)

    def test_cloud_interactions_in_fixed_exports(self):
        if not all(shutil.which(tool) for tool in ('ffmpeg', 'ffprobe')):
            if os.environ.get('TOKIE_REQUIRE_BROWSER_TEST') == '1':
                self.fail('FFmpeg and ffprobe required')
            self.skipTest('FFmpeg and ffprobe required')
        doc = project()
        doc['assets'] = []
        doc['items'] = [dict(id=9, kind='light', text='cloud', name='cloud', asset=None,
            start=0, length=1, layer=4, worldId=1, offset=0, fadeIn=0, fadeOut=0,
            props={'visible': True}, animation={}, effects={}, light={'lightType': 'ambient',
            'props': {'ambientMode': 'cloud', 'intensity': 0, 'skyCloudMode': 'field',
                      'skyCloudInteractions': True, 'skyCloudCount': 2, 'skyCloudSpreadX': 1000,
                      'skyCloudSpreadZ': 1000, 'skyCloudBase': 1000, 'skyCloudZ': -140000,
                      'skyCloudSpeed': 50, 'skyCloudWind': 0}, 'keys': []})]
        with tempfile.TemporaryDirectory() as tmp:
            for ext in ('mp4', 'webm'):
                output = Path(tmp) / ('interactions.' + ext)
                render_browser.render(doc, Path(tmp), output, fps=4)
                raw = subprocess.check_output(['ffmpeg', '-v', 'error', '-i', str(output),
                    '-map', '0:v:0', '-pix_fmt', 'rgb24', '-threads', '1', '-f', 'rawvideo', 'pipe:1'])
                size = doc['width'] * doc['height'] * 3
                self.assertEqual(len(raw), 4 * size)
                self.assertGreater(sum(abs(a-b) for a,b in zip(raw[:size], raw[-size:])), 10000)

    def test_cloud_lifetime_in_both_containers(self):
        if not all(shutil.which(tool) for tool in ('ffmpeg', 'ffprobe')):
            if os.environ.get('TOKIE_REQUIRE_BROWSER_TEST') == '1':
                self.fail('FFmpeg and ffprobe required')
            self.skipTest('FFmpeg and ffprobe required')
        doc = project()
        doc['assets'] = []
        doc['items'] = [dict(id=9, kind='light', text='cloud', name='cloud', asset=None,
            start=0, length=1, layer=4, offset=0, fadeIn=0, fadeOut=0,
            props={'visible': True}, animation={}, effects={}, light={'lightType': 'ambient',
            'props': {'ambientMode': 'cloud', 'intensity': 0, 'skyCloudMode': 'single',
                      'skyCloudBase': 1000, 'skyCloudZ': -140000, 'skyCloudLifetime': .75}, 'keys': []})]
        with tempfile.TemporaryDirectory() as tmp:
            for ext in ('mp4', 'webm'):
                output = Path(tmp) / ('life.' + ext)
                render_browser.render(doc, Path(tmp), output, fps=8)
                raw = subprocess.check_output(['ffmpeg', '-v', 'error', '-i', str(output),
                    '-map', '0:v:0', '-pix_fmt', 'rgb24', '-threads', '1', '-f', 'rawvideo', 'pipe:1'])
                size = doc['width'] * doc['height'] * 3
                self.assertEqual(len(raw), 8 * size)
                diff = [sum(abs(a-b) for a,b in zip(raw[:size],raw[i*size:(i+1)*size])) for i in range(8)]
                self.assertGreater(diff[3], 10000)
                self.assertLess(diff[-1], diff[3]*.1)

    def test_regenerating_clouds_show_new_generations_in_fixed_export(self):
        if not all(shutil.which(tool) for tool in ('ffmpeg', 'ffprobe')):
            if os.environ.get('TOKIE_REQUIRE_BROWSER_TEST') == '1':
                self.fail('FFmpeg and ffprobe required')
            self.skipTest('FFmpeg and ffprobe required')
        doc = project()
        doc['assets'] = []
        doc['items'] = [dict(id=9, kind='light', text='cloud', name='cloud', asset=None,
            start=0, length=2, layer=4, offset=0, fadeIn=0, fadeOut=0,
            props={'visible': True}, animation={}, effects={}, light={'lightType': 'ambient',
            'props': {'ambientMode': 'cloud', 'intensity': 0, 'skyCloudMode': 'single',
                      'skyCloudBase': 1000, 'skyCloudZ': -165000, 'skyCloudLifetime': .75,
                      'skyCloudRegenerate': True, 'skyCloudWind': 0}, 'keys': []})]
        with tempfile.TemporaryDirectory() as tmp:
            for ext in ('mp4', 'webm'):
                output = Path(tmp) / ('regenerate.' + ext)
                render_browser.render(doc, Path(tmp), output, fps=8)
                raw = subprocess.check_output(['ffmpeg', '-v', 'error', '-i', str(output),
                    '-map', '0:v:0', '-pix_fmt', 'rgb24', '-threads', '1', '-f', 'rawvideo', 'pipe:1'])
                size = doc['width'] * doc['height'] * 3
                self.assertEqual(len(raw), 16 * size)
                def frame(i):
                    return raw[size*i:size*(i+1)]
                for i in (3, 7, 11):
                    self.assertGreater(sum(abs(a-b) for a,b in zip(frame(0),frame(i))), 10000)
                self.assertGreater(sum(abs(a-b) for a,b in zip(frame(3),frame(7))), 10000)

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
                empty_sky = page.evaluate('()=>cloudTest.capture()')
                page.locator('#tlSky').click()
                page.locator('#skyChoice').select_option('cloud')
                page.locator('#skyApply').click()
                seed = page.locator('[data-light-prop="skyCloudSeed"]')
                self.assertTrue(seed.is_visible())
                self.assertTrue(empty_sky != page.evaluate('()=>cloudTest.capture()'), 'Cloud must appear in fixed-frame capture')
                density = page.locator('[data-light-prop="skyCloudDensity"]')
                lifetime = page.locator('[data-light-prop="skyCloudLifetime"]')
                self.assertTrue(lifetime.is_visible())
                self.assertEqual(float(lifetime.input_value()), 0)
                regenerate = page.locator('[data-light-prop="skyCloudRegenerate"]')
                self.assertTrue(regenerate.is_visible())
                self.assertFalse(regenerate.is_checked())
                self.assertFalse(page.locator('[data-light-prop="skyCloudInteractions"]').is_checked())
                distribution = page.locator('[data-light-prop="skyCloudDistribution"]')
                self.assertTrue(distribution.is_visible())
                self.assertEqual(distribution.input_value(), 'natural')
                shape = page.locator('[data-light-prop="skyCloudShapeVariation"]')
                self.assertTrue(shape.is_visible())
                shape.fill('90')
                shape.dispatch_event('change', {'bubbles': True})
                self.assertTrue(page.evaluate("()=>cloudTest.save().items.some(i=>i.light?.props?.skyCloudShapeVariation===90)"))
                distribution.select_option('classic')
                self.assertTrue(page.evaluate("()=>cloudTest.save().items.some(i=>i.light?.props?.skyCloudDistribution==='classic')"))
                distribution.select_option('natural')
                storm = page.locator('[data-light-prop="skyCloudStorm"]')
                self.assertTrue(storm.is_visible())
                self.assertFalse(storm.is_checked())
                storm.check()
                self.assertTrue(page.evaluate("()=>cloudTest.save().items.some(i=>i.light?.props?.skyCloudStorm)"))
                storm.uncheck()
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
                page.locator('#tlSky').click()
                page.locator('#skyChoice').select_option('atmosphere')
                page.locator('#skyApply').click()
                toggle = page.locator('[data-light-prop="skyCloudEnabled"]')
                self.assertTrue(toggle.is_visible())
                page.locator('[data-light-prop="skyCloudCount"]').fill('4')
                page.locator('[data-light-prop="skyCloudCount"]').dispatch_event('change', {'bubbles': True})
                without_clouds = page.evaluate('()=>cloudTest.capture()')
                toggle.check()
                self.assertTrue(page.evaluate("()=>cloudTest.save().items.some(i=>i.light?.props?.ambientMode==='atmosphere'&&i.light.props.skyCloudEnabled)"))
                self.assertNotEqual(without_clouds, page.evaluate('()=>cloudTest.capture()'))
                toggle.uncheck()
                self.assertEqual(without_clouds, page.evaluate('()=>cloudTest.capture()'))
                page.evaluate('d=>cloudTest.load(d)', document)
                self.assertTrue(page.evaluate("""()=>cloudTest.add([{addSkies:[{start:0,length:1,layer:4,
                    sky:{skyType:'cloud',props:{skyCloudMode:'single',skyCloudLifetime:.6,skyCloudRegenerate:true,
                    skyCloudBase:1000,skyCloudZ:-140000,skyCloudStorm:true,skyCloudStormLightning:true}}}]}])"""))
                snapshot = page.evaluate('()=>cloudTest.save()')
                self.assertEqual(snapshot['items'][-1]['light']['props']['skyCloudLifetime'], .6)
                self.assertTrue(snapshot['items'][-1]['light']['props']['skyCloudRegenerate'])
                self.assertTrue(snapshot['items'][-1]['light']['props']['skyCloudStormLightning'])
                animated = page.evaluate('()=>cloudTest.capture()')
                self.assertNotEqual(animated, empty_sky)
                page.evaluate('d=>cloudTest.load(d)', snapshot)
                self.assertEqual(animated, page.evaluate('()=>cloudTest.capture()'))
                self.assertFalse(errors)
            finally:
                browser.close()
