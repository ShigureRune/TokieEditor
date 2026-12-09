import sys
import unittest
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parent.parent/"scripts"))
from render_options import codec_options,frame_range,range_options
import render_jobs

class RenderOptionsTests(unittest.TestCase):
    def test_quality(self):
        for suffix in (".mp4",".webm"):
            fast=codec_options(suffix,"fast")
            high=codec_options(suffix,"high")
            self.assertGreater(int(fast[fast.index("-crf")+1]),int(high[high.index("-crf")+1]))
        with self.assertRaises(ValueError):codec_options(".mp4","invalid")
    def test_range(self):
        self.assertEqual(frame_range(30,300), (0,300))
        self.assertEqual(frame_range(30,300,1.01,3.01),(30,90))
        self.assertEqual(range_options(["-map","[vout]","-t","10"],30,300,1,3),["-map","[vout]","-ss","1","-t","2"])
        for a,b in ((-1,2),(2,1),(1,11),(1,None),(1,1.001)):
            with self.assertRaises(ValueError):frame_range(30,300,a,b)
    def test_request_compatibility(self):
        p={"project":{"schema":"tokie-project/1","width":160,"height":90,"assets":[],"items":[{"start":0,"length":5}]},"backend":"ffmpeg","format":"mp4","fps":30,"sizes":{}}
        self.assertEqual(render_jobs.validate(p)[1],150)
        self.assertEqual(render_jobs.validate(dict(p,quality="high",start=1,end=3))[1],150)
        with self.assertRaises(ValueError):render_jobs.validate(dict(p,start=3,end=6))
