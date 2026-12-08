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
    def test_validate(self):
        files,frames=j.validate(fixture())
        self.assertEqual(frames,10)
        for name in ("../a.png","CON.png","a/b.png","a:foo"):
            x=fixture();x["project"]["assets"][0]["name"]=name
            with self.assertRaises(ValueError):j.validate(x)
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
