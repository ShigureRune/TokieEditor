"""Real Chromium/FFmpeg smoke test for the new lighting pipeline."""
import copy
import os
import shutil
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path
from importlib.util import find_spec

sys.path.insert(0,str(Path(__file__).resolve().parent.parent/"scripts"))
import render_browser as browser

class LightBrowserTests(unittest.TestCase):
    def test_light_material_pixel_and_export(self):
        if not find_spec("playwright") or not shutil.which("ffmpeg"):
            if os.environ.get("TOKIE_REQUIRE_BROWSER_TEST")=="1":
                self.fail("Chromium smoke test dependencies are required")
            self.skipTest("optional Playwright/FFmpeg integration test")
        from PIL import Image,ImageDraw
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp)
            img=Image.new("RGBA",(160,90),(0,0,0,0))
            ImageDraw.Draw(img).rectangle((65,35,94,54),fill=(48,48,48,255))
            img.save(root/"tile.png")
            def clip(i,kind,start,length,layer,props,**extra):
                return dict(id=i,kind=kind,text=kind,name=kind,asset=1 if kind=="image" else None,
                    start=start,length=length,layer=layer,offset=0,fadeIn=0,fadeOut=0,
                    props=props,animation={},effects={},**extra)
            doc={"schema":"tokie-project/1","name":"Light smoke","width":160,"height":90,"fps":4,
                "layerCount":5,"position":0,"assets":[{"id":1,"kind":"image","name":"tile.png","duration":1.5}],
                "items":[
                    clip(2,"image",0,1.5,0,{"x":-42,"visible":True}),
                    clip(3,"image",0,1.5,1,{"visible":True},material={"castShadow":True,"reflectionStrength":40,"reflectionFade":100}),
                    clip(4,"light",.25,.75,2,{"visible":True},light={"lightType":"ambient",
                        "props":{"targetMode":"selected","targetIds":"3","color":"#ff0000","intensity":0},
                        "keys":[{"field":"intensity","time":.25,"value":500,"ease":"linear"}]}),
                    clip(6,"image",0,1.5,3,{"x":0,"y":-25,"visible":True}),
                    clip(7,"image",0,1.5,4,{"x":0,"y":25,"visible":True}),
                    clip(5,"light",1,.5,3,{"visible":True},light={"lightType":"point",
                        "props":{"targetMode":"scene","x":0,"y":0,"range":160,"intensity":100,"color":"#0000ff"}})
                ]}
            original=copy.deepcopy(doc)
            project=browser.audio_project(doc,root,root,4)
            self.assertEqual(doc,original)
            self.assertEqual(project[3],1.5)
            path=browser.capture(doc,browser.media_paths(doc,root),project,root)
            raw=subprocess.check_output(["ffmpeg","-v","error","-i",str(path),"-f","rawvideo","-pix_fmt","rgb24","-"])
            frame_size=160*90*3
            self.assertEqual(len(raw),6*frame_size)
            def rgb(frame,x,y):
                i=frame*frame_size+(y*160+x)*3
                return tuple(raw[i:i+3])
            baseline=rgb(0,80,45)
            target=rgb(2,80,45)
            other=rgb(2,38,45)
            self.assertGreater(baseline[0],25)
            self.assertGreater(target[0],baseline[0]+35)
            self.assertLess(abs(target[1]-baseline[1]),8)
            self.assertTrue(all(abs(a-b)<8 for a,b in zip(other,rgb(0,38,45))))
            self.assertTrue(all(abs(a-b)<8 for a,b in zip(rgb(3,80,45),target)))
            self.assertGreater(rgb(4,80,45)[2],baseline[2]+20)
            self.assertLess(abs(rgb(4,80,45)[0]-baseline[0]),8)
            for y in (20,70):
                self.assertGreater(rgb(0,80,y)[0],25)
                self.assertTrue(all(abs(a-b)<8 for a,b in zip(rgb(4,80,y),rgb(0,80,y))))
            # Exercise final mux/codec path, not just the intermediate lossless frames.
            output=root/"light.mp4"
            browser.render(doc,root,output,fps=4)
            self.assertGreater(output.stat().st_size,0)
            self.assertEqual(doc,original)

if __name__=="__main__":unittest.main()
