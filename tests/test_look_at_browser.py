"""Actual Chromium preview: a compressed target stays centered while tracked."""
import io
import os
import shutil
import sys
import unittest
from importlib.util import find_spec
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parent.parent/"scripts"))
import render_browser as browser

class LookAtBrowserTests(unittest.TestCase):
    def test_compressed_target_is_centered_then_restored(self):
        if not find_spec("playwright"):
            if os.environ.get("TOKIE_REQUIRE_BROWSER_TEST")=="1":self.fail("Playwright required")
            self.skipTest("optional Chromium look-at regression")
        from PIL import Image
        from playwright.sync_api import sync_playwright
        buf=io.BytesIO()
        Image.new("RGB",(160,90),(255,0,0)).save(buf,format="PNG")
        media=buf.getvalue()
        def item(i,kind,layer,props,**extra):
            return dict(id=i,kind=kind,layer=layer,start=0,length=3,offset=0,fadeIn=0,fadeOut=0,text=kind,name=kind,asset=None,props=props,animation={},effects={},**extra)
        a=item(2,"image",0,{"x":40,"scale":40});a["asset"]=1
        c=item(3,"compression",1,{},compression={"rate":2,"keys":[]})
        camera=item(4,"camera",2,{},cameraItem={"projection":"orthographic","x":0,"y":0,"z":500,"rotationX":0,"rotationY":0,"rotationZ":0,"zoom":100,"fov":45,"near":1,"far":10000})
        camera["lookAt"]={"mode":"item","targetId":2,"x":0,"y":0,"z":0,"strength":100,"keys":[{"time":0,"x":0,"y":0,"z":0,"strength":0,"ease":"hold"},{"time":1,"x":0,"y":0,"z":0,"strength":100,"ease":"hold"},{"time":2,"x":0,"y":0,"z":0,"strength":0,"ease":"hold"}]}
        doc={"schema":"tokie-project/1","name":"Look-at regression","width":160,"height":90,"fps":10,"layerCount":3,"position":0,"assets":[{"id":1,"kind":"image","name":"red.png","duration":3}],"items":[a,c,camera]}
        def route_static(route):
            url=route.request.url
            if not url.startswith(browser.ORIGIN+"/"):route.abort();return
            path=url[len(browser.ORIGIN):].split("?",1)[0]
            if path.startswith("/__render_media/"):
                route.fulfill(body=media,content_type="image/png")
            elif file:=browser.local_static(path):
                route.fulfill(path=str(file))
            else:route.abort()
        with sync_playwright() as pw:
            bundled=Path(pw.chromium.executable_path)
            exe=shutil.which("chromium") if not bundled.is_file() else None
            try:instance=pw.chromium.launch(headless=True,executable_path=exe,args=["--enable-unsafe-swiftshader"])
            except Exception as error:
                if os.environ.get("TOKIE_REQUIRE_BROWSER_TEST")=="1":raise
                self.skipTest(str(error))
            try:
                page=instance.new_page(viewport={"width":160,"height":90},service_workers="block")
                page.route("**/*",route_static)
                page.goto(browser.ORIGIN+"/?offlineRender=1")
                page.evaluate("doc=>TokieOfflineFrames.init(doc,160,90)",doc)
                for t,expected in ((.5,100),(1.5,80),(2.5,100)):
                    page.evaluate("t=>TokieOfflineFrames.frameAt(t)",t)
                    image=Image.open(io.BytesIO(page.locator("#tlPreview").screenshot())).convert("RGB")
                    red=[]
                    for y in range(90):
                        for x in range(160):
                            r,g,b=image.getpixel((x,y))
                            if r>160 and r>g*2 and r>b*2:red.append(x)
                    self.assertTrue(red,t)
                    self.assertAlmostEqual(sum(red)/len(red),expected,delta=2,msg=str(t))
            finally:instance.close()

if __name__=="__main__":unittest.main()
