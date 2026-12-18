"""Screen export must not silently mux an unrelated world's audio."""
import sys
import tempfile
import unittest
from pathlib import Path

ROOT=Path(__file__).resolve().parent.parent
sys.path.insert(0,str(ROOT/"scripts"))
import render_browser
import render_project

class ScreenExportTests(unittest.TestCase):
    def test_screen_audio_plan_preserves_duration_but_no_visual_or_audio_rows(self):
        doc={"schema":"tokie-project/1","width":320,"height":180,"fps":30,"assets":[],"items":[
            {"id":1,"kind":"screen","start":0,"length":2,"layer":0,"props":{},"animation":{},"effects":{},"screenItem":{"cameraId":2,"width":320,"height":180}},
            {"id":2,"kind":"camera","start":0,"length":3,"layer":7,"props":{},"animation":{},"effects":{}}
        ]}
        with tempfile.TemporaryDirectory() as directory:
            root=Path(directory)
            plan=render_browser.audio_project(doc,root,root,30)
            self.assertEqual(plan[3],3)
            self.assertEqual(plan[-1],[])
            self.assertEqual(doc["items"][0]["kind"],"screen")
            with self.assertRaisesRegex(ValueError,"screen requires Chromium"):
                render_project.load_project(doc,root)
            doc["items"].append({"id":3,"kind":"audio","start":0,"length":1,"layer":8})
            with self.assertRaisesRegex(ValueError,"silent planar"):
                render_browser.audio_project(doc,root,root,30)

    def test_screen_glb_is_visual_only_and_ffmpeg_is_rejected(self):
        doc={"schema":"tokie-project/1","width":320,"height":180,"fps":30,"assets":[],
             "items":[
                 {"id":1,"kind":"screen","start":0,"length":2,"layer":0,"props":{}},
                 {"id":2,"kind":"model","start":0,"length":2,"layer":14,"asset":22,"props":{}}
             ]}
        with tempfile.TemporaryDirectory() as directory:
            root=Path(directory)
            plan=render_browser.audio_project(doc,root,root,30)
            self.assertEqual(plan[3],2)
            self.assertEqual(plan[-1],[])
            self.assertEqual(doc["items"][1]["kind"],"model")
            with self.assertRaisesRegex(ValueError,"screen requires Chromium"):
                render_project.load_project(doc,root)

    def test_screen_muted_video_is_silent_and_unmuted_is_rejected(self):
        doc={"schema":"tokie-project/1","width":320,"height":180,"fps":30,"assets":[],"items":[
            {"id":1,"kind":"screen","start":0,"length":2,"layer":0,"props":{},"animation":{},"effects":{}},
            {"id":2,"kind":"video","start":0,"length":3,"layer":7,"props":{"muted":True},"animation":{},"effects":{}}
        ]}
        with tempfile.TemporaryDirectory() as directory:
            root=Path(directory)
            plan=render_browser.audio_project(doc,root,root,30)
            self.assertEqual(plan[3],3)
            self.assertEqual(plan[-1],[])
            doc["items"][1]["props"]["muted"]=False
            with self.assertRaisesRegex(ValueError,"silent planar"):
                render_browser.audio_project(doc,root,root,30)
