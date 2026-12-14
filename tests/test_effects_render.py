import unittest
import sys
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parent.parent/"scripts"))
import effects_render as f

class EffectsTests(unittest.TestCase):
    def test_validation(self):
        self.assertEqual(f.validate({"blur":3},"image"),{"blur":3})
        for bad in ({"blur":51},{"blur":True},{"burn":{}},{"glow":{"radius":1,"color":"red"}}):
            with self.assertRaises(ValueError):f.validate(bad,"image")
        with self.assertRaises(ValueError):f.validate({"audioEQ":{"low":0,"mid":0,"high":0}},"text")
    def test_audio(self):
        self.assertEqual(f.audio_filters({"audioEQ":{"low":0,"mid":0,"high":0}}),[])
        e={"audioEQ":{"low":-3,"mid":2,"high":1},"audioCompressor":{"threshold":-100,"ratio":4,"knee":40,"attack":0,"release":0}}
        f.validate(e,"audio")
        af=f.audio_filters(e)
        self.assertEqual(len(af),4)
        self.assertIn("threshold=0.000976563",af[-1])
        self.assertIn("knee=8",af[-1])
    def test_visual(self):
        try:from PIL import Image
        except ImportError:self.skipTest("Pillow required")
        im=Image.new("RGBA",(10,10),(200,50,10,255))
        color={"brightness":100,"contrast":100,"saturation":100,"hue":0,"grayscale":100}
        out=f.visual_filter(im,{"color":color,"shadow":{"x":8,"y":0,"radius":0,"color":"#ff0000"}},1)
        cx,cy=out.width//2,out.height//2
        pix=out.getpixel((cx,cy))
        self.assertEqual(pix[0],pix[1]);self.assertEqual(pix[1],pix[2])
        self.assertEqual(out.getpixel((cx+10,cy)),(255,0,0,255))
        self.assertEqual(out.getpixel((0,0))[3],0)

    def test_chroma_key(self):
        try:from PIL import Image
        except ImportError:self.skipTest("Pillow required")
        im=Image.new("RGBA",(4,1))
        im.putdata([(0,255,0,255),(255,0,0,128),(0,170,0,255),(0,0,255,0)])
        v={"color":"#00ff00","tolerance":15,"softness":10}
        out=f.visual_filter(im,f.validate({"chroma":v},"image"),1)
        self.assertEqual(out.size,im.size)
        self.assertEqual(out.getpixel((0,0))[3],0)
        self.assertEqual(out.getpixel((1,0)),(255,0,0,128))
        self.assertTrue(0<out.getpixel((2,0))[3]<255)
        self.assertEqual(out.getpixel((3,0))[3],0)
        self.assertEqual(im.getpixel((0,0))[3],255)

    def test_visual_chain_uses_prior_stage_pixels(self):
        try:from PIL import Image
        except ImportError:self.skipTest("Pillow required")
        image=Image.new("RGBA",(10,10),(0,0,0,0))
        image.putpixel((5,5),(255,255,255,255))
        outline={"type":"outline","value":{"width":4,"color":"#ff0000"}}
        color={"type":"color","value":{"brightness":100,"contrast":100,"saturation":100,"hue":0,"grayscale":100}}
        stages=[outline,color]
        e=f.validate({"visualChain":stages},"image")
        left=f.visual_filter(image,e,1)
        right=f.visual_filter(image,{"visualChain":stages[::-1]},1)
        point=(left.width//2+2,left.height//2)
        self.assertEqual(right.getpixel(point),(255,0,0,255))
        r,g,b,a=left.getpixel(point)
        self.assertEqual((r,g,b,a),(r,r,r,255))
        with self.assertRaises(ValueError):
            f.validate({"visualChain":[{"type":"visualChain","value":[]}]},"image")

if __name__=="__main__":unittest.main()
