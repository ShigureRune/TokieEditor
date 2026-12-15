import io
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch
import sys
sys.path.insert(0,str(Path(__file__).resolve().parent.parent/"scripts"))
import render_jobs as j

def fixture():
    return {"project":{"schema":"tokie-project/1","width":160,"height":90,"assets":[{"id":1,"name":"a.png"}],"items":[{"start":0,"length":1}]},"backend":"ffmpeg","format":"mp4","fps":10,"sizes":{"1":3}}

class JobsTests(unittest.TestCase):
    def test_caption_engine_preflight(self):
        x=fixture();x["caption3d"]="v2"
        with self.assertRaisesRegex(ValueError,"Chromium"):j.validate(x)
        x["caption3d"]="v3"
        with self.assertRaisesRegex(ValueError,"Chromium"):j.validate(x)
        x["caption3d"]="v5"
        with self.assertRaisesRegex(ValueError,"Chromium"):j.validate(x)
        x["caption3d"]="v6"
        with self.assertRaisesRegex(ValueError,"Chromium"):j.validate(x)
        x["backend"]="browser";self.assertEqual(j.validate(x)[1],10)
        x["caption3d"]="unknown"
        with self.assertRaises(ValueError):j.validate(x)
    def test_browser_job_defaults_to_v6(self):
        for selection in (None,"v1","v2","v3","v5","v6"):
            x=fixture();x["backend"]="browser"
            if selection is not None:x["caption3d"]=selection
            manager=j.JobManager()
            try:
                with patch.object(j.shutil,"which",return_value="/fake"):
                    token=manager.create(x)["token"]
                self.assertEqual(manager.get(token)["caption3d"],selection or "v6")
            finally:manager.close()
    def test_glb_requires_browser(self):
        x=fixture()
        x["project"]["items"][0]["kind"]="model"
        with self.assertRaisesRegex(ValueError,"GLB requires Chromium"):j.validate(x)
        x["backend"]="browser"
        self.assertEqual(j.validate(x)[1],10)
    def test_validate(self):
        files,frames=j.validate(fixture())
        self.assertEqual(frames,10)
        for name in ("../a.png","CON.png","a/b.png","a:foo"):
            x=fixture();x["project"]["assets"][0]["name"]=name
            with self.assertRaises(ValueError):j.validate(x)
    def test_camera_effect_preflight(self):
        x=fixture()
        fx={"type":"shake","enabled":True,"start":0,"duration":1,"x":40,"y":30,"roll":2,"zoom":3,"frequency":8,"fadeIn":.1,"fadeOut":.2,"seed":1}
        x["project"]["cameraEffects"]=[fx]
        with self.assertRaisesRegex(ValueError,"Chromium"):j.validate(x)
        x["backend"]="browser"
        self.assertEqual(j.validate(x)[1],10)
        for patch in ({"seed":1.5},{"frequency":0},{"duration":.1},{"type":"unknown"},{"enabled":1},{"start":14400},{"x":float("nan")}):
            x["project"]["cameraEffects"]=[{**fx,**patch}]
            with self.subTest(patch=patch),self.assertRaises(ValueError):j.validate(x)
    def test_camera_preflight(self):
        x=fixture()
        frame={"x":0,"y":0,"zoom":100,"roll":0}
        x["project"].update(camera=frame,cameraKeys=[{"time":0,"frame":frame,"ease":"hold"}],
                            cameraView={"enabled":True,"yaw":10,"pitch":0,"fov":60})
        with self.assertRaisesRegex(ValueError,"Chromium"):j.validate(x)
        x["backend"]="browser"
        self.assertEqual(j.validate(x)[1],10)
        for field,bad in (
            ("camera",None),("camera",{**frame,"zoom":True}),("camera",{**frame,"x":float("nan")}),
            ("cameraKeys",[{"time":1,"frame":frame,"ease":"linear"}]*2),
            ("cameraKeys",[{"time":i,"frame":frame,"ease":"linear"} for i in range(129)]),
            ("cameraKeys",[{"time":0,"frame":frame,"ease":"invalid"}]),
            ("cameraView",{"enabled":1,"yaw":0,"pitch":0,"fov":45}),
            ("cameraView",{"enabled":True,"yaw":31,"pitch":0,"fov":45}),
        ):
            copy={**x,"project":{**x["project"],field:bad}}
            with self.subTest(field=field),self.assertRaises(ValueError):j.validate(copy)
    def test_upload_and_cancel(self):
        manager=j.JobManager()
        with patch.object(j.shutil,"which",return_value="/fake"):
            token=manager.create(fixture())["token"]
        try:
            with self.assertRaises(ValueError):manager.start(token)
            with self.assertRaises(ValueError):manager.upload(token,"1",3,io.BytesIO(b"a"))
            self.assertEqual(manager.upload(token,"1",3,io.BytesIO(b"abc"))["uploaded"],1)
            self.assertEqual(manager.cancel(token)["state"],"cancelled")
            with self.assertRaises(ValueError):manager.download(token)
            self.assertEqual(manager.discard(token),{"discarded":True})
        finally:manager.close()

if __name__=="__main__":unittest.main()
