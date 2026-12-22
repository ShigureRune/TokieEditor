import os
import shutil
import subprocess
import tempfile
import unittest
from importlib.util import find_spec
from pathlib import Path

from test_weather_browser import weather_project, render_browser
from test_audio_patch_browser import browser_path


@unittest.skipUnless(find_spec('playwright'), 'Playwright unavailable')
class LocalUpdraftBrowserTests(unittest.TestCase):
    def test_local_updraft_fixed_exports(self):
        if not all(shutil.which(tool) for tool in ('ffmpeg', 'ffprobe')):
            if os.environ.get('TOKIE_REQUIRE_BROWSER_TEST') == '1':
                self.fail('FFmpeg and ffprobe required')
            self.skipTest('FFmpeg and ffprobe required')
        doc = weather_project()
        doc['items'][-1]['light']['props'].update(
            skyWeatherCondensation=True, skyWeatherPhysicalClouds=True,
            skyWeatherOpacity=0, skyWeatherCloudCount=1, skyWeatherVapor=14,
            skyWeatherVaporVariation=0, skyWeatherSurfaceTemperature=20,
            skyWeatherUpdraft=4, skyWeatherUpdraftVariation=100, skyWeatherCloudAge=400,
            skyWeatherLiftDuration=1800, skyWeatherPressureVariation=0,
            skyWeatherWindSpeed=0, skyWeatherTimeScale=0, skyWeatherZ=-140000,
            skyWeatherWidth=200000, skyWeatherDepth=200000)
        with tempfile.TemporaryDirectory() as tmp:
            for ext in ('mp4', 'webm'):
                frames = []
                for variation in (0, 100):
                    doc['items'][-1]['light']['props']['skyWeatherUpdraftVariation'] = variation
                    output = Path(tmp) / (f'updraft-{variation}.' + ext)
                    render_browser.render(doc, Path(tmp), output, fps=1, executable=browser_path())
                    frames.append(subprocess.check_output(['ffmpeg', '-v', 'error', '-i', str(output),
                        '-map', '0:v:0', '-frames:v', '1', '-pix_fmt', 'rgb24', '-threads', '1',
                        '-f', 'rawvideo', 'pipe:1']))
                self.assertEqual(len(frames[0]), len(frames[1]))
                self.assertGreater(sum(abs(a-b) for a, b in zip(*frames)), 10000, ext)
