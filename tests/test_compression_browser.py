"""Actual Chromium preview pixels for layer-scoped compression."""
import io
import os
import shutil
import sys
import unittest
from importlib.util import find_spec
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parent.parent/"scripts"))
import render_browser as browser

class CompressionBrowserTests(unittest.TestCase):
    def test_stacked_compression_and_upper_layer(self):
        if not find_spec("playwright"):
            if os.environ.get("TOKIE_REQUIRE_BROWSER_TEST")=="1":self.fail("Playwright required")
            self.skipTest("optional Chromium compression regression")
        from PIL import Image
        from playwright.sync_api import sync_playwright
        def png(color):
            buf=io.BytesIO()
            Image.new("RGB",(160,90),color).save(buf,format="PNG")
            return buf.getvalue()
        media={1:png((255,0,0)),2:png((0,255,0))}
        def item(i,kind,layer,props,**extra):
            return dict(id=i,kind=kind,layer=layer,start=0,length=3,offset=0,fadeIn=0,fadeOut=0,text=kind,name=kind,asset=None,props=props,animation={},effects={},**extra)
        a=item(3,"image",0,{"x":40,"scale":100});a["asset"]=1
        b=item(4,"image",3,{"x":-60,"scale":20});b["asset"]=2
        c=item(5,"compression",1,{},compression={"rate":10,"keys":[]});c["length"]=2
        d=item(6,"compression",2,{},compression={"rate":2,"keys":[]});d["start"]=1;d["length"]=1
        doc={"schema":"tokie-project/1","name":"Compression regression","width":160,"height":90,"fps":10,"layerCount":4,"position":0,"assets":[{"id":i,"kind":"image","name":str(i)+".png","duration":3} for i in media],"items":[a,b,c,d]}
        def route_static(route):
            url=route.request.url
            if not url.startswith(browser.ORIGIN+"/"):route.abort();return
            path=url[len(browser.ORIGIN):].split("?",1)[0]
            if path.startswith("/__render_media/"):
                route.fulfill(body=media[int(path.rsplit("/",1)[-1])],content_type="image/png")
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
                counts=[]
                for t in (.5,1.5,2.5):
                    page.evaluate("t=>TokieOfflineFrames.frameAt(t)",t)
                    image=Image.open(io.BytesIO(page.locator("#tlPreview").screenshot())).convert("RGB")
                    red=[];green=[]
                    for y in range(90):
                        for x in range(160):
                            r,g,b=image.getpixel((x,y))
                            if r>200 and g<40 and b<40:red.append(x)
                            if g>200 and r<40 and b<40:green.append(x)
                    self.assertTrue(red,t)
                    self.assertTrue(green,t)
                    self.assertAlmostEqual(sum(green)/len(green),20,delta=2)
                    counts.append(len(red))
                    if t<2:self.assertAlmostEqual(sum(red)/len(red),84 if t<1 else 82,delta=2)
                self.assertGreater(counts[0],counts[1]*2,counts)
                self.assertGreater(counts[2],counts[0]*10,counts)
            finally:instance.close()

if __name__=="__main__":unittest.main()
