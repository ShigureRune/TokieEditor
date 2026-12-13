import math
import sys
import unittest
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parent.parent/"scripts"))
import motion_render as m

class MotionTests(unittest.TestCase):
    def test_linear_and_segments(self):
        self.assertEqual(list(m.samples({"values":[0,100]},"volume")),[(0,1,0,100,False)])
        track={"easing":"segments","start":0,"segments":[{"end":.3,"value":100,"control":[.42,0,.58,1]},{"end":1,"value":50}]}
        s=list(m.samples(track,"opacity"))
        self.assertEqual(len(s),33)
        self.assertAlmostEqual(s[15][3],50)
        self.assertEqual(s[-1][3],50)
    def test_validation_and_easing(self):
        self.assertAlmostEqual(m.ease("easeInQuad",.5),.25)
        self.assertAlmostEqual(m.ease("easeOutQuad",.5),.75)
        self.assertAlmostEqual(m.bezier(.5,[.42,0,.58,1]),.5,places=6)
        self.assertEqual(m.max_scale({"values":[20,80]}),80)
        for bad in [{"easing":"formula","values":[0,1]},{"values":[0,float("nan")]},{"easing":"bezier","values":[0,1],"control":[1,0,0,1]}]:
            with self.assertRaises(ValueError):m.intervals(bad,"x")
    def test_bezier_precision(self):
        self.assertAlmostEqual(m.bezier(.5,[.42,0,.58,1]),.5,places=12)
        for u in (.125,.25,.5,.75,.875):
            self.assertAlmostEqual(m.bezier(u**3,[0,0,0,1]),3*u*u-2*u**3,places=12)
    def test_large_transform_tracks(self):
        self.assertEqual(list(m.samples({"values":[0,1440]},"rotation")),[(0,1,0,1440,False)])
        self.assertEqual(list(m.samples({"values":[-100000,100000]},"x")),[(0,1,-100000,100000,False)])
        with self.assertRaises(ValueError):m.intervals({"values":[0,float("inf")]},"rotation")

    def test_step_hold(self):
        self.assertEqual(list(m.samples({"values":[0,100],"easing":"hold"},"volume")),[(0,1,0,0,False)])
        self.assertEqual(list(m.samples({"values":[0,100],"easing":"step"},"volume")),[(0,1,0,100,True)])
        self.assertIn("gte(ld(0),1)",m.expression({"values":[0,100],"easing":"step"},"volume","t",1))

if __name__=="__main__":unittest.main()
