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
    def test_mobile_glass_block_preview_png_and_glb(self):
        try:
            from playwright.sync_api import sync_playwright
        except ImportError:
            if os.environ.get("TOKIE_REQUIRE_BROWSER_TEST")=="1":
                self.fail("Playwright is required for the modeling smoke test")
            self.skipTest("optional Playwright modeling integration test")
        from base64 import b64decode
        from io import BytesIO
        import json
        import mimetypes
        import shutil
        import struct
        from urllib.parse import unquote,urlsplit
        from PIL import Image

        root=Path(__file__).resolve().parent.parent
        origin="http://tokie.test"
        def route_request(route):
            if not route.request.url.startswith(origin):route.abort();return
            relative=unquote(urlsplit(route.request.url).path).lstrip("/") or "index.html"
            target=(root/relative).resolve()
            if not target.is_relative_to(root) or not target.is_file():route.abort();return
            mime="application/javascript" if target.suffix==".js" else mimetypes.guess_type(target.name)[0] or "application/octet-stream"
            route.fulfill(path=str(target),content_type=mime,headers={"Cache-Control":"no-store"})

        with sync_playwright() as pw:
            bundled=Path(pw.chromium.executable_path)
            executable=shutil.which("chromium") if not bundled.is_file() else None
            try:
                chromium=pw.chromium.launch(headless=True,executable_path=executable,args=["--enable-unsafe-swiftshader"])
            except Exception as error:
                if os.environ.get("TOKIE_REQUIRE_BROWSER_TEST")=="1":raise
                self.skipTest(f"optional Chromium modeling integration test: {error}")
            try:
                context=chromium.new_context(viewport={"width":390,"height":844},device_scale_factor=2,is_mobile=True,has_touch=True,service_workers="block")
                context.route("**/*",route_request)
                page=context.new_page();page.set_default_timeout(30000)
                page.goto(origin+"/index.html",wait_until="load")
                page.locator("#mobMore").wait_for(state="visible")
                page.locator("#mobMore").click()
                page.locator("#modelingOpenMobile").click()
                self.assertFalse(page.locator("#mobMoreDialog").is_visible(),"opening modeling should close the mobile menu")
                page.wait_for_function("document.querySelector('#modelingStatus')?.textContent.includes('召喚して編集')",timeout=45000)
                page.locator("#modelingShape").select_option("glassBlock")
                page.locator("#modelingAdd").click()
                self.assertIn("ガラスブロック",page.locator("#modelingObjects option").first.text_content())
                image_data=page.locator("#modelingHost canvas").evaluate("canvas=>canvas.toDataURL('image/png')")
                preview=Image.open(BytesIO(b64decode(image_data.split(",",1)[1]))).convert("RGBA")
                self.assertGreater(sum(alpha>16 for alpha in preview.getchannel("A").tobytes()),100,"Three.js preview should draw visible pixels")
                page.locator("#modelingPNG").click()
                page.wait_for_function("document.querySelector('#modelingStatus')?.textContent.includes('透過PNGをタイムラインに追加')",timeout=30000)
                with page.expect_download(timeout=30000) as pending:
                    page.locator("#modelingGLB").click()
                glb=Path(pending.value.path()).read_bytes()
                self.assertEqual(glb[:4],b"glTF")
                json_length,chunk_type=struct.unpack_from("<II",glb,12)
                self.assertEqual(chunk_type,0x4E4F534A)
                document=json.loads(glb[20:20+json_length].decode("utf-8").rstrip("\0"))
                self.assertIn("KHR_materials_transmission",document["extensionsUsed"])
                material=document["materials"][0]["extensions"]
                self.assertAlmostEqual(material["KHR_materials_transmission"]["transmissionFactor"],.96,places=2)
                self.assertAlmostEqual(material.get("KHR_materials_ior",{}).get("ior",1.5),1.5,places=2)
            finally:
                chromium.close()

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
                "layerCount":4,"position":0,"assets":[{"id":1,"kind":"image","name":"tile.png","duration":1.5}],
                "items":[
                    clip(2,"image",0,1.5,0,{"x":-42,"visible":True}),
                    clip(3,"image",0,1.5,1,{"visible":True},material={"castShadow":True,"reflectionStrength":40,"reflectionFade":100}),
                    clip(4,"light",.25,.75,2,{"visible":True},light={"lightType":"ambient",
                        "props":{"targetMode":"selected","targetIds":"3","color":"#ff0000","intensity":0},
                        "keys":[{"field":"intensity","time":.25,"value":500,"ease":"linear"}]}),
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
            # Exercise final mux/codec path, not just the intermediate lossless frames.
            output=root/"light.mp4"
            browser.render(doc,root,output,fps=4)
            self.assertGreater(output.stat().st_size,0)
            self.assertEqual(doc,original)

if __name__=="__main__":unittest.main()
