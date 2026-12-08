import json
import shutil
import subprocess
import tempfile
import unittest
import wave
from pathlib import Path
import sys
sys.path.insert(0,str(Path(__file__).resolve().parent.parent/"scripts"))
import render_project as r

class RenderTests(unittest.TestCase):
    def fixture(self,d):
        a=d/"tone.wav"
        with wave.open(str(a),"wb") as f:
            f.setnchannels(1);f.setsampwidth(2);f.setframerate(48000);f.writeframes(b"\0\0"*48000)
        return {"schema":"tokie-project/1","width":160,"height":90,"fps":10,"assets":[{"id":1,"kind":"audio","name":a.name}],"items":[{"id":2,"kind":"audio","asset":1,"start":.2,"length":.5,"layer":0,"props":{"visible":True,"volume":50},"animation":{},"effects":{},"fadeIn":.1,"fadeOut":.1}]}
    def test_validation(self):
        with tempfile.TemporaryDirectory() as t:
            d=Path(t);doc=self.fixture(d)
            self.assertAlmostEqual(r.load_project(doc,d)[3],.7)
            with self.assertRaises(ValueError):r.load_project(doc,d,320,90)
            doc["items"][0]["effects"]={"audioEQ":{}}
            with self.assertRaises(ValueError):r.load_project(doc,d)
            doc["items"][0]["effects"]={};doc["assets"][0]["name"]="../tone.wav"
            with self.assertRaises(ValueError):r.load_project(doc,d)
    @unittest.skipUnless(shutil.which("ffmpeg") and shutil.which("ffprobe"),"FFmpeg required")
    def test_mp4_and_webm(self):
        with tempfile.TemporaryDirectory() as t:
            d=Path(t);project=r.load_project(self.fixture(d),d)
            for ext in (".mp4",".webm"):
                out=d/("video"+ext)
                r.render(project,out)
                streams=json.loads(subprocess.check_output(["ffprobe","-v","error","-show_streams","-of","json",str(out)]))["streams"]
                self.assertEqual({s["codec_type"] for s in streams},{"video","audio"})
                self.assertEqual(next(s["width"] for s in streams if s["codec_type"]=="video"),160)
                with self.assertRaises(ValueError):r.render(project,out)

if __name__=="__main__":unittest.main()
