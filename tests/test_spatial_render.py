import shutil
import subprocess
import tempfile
import unittest
from pathlib import Path
import sys
sys.path.insert(0,str(Path(__file__).resolve().parent.parent/"scripts"))
try:
    import spatial_render as s
except ImportError:
    s=None

@unittest.skipUnless(s is not None,"Pillow required")
class SpatialTests(unittest.TestCase):
    def test_projection(self):
        _,p=s.project_matrix(100,60,200,100,1,[0,0,0,0,0,0,100],True)
        self.assertEqual(p,[(50,20),(150,20),(150,80),(50,80)])
        _,p=s.project_matrix(100,60,200,100,1,[0,0,1000,0,0,0,100],True)
        self.assertEqual(p[0],(0,-10))
        with self.assertRaises(ValueError):
            s.project_matrix(4000,60,200,100,1,[0,0,1000,0,90,0,100],True)
    def test_paint(self):
        c=s.Image.new("RGBA",(200,100),(0,0,0,255))
        img=s.Image.new("RGBA",(100,60),(255,0,0,255))
        s.paint(c,img,1,[0,0,0,0,0,0,100],True,1)
        self.assertEqual(c.getpixel((100,50)),(255,0,0,255))
        self.assertEqual(c.getpixel((10,10)),(0,0,0,255))
    def test_keyframe(self):
        c={"rotationY":0,"tracks":{"rotationY":{"easing":"segments","start":0,"segments":[{"end":1,"value":90,"control":[.42,0,.58,1]}]}},"motionDuration":1}
        self.assertAlmostEqual(s.sample(c,"rotationY",.5),45,places=5)
    @unittest.skipUnless(shutil.which("ffmpeg"),"FFmpeg required")
    def test_rotating_image(self):
        with tempfile.TemporaryDirectory() as td:
            d=Path(td);p=d/"red.png"
            s.Image.new("RGBA",(100,60),(255,0,0,255)).save(p)
            c=dict(id=1,kind="image",path=p,start=0,length=1,layer=0,tracks={"rotationY":{"values":[0,70]}},motionDuration=.9,x=0,y=0,z=0,rotationX=0,rotationY=0,rotation=0,scale=50,opacity=100,fadeIn=0,fadeOut=0,offset=0)
            out=s.render_planes((200,100,10,1,1,[c]),d,None)
            raw=subprocess.check_output(["ffmpeg","-v","error","-i",str(out),"-f","rawvideo","-pix_fmt","rgba","-"])
            size=200*100*4
            self.assertEqual(len(raw),size*10)
            def reds(frame):return sum(frame[i]>200 and frame[i+1]<30 for i in range(0,len(frame),4))
            self.assertLess(reds(raw[-size:]),reds(raw[:size])/2)

if __name__=="__main__":unittest.main()
