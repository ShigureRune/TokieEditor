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
    def test_nonlegacy_render_order_requires_browser(self):
        with tempfile.TemporaryDirectory() as t:
            d=Path(t);doc=self.fixture(d);doc["renderOrderMode"]="layer"
            with self.assertRaisesRegex(ValueError,"Chromium"):
                r.load_project(doc,d)
    def test_textured_solid_media_requires_browser(self):
        with tempfile.TemporaryDirectory() as t:
            d=Path(t);doc=self.fixture(d);doc["items"].append({"id":3,"kind":"image","asset":2,"start":0,"length":.5,"layer":0,"material":{"media3D":True},"props":{},"animation":{},"effects":{}})
            with self.assertRaisesRegex(ValueError,"Chromium"):
                r.load_project(doc,d)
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

    def test_animation_validation(self):
        with tempfile.TemporaryDirectory() as t:
            d=Path(t);doc=self.fixture(d)
            doc["items"][0]["animation"]={"volume":{"easing":"segments","start":0,"segments":[{"end":.5,"value":50,"control":[.42,0,.58,1]},{"end":1,"value":100}]}}
            project=r.load_project(doc,d,fps=20)
            self.assertAlmostEqual(project[-1][0]["motionDuration"],.4)
            with self.assertRaises(ValueError):
                doc["items"][0]["animation"]={"volume":{"easing":"formula","expression":"t"}}
                r.load_project(doc,d)
    @unittest.skipUnless(shutil.which("ffmpeg") and shutil.which("ffprobe"),"FFmpeg required")
    def test_animated_visual_export(self):
        with tempfile.TemporaryDirectory() as t:
            d=Path(t);doc=self.fixture(d)
            png=d/"red.png"
            subprocess.run(["ffmpeg","-v","error","-f","lavfi","-i","color=red:s=32x32","-frames:v","1","-threads","1",str(png)],check=True)
            doc["assets"].append({"id":3,"kind":"image","name":png.name})
            doc["items"].append({"id":4,"kind":"image","asset":3,"start":0,"length":1,"layer":1,"props":{"scale":30},"animation":{"x":{"values":[-30,30]},"scale":{"values":[20,40]},"opacity":{"values":[40,100]}},"effects":{}})
            doc["items"][0]["animation"]={"volume":{"values":[0,100]}}
            out=d/"animated.mp4"
            r.render(r.load_project(doc,d),out)
            raw=subprocess.check_output(["ffmpeg","-v","error","-i",str(out),"-map","0:v:0","-f","rawvideo","-pix_fmt","rgb24","-"])
            frame=160*90*3
            self.assertGreaterEqual(len(raw),frame*10)
            def centroid(buf):
                points=[i%160 for i in range(160*90) if buf[i*3]>60 and buf[i*3]>buf[i*3+1]+30]
                return sum(points)/len(points)
            self.assertLess(centroid(raw[:frame]),70)
            self.assertGreater(centroid(raw[-frame:]),90)

    def test_y_up_file_coordinates_decode_without_mutation(self):
        with tempfile.TemporaryDirectory() as t:
            d=Path(t);doc=self.fixture(d)
            doc["initialProjection"]="orthographic"
            doc["items"].append({"id":3,"kind":"text","asset":None,"start":0,"length":1,"layer":1,"text":"test","props":{"y":20,"rotation":30},"animation":{"y":{"easing":"segments","start":10,"segments":[{"end":1,"value":30}]}},"effects":{}})
            tagged=json.loads(json.dumps(doc))
            tagged["planarCoordinates"]="y-up"
            item=tagged["items"][1]
            item["props"].update(y=-20,rotation=-30)
            item["animation"]["y"]={"easing":"segments","start":-10,"segments":[{"end":1,"value":-30}]}
            before=json.dumps(tagged)
            self.assertEqual(r.decode_planar_project(tagged),doc)
            self.assertEqual(r.load_project(tagged,d),r.load_project(doc,d))
            self.assertEqual(json.dumps(tagged),before)
            with self.assertRaises(ValueError):r.decode_planar_project({**tagged,"planarCoordinates":"invalid"})

if __name__=="__main__":unittest.main()
