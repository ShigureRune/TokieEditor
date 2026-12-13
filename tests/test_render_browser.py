import tempfile
import unittest
from pathlib import Path
import sys
sys.path.insert(0,str(Path(__file__).resolve().parent.parent/"scripts"))
import render_browser as b

class BrowserTests(unittest.TestCase):
    def test_caption_engine_url(self):
        self.assertEqual(b.render_url(),"http://127.0.0.1:8765/?offlineRender=1&caption3dv6=1")
        self.assertEqual(b.render_url("v1"),"http://127.0.0.1:8765/?offlineRender=1&caption3dv2=0")
        self.assertEqual(b.render_url("v2"),"http://127.0.0.1:8765/?offlineRender=1&caption3dv2=1&caption3dv3=0")
        self.assertEqual(b.render_url("v3"),"http://127.0.0.1:8765/?offlineRender=1&caption3dv3=1")
        self.assertEqual(b.render_url("v5"),"http://127.0.0.1:8765/?offlineRender=1&caption3dv5=1")
        self.assertEqual(b.render_url("v6"),"http://127.0.0.1:8765/?offlineRender=1&caption3dv6=1")
        with self.assertRaises(ValueError):b.render_url("invalid")
    def test_local_only(self):
        self.assertIsNotNone(b.local_static("/index.html"))
        self.assertIsNone(b.local_static("/scripts/render_browser.py"))
        self.assertIsNone(b.local_static("/%2e%2e/README.md"))
        with tempfile.TemporaryDirectory() as t:
            d=Path(t);(d/"img.png").write_bytes(b"test")
            doc={"assets":[{"id":1,"name":"img.png"}],"items":[]}
            self.assertEqual(b.media_paths(doc,d)[1],d/"img.png")
            doc["assets"][0]["name"]="../img.png"
            with self.assertRaises(ValueError):b.media_paths(doc,d)
    def test_camera_audio_projection_preserves_source_document(self):
        with tempfile.TemporaryDirectory() as t:
            d=Path(t)
            frame={"x":0,"y":0,"zoom":100,"roll":0}
            doc={"schema":"tokie-project/1","width":160,"height":90,"fps":10,"assets":[],
                 "items":[{"id":1,"kind":"particle","start":0,"length":1,"layer":0,"props":{"visible":True},"animation":{},"effects":{}}],
                 "camera":frame,"cameraKeys":[{"time":0,"frame":frame,"ease":"linear"}],
                 "cameraView":{"enabled":True,"yaw":0,"pitch":0,"fov":45}}
            import copy
            original=copy.deepcopy(doc)
            b.validate_camera_fields(doc)
            self.assertEqual(b.audio_project(doc,d,d,10)[3],1)
            self.assertEqual(doc,original)
            doc["cameraView"]["fov"]=0
            with self.assertRaises(ValueError):b.validate_camera_fields(doc)
    def test_particle_audio_projection(self):
        with tempfile.TemporaryDirectory() as t:
            d=Path(t)
            doc={"schema":"tokie-project/1","width":160,"height":90,"fps":10,"assets":[],"items":[{"id":1,"kind":"particle","start":0,"length":1,"layer":0,"props":{"visible":True},"animation":{},"effects":{},"particle":{"type":"snow"}}]}
            project=b.audio_project(doc,d,d,10)
            self.assertEqual(project[3],1)
            self.assertEqual(project[-1],[])
            self.assertEqual(doc["items"][0]["kind"],"particle")

    def test_compression_audio_projection_preserves_source(self):
        import copy
        with tempfile.TemporaryDirectory() as t:
            d=Path(t)
            doc={"schema":"tokie-project/1","width":160,"height":90,"fps":10,"assets":[],"items":[{"id":1,"kind":"compression","start":0,"length":1,"layer":0,"props":{"visible":True},"animation":{},"effects":{},"compression":{"rate":10,"keys":[]}}]}
            original=copy.deepcopy(doc)
            self.assertEqual(b.audio_project(doc,d,d,10)[3],1)
            self.assertEqual(doc,original)
            with self.assertRaisesRegex(ValueError,"compression requires Chromium"):
                b.load_project(doc,d)

    def test_look_at_audio_projection_preserves_source(self):
        import copy
        with tempfile.TemporaryDirectory() as t:
            d=Path(t)
            doc={"schema":"tokie-project/1","width":160,"height":90,"fps":10,"assets":[],"items":[{"id":1,"kind":"lookat","start":0,"length":1,"layer":0,"props":{"visible":True},"animation":{},"effects":{},"lookAt":{"mode":"point","targetId":None,"x":0,"y":0,"z":0,"strength":100,"keys":[]}}]}
            original=copy.deepcopy(doc)
            self.assertEqual(b.audio_project(doc,d,d,10)[3],1)
            self.assertEqual(doc,original)
            with self.assertRaisesRegex(ValueError,"look-at requires Chromium"):
                b.load_project(doc,d)

if __name__=="__main__":unittest.main()
