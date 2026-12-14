"""Check actual CSS perspective at the calibrated project plane."""
import os
import shutil
import unittest
from importlib.util import find_spec
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent

class DefaultPerspectiveBrowserTests(unittest.TestCase):
    def test_calibrated_css_image_covers_project(self):
        if not find_spec("playwright"):
            if os.environ.get("TOKIE_REQUIRE_BROWSER_TEST") == "1":
                self.fail("Playwright is required")
            self.skipTest("optional Chromium perspective integration")
        from playwright.sync_api import sync_playwright
        with sync_playwright() as pw:
            bundled = Path(pw.chromium.executable_path)
            executable = shutil.which("chromium") if not bundled.is_file() else None
            instance = pw.chromium.launch(headless=True, executable_path=executable)
            try:
                page = instance.new_page(viewport={"width": 400, "height": 400})
                page.set_content('<style>body{margin:0}#stage{position:relative;container-type:inline-size;overflow:hidden}#plane{position:absolute;left:50%;top:50%;width:100%;height:100%;transform-origin:center}</style><div id="stage"><img id="plane" alt=""></div>')
                page.add_script_tag(content=(ROOT / "engine/tokie-camera.js").read_text(encoding="utf-8"))
                for w,h in [(1920,1080),(1980,1080),(1080,1920),(3840,2160)]:
                    for depth,scale in [(0,1),(-1,.5),(.5,2)]:
                        with self.subTest(w=w,h=h,depth=depth):
                            values = page.evaluate("""([w,h,depth])=>{
                                const stage=document.querySelector("#stage"), plane=document.querySelector("#plane");
                                stage.style.width=(w/12)+"px"; stage.style.height=(h/12)+"px";
                                const rig=TokieCamera.projectItem(h);
                                plane.style.transform=TokieCamera.worldItemTransform({x:0,y:0,z:rig.z*depth,rx:0,ry:0,rz:0,scale:1},rig,50,50,w,h);
                                const a=stage.getBoundingClientRect(),b=plane.getBoundingClientRect();
                                return [b.width/a.width,b.height/a.height,(b.left+b.right-a.left-a.right)/2,(b.top+b.bottom-a.top-a.bottom)/2];
                            }""", [w,h,depth])
                            self.assertAlmostEqual(values[0],scale,delta=.001)
                            self.assertAlmostEqual(values[1],scale,delta=.001)
                            self.assertAlmostEqual(values[2],0,delta=.05)
                            self.assertAlmostEqual(values[3],0,delta=.05)
            finally:
                instance.close()
