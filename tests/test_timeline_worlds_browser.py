"""Actual timeline UI and fixed Chromium frame regression for world sections."""
import os
import shutil
import sys
import unittest
from importlib.util import find_spec
from pathlib import Path

ROOT=Path(__file__).resolve().parent.parent
sys.path.insert(0,str(ROOT/"scripts"))
import render_browser

class TimelineWorldsBrowserTests(unittest.TestCase):
    def test_world_sections_and_fixed_frame(self):
        if not find_spec("playwright"):
            if os.environ.get("TOKIE_REQUIRE_BROWSER_TEST")=="1":
                self.fail("Playwright required")
            self.skipTest("optional Chromium integration")
        from playwright.sync_api import sync_playwright
        prefix="http://127.0.0.1:8765/"
        def route_static(route):
            if not route.request.url.startswith(prefix):
                route.abort();return
            path=render_browser.local_static(route.request.url[len(prefix):].split("?",1)[0])
            if path is None:
                route.abort();return
            if path.name=="index.html" and "offlineRender=1" not in route.request.url:
                # Test-only bridge into the editor closure; no production globals added.
                html=path.read_text(encoding="utf-8")
                marker="setupOfflineFrames();\nsetupPerformance();"
                assert html.count(marker)==1
                bridge="globalThis.__worldTest={load:d=>nativeInstall(nativeValidate(d)),apply:s=>applyCodeText(s,false),snapshot:()=>nativeSnapshot(),select:id=>select(clips.find(c=>c.id===id),true),query:()=>clips.map(tokieQueryItem),nav:()=>({layer,position,selected}),validate:d=>nativeValidate(d),history:d=>applyCodeHistory(d),portalPixels:(t=0)=>{worldPortalLightDirty=true;refreshWorldPortalProjection(t);const c=document.getElementById('worldPortalCanvas'),g=c.getContext('2d');if(c.hidden||!g)return null;const bytes=g.getImageData(0,0,c.width,c.height).data;let red=0,blue=0,hash=0;for(let i=0;i<bytes.length;i+=4){if(bytes[i+3]){if(bytes[i]>bytes[i+2])red++;if(bytes[i+2]>bytes[i])blue++;hash=(Math.imul(hash,31)+i+bytes[i+3])>>>0;}}return {red,blue,hash};}};\n"
                bridge+="__worldTest.seek=t=>setPosition(t);__worldTest.fixedScreen=(detail=false,at=position)=>{const c=document.createElement('canvas');c.width=320;c.height=180;const g=c.getContext('2d'),pool=new Map();try{if(!paintFixedScreenFrame(g,clips,new Map(),at,pool))throw Error('pending');const data=g.getImageData(0,0,320,180).data;let inside=0,outside=0;for(let y=0;y<180;y++)for(let x=0;x<320;x++){const i=(y*320+x)*4;if(data[i]||data[i+1]||data[i+2]){if(x>=80&&x<240&&y>=45&&y<135)inside++;else outside++;}}if(detail){let hash=0;for(const v of data)hash=(Math.imul(hash,31)+v)>>>0;return {inside,outside,hash};}return {inside,outside};}finally{clearScreenSolids(pool);}};\n"
                route.fulfill(content_type="text/html; charset=utf-8",body=html.replace(marker,bridge+marker))
            else:route.fulfill(path=str(path))
        doc={"schema":"tokie-project/1","name":"World test","width":320,"height":180,"fps":30,"layerCount":12,"position":0,"assets":[],"items":[{"id":1,"kind":"text","text":"W1","name":"W1","asset":None,"start":0,"length":2,"offset":0,"fadeIn":0,"fadeOut":0,"layer":1,"props":{"x":-60},"animation":{},"effects":{}},{"id":2,"kind":"text","text":"W2","name":"W2","asset":None,"start":0,"length":2,"offset":0,"fadeIn":0,"fadeOut":0,"layer":6,"props":{"x":60},"animation":{},"effects":{}}]}
        with sync_playwright() as pw:
            bundled=Path(pw.chromium.executable_path)
            executable=shutil.which("chromium") if not bundled.is_file() else None
            browser=pw.chromium.launch(headless=True,executable_path=executable,args=["--enable-unsafe-swiftshader"])
            try:
                for mobile in (False,True):
                    context=browser.new_context(viewport={"width":430 if mobile else 1280,"height":900},has_touch=mobile,is_mobile=mobile,service_workers="block")
                    page=context.new_page()
                    page.route("**/*",route_static)
                    page.goto(prefix,wait_until="domcontentloaded")
                    standard=dict(doc,layerCount=28,timelineWorldStarts=[0,7,14,21],items=[
                        dict(doc["items"][0],layer=0,worldId=1),
                        dict(doc["items"][1],layer=7,worldId=2)])
                    page.evaluate("d=>__worldTest.load(d)",standard)
                    self.assertEqual(page.locator(".tlworld").count(),4)
                    self.assertEqual(page.locator(".tlrow.worldCollapsed").count(),21)
                    self.assertEqual(page.locator(".tlrow:not(.worldCollapsed):not(.cameraLane)").count(),7)
                    self.assertEqual(page.locator('[data-world-action="toggle"][aria-expanded="false"]').count(),3)
                    # W1 is the default editing section. W0 must not appear in the picker.
                    page.evaluate("()=>__worldTest.select(1)")
                    self.assertEqual(page.locator("#ipWorld").input_value(),"1")
                    self.assertEqual(page.locator("#ipWorld option").evaluate_all("els=>els.map(e=>e.value)"),["1","2","3","4"])
                    page.evaluate("()=>{const w=document.getElementById('ipWorld');w.value='2';w.dispatchEvent(new Event('change'));}")
                    moved=page.evaluate("()=>__worldTest.snapshot()")
                    self.assertEqual((moved["items"][0]["worldId"],moved["items"][0]["layer"]),(2,8))
                    self.assertEqual(moved["items"][0]["props"]["x"],-60)
                    self.assertEqual(moved["items"][0]["start"],0)
                    self.assertEqual(page.locator("#ipWorld").input_value(),"2")
                    page.evaluate("()=>__worldTest.history('undo')")
                    self.assertEqual(page.evaluate("()=>__worldTest.snapshot().items[0].worldId"),1)
                    page.evaluate("()=>__worldTest.history('redo')")
                    self.assertEqual(page.evaluate("()=>__worldTest.snapshot().items[0].worldId"),2)
                    page.evaluate("d=>__worldTest.load(d)",standard)
                    self.assertTrue(page.evaluate("()=>__worldTest.apply(JSON.stringify([{match:{id:1},set:{layer:6}}]))"))
                    grown=page.evaluate("()=>__worldTest.snapshot()")
                    self.assertEqual(grown["layerCount"],30)
                    self.assertEqual(grown["timelineWorldStarts"],[0,9,16,23])
                    self.assertEqual([(c["layer"],c["worldId"]) for c in grown["items"]],[(6,1),(9,2)])
                    page.evaluate("()=>__worldTest.history('undo')")
                    self.assertEqual(page.evaluate("()=>__worldTest.snapshot().timelineWorldStarts"),[0,7,14,21])
                    page.evaluate("()=>__worldTest.history('redo')")
                    self.assertEqual(page.evaluate("()=>__worldTest.snapshot().timelineWorldStarts"),[0,9,16,23])
                    page.evaluate("d=>__worldTest.load(d)",grown)
                    self.assertEqual(page.locator('[data-world-action="toggle"][aria-expanded="false"]').count(),3)
                    # An actual camera feed: W2 text is visible inside a W1 screen.
                    base=doc["items"][0]
                    screen_doc=dict(standard,initialProjection="orthographic",items=[
                        dict(base,id=1,layer=0,worldId=1,kind="screen",text="Screen",name="Screen",props={},screenItem={"cameraId":3,"width":320,"height":180}),
                        dict(base,id=2,layer=8,worldId=2,text="CAMERA FEED",props={"x":0,"y":0,"fontSize":28}),
                        dict(base,id=3,layer=7,worldId=2,kind="camera",text="Camera",name="Camera",props={},cameraItem={"projection":"orthographic","x":0,"y":0,"z":2000,"rotationX":0,"rotationY":0,"rotationZ":0,"zoom":100,"fov":45})])
                    page.evaluate("d=>__worldTest.load(d)",screen_doc)
                    canvas=page.locator("canvas[data-screen-id='1']")
                    self.assertEqual(canvas.count(),1)
                    self.assertIn("W2 / camera #3",canvas.get_attribute("data-screen-status"))
                    pixels=canvas.evaluate("c=>{const d=c.getContext('2d').getImageData(0,0,c.width,c.height).data;return d.some((v,i)=>i%4!==3&&v>0)}")
                    self.assertTrue(pixels,"camera-linked text must produce nonblack pixels")
                    self.assertEqual(canvas.get_attribute("data-screen-mode"),"direct-planar")
                    direct_doc=dict(screen_doc,items=[
                        dict(screen_doc["items"][0],props={"x":0,"y":0,"scale":100,"opacity":100},
                             screenItem={"cameraId":3,"width":160,"height":90}),
                        *screen_doc["items"][1:]])
                    page.evaluate("d=>__worldTest.load(d)",direct_doc)
                    self.assertEqual(canvas.get_attribute("data-screen-mode"),"direct-planar")
                    direct_pixels=page.evaluate("()=>__worldTest.fixedScreen()")
                    self.assertGreater(direct_pixels["inside"],0,direct_pixels)
                    self.assertEqual(direct_pixels["outside"],0,direct_pixels)
                    translucent=dict(direct_doc,items=[
                        dict(direct_doc["items"][0],props={"x":0,"y":0,"scale":100,"opacity":50}),
                        *direct_doc["items"][1:]])
                    page.evaluate("d=>__worldTest.load(d)",translucent)
                    self.assertEqual(canvas.get_attribute("data-screen-mode"),"buffer")
                    buffered_pixels=page.evaluate("()=>__worldTest.fixedScreen()")
                    self.assertGreater(buffered_pixels["inside"],0,buffered_pixels)
                    self.assertEqual(buffered_pixels["outside"],0,buffered_pixels)
                    # The two warp signs must produce different actual pixels
                    # but the same rectangular clipping and fixed-frame repeatability.
                    warp_hashes=[]
                    for strength in (-80,80):
                        warped=dict(direct_doc,items=[
                            dict(direct_doc["items"][0],screenItem={"cameraId":3,"width":160,"height":90,"warpX":strength}),
                            *direct_doc["items"][1:]])
                        page.evaluate("d=>__worldTest.load(d)",warped)
                        self.assertEqual(canvas.get_attribute("data-screen-mode"),"buffer-warp")
                        self.assertEqual(canvas.get_attribute("data-screen-crop"),"")
                        result=page.evaluate("()=>__worldTest.fixedScreen(true)")
                        self.assertGreater(result["inside"],0,result)
                        self.assertEqual(result["outside"],0,result)
                        self.assertEqual(page.evaluate("()=>__worldTest.fixedScreen(true)"),result)
                        warp_hashes.append(result["hash"])
                    self.assertNotEqual(*warp_hashes)
                    page.evaluate("()=>__worldTest.select(1)")
                    self.assertEqual(page.locator("#screenWarpX").input_value(),"80")
                    before_warp=page.evaluate("()=>__worldTest.snapshot()")
                    self.assertFalse(page.evaluate("()=>__worldTest.apply(JSON.stringify([{match:{id:1},set:{screenItem:{warpX:81}}}]))"))
                    self.assertEqual(page.evaluate("()=>__worldTest.snapshot()"),before_warp)
                    self.assertTrue(page.evaluate("()=>__worldTest.apply(JSON.stringify([{match:{id:1},set:{screenItem:{warpX:0}}}]))"))
                    self.assertEqual(canvas.get_attribute("data-screen-mode"),"direct-planar")
                    page.evaluate("()=>__worldTest.history('undo')")
                    self.assertEqual(page.evaluate("()=>__worldTest.snapshot()"),before_warp)
                    page.evaluate("d=>__worldTest.load(d)",before_warp)
                    self.assertEqual(canvas.get_attribute("data-screen-mode"),"buffer-warp")
                    # Independent vertical warp and combined axes must persist,
                    # use the buffer path, and alter fixed pixels deterministically.
                    both=dict(direct_doc,items=[
                        dict(direct_doc["items"][0],screenItem={"cameraId":3,"width":160,"height":90,"warpX":80,"warpY":-80}),
                        *direct_doc["items"][1:]])
                    page.evaluate("d=>__worldTest.load(d)",both)
                    self.assertEqual(canvas.get_attribute("data-screen-mode"),"buffer-warp")
                    both_pixels=page.evaluate("()=>__worldTest.fixedScreen(true)")
                    self.assertGreater(both_pixels["inside"],0)
                    self.assertEqual(both_pixels["outside"],0)
                    self.assertNotEqual(both_pixels["hash"],warp_hashes[1])
                    self.assertEqual(page.evaluate("()=>__worldTest.fixedScreen(true)"),both_pixels)
                    page.evaluate("()=>__worldTest.select(1)")
                    self.assertEqual(page.locator("#screenWarpY").input_value(),"-80")
                    before_both=page.evaluate("()=>__worldTest.snapshot()")
                    self.assertFalse(page.evaluate("()=>__worldTest.apply(JSON.stringify([{match:{id:1},set:{screenItem:{warpY:81}}}]))"))
                    self.assertEqual(page.evaluate("()=>__worldTest.snapshot()"),before_both)
                    self.assertTrue(page.evaluate("()=>__worldTest.apply(JSON.stringify([{match:{id:1},set:{screenItem:{warpX:0,warpY:0,shape:'ellipse'}}}]))"))
                    self.assertEqual(canvas.get_attribute("data-screen-mode"),"buffer-shape")
                    self.assertEqual(page.locator("#screenShape").input_value(),"ellipse")
                    # Actual Canvas alpha: corners disappear, centre remains opaque.
                    alpha=canvas.evaluate("""c=>{const g=c.getContext('2d'),a=(x,y)=>g.getImageData(x,y,1,1).data[3];return [a(0,0),a(c.width-1,c.height-1),a(Math.floor(c.width/2),Math.floor(c.height/2))];}""")
                    self.assertEqual(alpha,[0,0,255])
                    ellipse_pixels=page.evaluate("()=>__worldTest.fixedScreen(true)")
                    self.assertGreater(ellipse_pixels["inside"],0)
                    self.assertEqual(ellipse_pixels["outside"],0)
                    saved_ellipse=page.evaluate("()=>__worldTest.snapshot()")
                    self.assertFalse(page.evaluate("()=>__worldTest.apply(JSON.stringify([{match:{id:1},set:{screenItem:{shape:'sphere'}}}]))"))
                    self.assertEqual(page.evaluate("()=>__worldTest.snapshot()"),saved_ellipse)
                    page.evaluate("d=>__worldTest.load(d)",saved_ellipse)
                    self.assertEqual(canvas.get_attribute("data-screen-mode"),"buffer-shape")
                    self.assertTrue(page.evaluate("()=>__worldTest.apply(JSON.stringify([{match:{id:1},set:{screenItem:{shape:'rect'}}}]))"))
                    self.assertEqual(canvas.get_attribute("data-screen-mode"),"direct-planar")
                    page.evaluate("d=>__worldTest.load(d)",screen_doc)
                    # A genuine cylinder uses the same projected Canvas for
                    # preview and fixed frames; reset returns to the planar route.
                    curved=dict(direct_doc,items=[
                        dict(direct_doc["items"][0],props={"x":0,"y":0,"scale":100,"rotationY":35},
                             screenItem={"cameraId":3,"width":160,"height":90,"curveAngle":90}),
                        *direct_doc["items"][1:]])
                    page.evaluate("d=>__worldTest.load(d)",curved)
                    self.assertEqual(canvas.get_attribute("data-screen-mode"),"buffer-curve")
                    curved_pixels=page.evaluate("()=>__worldTest.fixedScreen(true)")
                    self.assertGreater(curved_pixels["inside"],0)
                    self.assertEqual(page.evaluate("()=>__worldTest.fixedScreen(true)"),curved_pixels)
                    page.evaluate("()=>__worldTest.select(1)")
                    self.assertEqual(page.locator("#screenCurveAngle").input_value(),"90")
                    saved_curve=page.evaluate("()=>__worldTest.snapshot()")
                    self.assertFalse(page.evaluate("()=>__worldTest.apply(JSON.stringify([{match:{id:1},set:{screenItem:{curveAngle:121}}}]))"))
                    self.assertEqual(page.evaluate("()=>__worldTest.snapshot()"),saved_curve)
                    self.assertTrue(page.evaluate("()=>__worldTest.apply(JSON.stringify([{match:{id:1},set:{screenItem:{curveAngle:0}}}]))"))
                    self.assertNotEqual(canvas.get_attribute("data-screen-mode"),"buffer-curve")
                    self.assertNotEqual(page.evaluate("()=>__worldTest.fixedScreen(true)")["hash"],curved_pixels["hash"])
                    page.evaluate("()=>__worldTest.history('undo')")
                    self.assertEqual(page.evaluate("()=>__worldTest.snapshot()"),saved_curve)
                    page.evaluate("d=>__worldTest.load(d)",saved_curve)
                    self.assertEqual(canvas.get_attribute("data-screen-mode"),"buffer-curve")
                    page.evaluate("d=>__worldTest.load(d)",screen_doc)
                    # Keyed screen: direct -> warped -> curved and back, sampled
                    # independently of editor position and in reverse order.
                    keyed=dict(direct_doc,items=[
                        dict(direct_doc["items"][0],start=0,length=2,screenItem={"cameraId":3,"width":160,"height":90,"keys":[
                            {"time":0,"warpX":0,"warpY":0,"curveAngle":0,"ease":"linear"},
                            {"time":0.5,"warpX":60,"warpY":-40,"curveAngle":0,"ease":"linear"},
                            {"time":1,"warpX":0,"warpY":0,"curveAngle":90,"ease":"linear"},
                            {"time":1.5,"warpX":0,"warpY":0,"curveAngle":0,"ease":"hold"}]}),
                        *[dict(c,start=0,length=2) for c in direct_doc["items"][1:]]])
                    page.evaluate("d=>__worldTest.load(d)",keyed)
                    modes=["direct-planar","buffer-warp","buffer-curve","direct-planar"]
                    samples=[]
                    for at,mode in zip((0,.5,1,1.5),modes):
                        page.evaluate("t=>__worldTest.seek(t)",at)
                        self.assertEqual(canvas.get_attribute("data-screen-mode"),mode)
                        result=page.evaluate("t=>__worldTest.fixedScreen(true,t)",at)
                        self.assertGreater(result["inside"],0)
                        samples.append(result)
                    self.assertEqual(samples[0],samples[3])
                    self.assertNotEqual(samples[0]["hash"],samples[1]["hash"])
                    self.assertNotEqual(samples[0]["hash"],samples[2]["hash"])
                    for i,at in reversed(list(enumerate((0,.5,1,1.5)))):
                        self.assertEqual(page.evaluate("t=>__worldTest.fixedScreen(true,t)",at),samples[i])
                    page.evaluate("()=>__worldTest.seek(.5)")
                    page.evaluate("()=>__worldTest.select(1)")
                    self.assertEqual(page.locator("#screenKeyX").input_value(),"60")
                    before_keys=page.evaluate("()=>__worldTest.snapshot()")
                    self.assertFalse(page.evaluate("()=>__worldTest.apply(JSON.stringify([{match:{id:1},set:{screenItem:{keys:[{time:0,warpX:81,warpY:0,curveAngle:0}]}}}]))"))
                    self.assertEqual(page.evaluate("()=>__worldTest.snapshot()"),before_keys)
                    self.assertTrue(page.evaluate("()=>__worldTest.apply(JSON.stringify([{match:{id:1},set:{screenItem:{keys:[]}}}]))"))
                    self.assertEqual(canvas.get_attribute("data-screen-mode"),"direct-planar")
                    page.evaluate("()=>__worldTest.history('undo')")
                    self.assertEqual(page.evaluate("()=>__worldTest.snapshot()"),before_keys)
                    page.evaluate("d=>__worldTest.load(d)",before_keys)
                    self.assertEqual(page.evaluate("()=>__worldTest.fixedScreen(true,.5)"),samples[1])
                    page.evaluate("d=>__worldTest.load(d)",screen_doc)
                    # Spherical patch is not a planar circle: the vertical
                    # depth changes the projection, and the mode survives keys.
                    sphere=dict(curved,items=[
                        dict(curved["items"][0],screenItem={"cameraId":3,"width":160,"height":90,"curveAngle":120,"curveMode":"sphere","shape":"ellipse"}),
                        *curved["items"][1:]])
                    page.evaluate("d=>__worldTest.load(d)",sphere)
                    self.assertEqual(canvas.get_attribute("data-screen-mode"),"buffer-sphere")
                    sphere_pixels=page.evaluate("()=>__worldTest.fixedScreen(true)")
                    self.assertGreater(sphere_pixels["inside"],0)
                    self.assertEqual(page.evaluate("()=>__worldTest.fixedScreen(true)"),sphere_pixels)
                    page.evaluate("()=>__worldTest.select(1)")
                    self.assertEqual(page.locator("#screenCurveMode").input_value(),"sphere")
                    saved_sphere=page.evaluate("()=>__worldTest.snapshot()")
                    self.assertFalse(page.evaluate("()=>__worldTest.apply(JSON.stringify([{match:{id:1},set:{screenItem:{curveMode:'invalid'}}}]))"))
                    self.assertEqual(page.evaluate("()=>__worldTest.snapshot()"),saved_sphere)
                    self.assertTrue(page.evaluate("()=>__worldTest.apply(JSON.stringify([{match:{id:1},set:{screenItem:{curveMode:'cylinder'}}}]))"))
                    self.assertEqual(canvas.get_attribute("data-screen-mode"),"buffer-curve")
                    self.assertNotEqual(page.evaluate("()=>__worldTest.fixedScreen(true)")["hash"],sphere_pixels["hash"])
                    page.evaluate("()=>__worldTest.history('undo')")
                    self.assertEqual(page.evaluate("()=>__worldTest.snapshot()"),saved_sphere)
                    page.evaluate("d=>__worldTest.load(d)",saved_sphere)
                    self.assertEqual(canvas.get_attribute("data-screen-mode"),"buffer-sphere")
                    self.assertTrue(page.evaluate("()=>__worldTest.apply(JSON.stringify([{match:{id:1},set:{screenItem:{keys:[{time:0,warpX:0,warpY:0,curveAngle:0},{time:.5,warpX:0,warpY:0,curveAngle:120}]}}}]))"))
                    page.evaluate("()=>__worldTest.seek(0)")
                    self.assertEqual(canvas.get_attribute("data-screen-mode"),"buffer-shape")
                    page.evaluate("()=>__worldTest.seek(.5)")
                    self.assertEqual(canvas.get_attribute("data-screen-mode"),"buffer-sphere")
                    self.assertEqual(page.evaluate("()=>__worldTest.fixedScreen(true,.5)")["hash"],sphere_pixels["hash"])
                    page.evaluate("d=>__worldTest.load(d)",screen_doc)
                    # Full globe at zero bend is still a sphere; rotating
                    # the longitude map must change the visible pixels.
                    globe=dict(curved,items=[
                        dict(curved["items"][0],props={"x":0,"y":0,"scale":100,"rotationY":0},
                             screenItem={"cameraId":3,"width":160,"height":90,"curveMode":"globe"}),
                        *curved["items"][1:]])
                    page.evaluate("d=>__worldTest.load(d)",globe)
                    self.assertEqual(canvas.get_attribute("data-screen-mode"),"buffer-globe")
                    globe_pixels=page.evaluate("()=>__worldTest.fixedScreen(true)")
                    self.assertGreater(globe_pixels["inside"],0)
                    self.assertEqual(globe_pixels["outside"],0)
                    self.assertEqual(page.evaluate("()=>__worldTest.fixedScreen(true)"),globe_pixels)
                    page.evaluate("()=>__worldTest.select(1)")
                    self.assertEqual(page.locator("#screenCurveMode").input_value(),"globe")
                    self.assertTrue(page.locator("#screenCurveAngle").is_disabled())
                    saved_globe=page.evaluate("()=>__worldTest.snapshot()")
                    self.assertTrue(page.evaluate("()=>__worldTest.apply(JSON.stringify([{match:{id:1},set:{props:{rotationY:60}}}]))"))
                    self.assertNotEqual(page.evaluate("()=>__worldTest.fixedScreen(true)")["hash"],globe_pixels["hash"])
                    page.evaluate("()=>__worldTest.history('undo')")
                    self.assertEqual(page.evaluate("()=>__worldTest.snapshot()"),saved_globe)
                    page.evaluate("d=>__worldTest.load(d)",saved_globe)
                    self.assertEqual(canvas.get_attribute("data-screen-mode"),"buffer-globe")
                    self.assertTrue(page.evaluate("()=>__worldTest.apply(JSON.stringify([{match:{id:1},set:{screenItem:{curveMode:'cylinder'}}}]))"))
                    self.assertEqual(canvas.get_attribute("data-screen-mode"),"direct-planar")
                    page.evaluate("d=>__worldTest.load(d)",screen_doc)
                    # A perspective camera at the sphere centre sees its
                    # inward surface. The exterior geometry and old settings remain.
                    inside=dict(globe,items=[
                        dict(globe["items"][0],screenItem={"cameraId":3,"width":320,"height":320,"curveMode":"globeInside"}),
                        *globe["items"][1:],
                        dict(base,id=9,layer=1,worldId=1,kind="camera",text="Inside camera",name="Inside camera",props={},cameraItem={"projection":"perspective","x":0,"y":0,"z":0,"rotationX":0,"rotationY":180,"rotationZ":0,"zoom":100,"fov":90})])
                    page.evaluate("d=>__worldTest.load(d)",inside)
                    self.assertEqual(canvas.get_attribute("data-screen-mode"),"buffer-globe-inside")
                    inside_pixels=page.evaluate("()=>__worldTest.fixedScreen(true,0)")
                    self.assertGreater(inside_pixels["inside"],0)
                    self.assertEqual(page.evaluate("()=>__worldTest.fixedScreen(true,0)"),inside_pixels)
                    page.evaluate("()=>__worldTest.select(1)")
                    self.assertEqual(page.locator("#screenCurveMode").input_value(),"globeInside")
                    self.assertTrue(page.locator("#screenCurveAngle").is_disabled())
                    saved_inside=page.evaluate("()=>__worldTest.snapshot()")
                    self.assertTrue(page.evaluate("()=>__worldTest.apply(JSON.stringify([{match:{id:9},set:{cameraItem:{rotationY:0}}}]))"))
                    self.assertNotEqual(page.evaluate("()=>__worldTest.fixedScreen(true,0)")["hash"],inside_pixels["hash"])
                    page.evaluate("()=>__worldTest.history('undo')")
                    self.assertEqual(page.evaluate("()=>__worldTest.snapshot()"),saved_inside)
                    page.evaluate("d=>__worldTest.load(d)",saved_inside)
                    self.assertEqual(page.evaluate("()=>__worldTest.fixedScreen(true,0)"),inside_pixels)
                    page.evaluate("d=>__worldTest.load(d)",screen_doc)
                    # Radial distortion uses a separate buffer, and zero
                    # strengths return to the original direct route.
                    page.evaluate("d=>__worldTest.load(d)",direct_doc)
                    plain=page.evaluate("()=>__worldTest.fixedScreen(true)")
                    self.assertTrue(page.evaluate("()=>__worldTest.apply(JSON.stringify([{match:{id:1},set:{screenItem:{fish:80,twist:0}}}]))"))
                    self.assertEqual(canvas.get_attribute("data-screen-mode"),"buffer-radial")
                    fish_pixels=page.evaluate("()=>__worldTest.fixedScreen(true)")
                    self.assertGreater(fish_pixels["inside"],0)
                    self.assertNotEqual(fish_pixels["hash"],plain["hash"])
                    self.assertEqual(fish_pixels["outside"],0)
                    self.assertTrue(page.evaluate("()=>__worldTest.apply(JSON.stringify([{match:{id:1},set:{screenItem:{twist:80}}}]))"))
                    radial_pixels=page.evaluate("()=>__worldTest.fixedScreen(true)")
                    self.assertNotEqual(radial_pixels["hash"],fish_pixels["hash"])
                    self.assertEqual(page.evaluate("()=>__worldTest.fixedScreen(true)"),radial_pixels)
                    page.evaluate("()=>__worldTest.select(1)")
                    self.assertEqual(page.locator("#screenFish").input_value(),"80")
                    self.assertEqual(page.locator("#screenTwist").input_value(),"80")
                    saved_radial=page.evaluate("()=>__worldTest.snapshot()")
                    self.assertFalse(page.evaluate("()=>__worldTest.apply(JSON.stringify([{match:{id:1},set:{screenItem:{twist:81}}}]))"))
                    self.assertEqual(page.evaluate("()=>__worldTest.snapshot()"),saved_radial)
                    self.assertTrue(page.evaluate("()=>__worldTest.apply(JSON.stringify([{match:{id:1},set:{screenItem:{fish:0,twist:0}}}]))"))
                    self.assertEqual(canvas.get_attribute("data-screen-mode"),"direct-planar")
                    self.assertEqual(page.evaluate("()=>__worldTest.fixedScreen(true)"),plain)
                    page.evaluate("()=>__worldTest.history('undo')")
                    self.assertEqual(page.evaluate("()=>__worldTest.snapshot()"),saved_radial)
                    page.evaluate("d=>__worldTest.load(d)",saved_radial)
                    self.assertEqual(page.evaluate("()=>__worldTest.fixedScreen(true)"),radial_pixels)
                    page.evaluate("d=>__worldTest.load(d)",screen_doc)
                    # Same camera, different projected densities: do not reuse
                    # one fixed-resolution cache entry for both screen items.
                    dual_doc=dict(screen_doc,items=screen_doc["items"]+[
                        dict(screen_doc["items"][0],id=8,layer=1,props={"scale":50})])
                    page.evaluate("d=>__worldTest.load(d)",dual_doc)
                    dimensions=page.evaluate("""()=>[1,8].map(id=>{
                        const c=document.querySelector('canvas[data-screen-id="'+id+'"]');
                        return [c.width,c.height];
                    })""")
                    for full,half in zip(*dimensions):
                        self.assertGreater(full,1,dimensions)
                        self.assertLessEqual(abs(2*half-full),2,dimensions)
                    page.evaluate("d=>__worldTest.load(d)",screen_doc)
                    self.assertEqual(page.locator("canvas[data-screen-id]").count(),1)
                    # Screen far larger than the viewport: retain visible UVs,
                    # not a downscaled image of the entire linked camera.
                    zoom_doc=dict(screen_doc,items=[
                        dict(screen_doc["items"][0],props={"x":0,"y":0,"scale":100},
                             screenItem={"cameraId":3,"width":6400,"height":3600}),
                        dict(screen_doc["items"][1],text="H",props={"x":0,"y":0,"fontSize":12}),
                        *screen_doc["items"][2:]])
                    page.evaluate("d=>__worldTest.load(d)",zoom_doc)
                    crop=canvas.evaluate("""c=>({crop:JSON.parse(c.dataset.screenCrop||"null"),
                        width:c.width,height:c.height,status:c.dataset.screenStatus})""")
                    self.assertIsNotNone(crop["crop"],crop)
                    self.assertEqual(crop["width"],crop["crop"]["width"],crop)
                    self.assertEqual(crop["height"],crop["crop"]["height"],crop)
                    self.assertGreater(crop["crop"]["fullWidth"],4096,crop)
                    self.assertLess(crop["width"],crop["crop"]["fullWidth"],crop)
                    self.assertNotIn("解像度上限",crop["status"],crop)
                    self.assertTrue(canvas.evaluate("c=>{const d=c.getContext('2d').getImageData(0,0,c.width,c.height).data;return d.some((v,i)=>i%4!==3&&v>0)}"))
                    page.evaluate("d=>__worldTest.load(d)",screen_doc)
                    self.assertEqual(canvas.get_attribute("data-screen-crop"),"")
                    # A huge offscreen plane must not consume a feed buffer or
                    # reject fixed output; moving it back must restore pixels.
                    for opacity in (50,100):
                        offscreen=dict(zoom_doc,items=[
                            dict(zoom_doc["items"][0],props={"x":10000,"y":0,"scale":100,"opacity":opacity}),
                            *zoom_doc["items"][1:]])
                        page.evaluate("d=>__worldTest.load(d)",offscreen)
                        self.assertEqual(canvas.get_attribute("data-screen-mode"),"culled")
                        self.assertEqual(canvas.evaluate("c=>[c.width,c.height]"),[1,1])
                        self.assertEqual(page.evaluate("()=>__worldTest.fixedScreen()"),{"inside":0,"outside":0})
                    page.evaluate("d=>__worldTest.load(d)",direct_doc)
                    self.assertEqual(canvas.get_attribute("data-screen-mode"),"direct-planar")
                    self.assertGreater(page.evaluate("()=>__worldTest.fixedScreen()")["inside"],0)
                    page.evaluate("d=>__worldTest.load(d)",screen_doc)
                    page.evaluate("()=>__worldTest.select(1)")
                    self.assertEqual(page.locator("#screenCamera").input_value(),"3")
                    page.evaluate("()=>{const e=document.getElementById('screenCamera');e.value='';e.dispatchEvent(new Event('change'));}")
                    self.assertIsNone(page.evaluate("()=>__worldTest.snapshot().items.find(c=>c.id===1).screenItem.cameraId"))
                    self.assertIn("未接続",canvas.get_attribute("data-screen-status"))
                    page.evaluate("()=>__worldTest.history('undo')")
                    self.assertEqual(page.evaluate("()=>__worldTest.snapshot().items.find(c=>c.id===1).screenItem.cameraId"),3)
                    saved=page.evaluate("()=>__worldTest.snapshot()")
                    page.evaluate("d=>__worldTest.load(d)",saved)
                    self.assertIn("W2 / camera #3",canvas.get_attribute("data-screen-status"))
                    # W1 -> W2 -> W3: nested screen must show W3 pixels; W4 is unused.
                    nested_doc=dict(screen_doc,items=[
                        dict(screen_doc["items"][0]),
                        dict(screen_doc["items"][2]),
                        dict(base,id=4,layer=8,worldId=2,kind="screen",text="Nested",name="Nested",props={},screenItem={"cameraId":5,"width":320,"height":180}),
                        dict(base,id=5,layer=14,worldId=3,kind="camera",text="W3 camera",name="W3 camera",props={},cameraItem={"projection":"orthographic","x":0,"y":0,"z":2000,"rotationX":0,"rotationY":0,"rotationZ":0,"zoom":100,"fov":45}),
                        dict(base,id=6,layer=15,worldId=3,text="NESTED FEED",props={"x":0,"y":0,"fontSize":28,"color":"#ff0000"}),
                        dict(base,id=7,layer=21,worldId=4,text="UNUSED",props={"x":0,"y":0,"fontSize":28,"color":"#00ff00"})])
                    page.evaluate("d=>__worldTest.load(d)",nested_doc)
                    def feed_colors():
                        return canvas.evaluate("c=>{const d=c.getContext('2d').getImageData(0,0,c.width,c.height).data;let red=0,green=0;for(let i=0;i<d.length;i+=4){if(d[i]>d[i+1]+20)red++;if(d[i+1]>d[i]+20)green++;}return {red,green};}")
                    colors=feed_colors()
                    self.assertGreater(colors["red"],0)
                    self.assertEqual(colors["green"],0)
                    self.assertEqual(page.locator("canvas[data-screen-id]").count(),1)
                    # The same conservative culling also applies to nested feeds.
                    nested_off=dict(nested_doc,items=[
                        dict(c,props={"x":10000,"y":0,"scale":100},screenItem={"cameraId":5,"width":6400,"height":3600}) if c["id"]==4 else c
                        for c in nested_doc["items"]])
                    page.evaluate("d=>__worldTest.load(d)",nested_off)
                    self.assertNotIn("未対応",canvas.get_attribute("data-screen-status"))
                    self.assertEqual(feed_colors(),{"red":0,"green":0})
                    self.assertEqual(page.evaluate("()=>__worldTest.fixedScreen()"),{"inside":0,"outside":0})
                    page.evaluate("d=>__worldTest.load(d)",nested_doc)
                    self.assertGreater(feed_colors()["red"],0)
                    # W1 -> W2 -> W1: black fallback, without recursion.
                    cycle_doc=dict(nested_doc,items=[c for c in nested_doc["items"] if c["id"] not in (5,6,7)])
                    cycle_doc["items"]=[dict(c,screenItem={"cameraId":8,"width":320,"height":180}) if c["id"]==4 else c for c in cycle_doc["items"]]
                    cycle_doc["items"].append(dict(base,id=8,layer=1,worldId=1,kind="camera",text="W1 camera",name="W1 camera",props={},cameraItem={"projection":"orthographic","x":0,"y":0,"z":2000,"rotationX":0,"rotationY":0,"rotationZ":0,"zoom":100,"fov":45}))
                    page.evaluate("d=>__worldTest.load(d)",cycle_doc)
                    self.assertIn("循環参照",canvas.get_attribute("data-screen-status"))
                    self.assertEqual(feed_colors(),{"red":0,"green":0})
                    page.evaluate("d=>__worldTest.load(d)",saved)
                    # JSON editing uses the same native data and history as the inspector.
                    before=page.evaluate("()=>__worldTest.snapshot()")
                    self.assertTrue(page.evaluate("()=>__worldTest.apply(JSON.stringify([{match:{kind:'screen',id:1},set:{screenItem:{cameraId:null,width:160}}}]))"))
                    self.assertEqual(page.evaluate("()=>__worldTest.snapshot().items.find(c=>c.id===1).screenItem"),{"cameraId":None,"width":160,"height":180})
                    page.evaluate("()=>__worldTest.history('undo')")
                    self.assertEqual(page.evaluate("()=>__worldTest.snapshot()"),before)
                    page.evaluate("()=>__worldTest.history('redo')")
                    self.assertIsNone(page.evaluate("()=>__worldTest.snapshot().items.find(c=>c.id===1).screenItem.cameraId"))
                    page.evaluate("()=>__worldTest.history('undo')")
                    for invalid in ({"width":0},{"height":16385},{"cameraId":2},{"cameraId":999},{"unknown":True}):
                        self.assertFalse(page.evaluate("s=>__worldTest.apply(JSON.stringify([{match:{id:1},set:{screenItem:s}}]))",invalid))
                        self.assertEqual(page.evaluate("()=>__worldTest.snapshot()"),before)
                    self.assertFalse(page.evaluate("()=>__worldTest.apply(JSON.stringify([{match:{id:2},set:{screenItem:{cameraId:3}}}]))"))
                    self.assertEqual(page.evaluate("()=>__worldTest.snapshot()"),before)
                    self.assertTrue(page.evaluate("()=>__worldTest.apply(JSON.stringify([{addScreens:[{name:'Second feed',start:0,length:2,layer:1,screenItem:{cameraId:3,width:80,height:45}}]}]))"))
                    added=page.evaluate("()=>__worldTest.snapshot().items.find(c=>c.name==='Second feed')")
                    self.assertEqual(added["screenItem"],{"cameraId":3,"width":80,"height":45})
                    self.assertEqual(added["worldId"],1)
                    page.evaluate("()=>__worldTest.history('undo')")
                    self.assertEqual(page.evaluate("()=>__worldTest.snapshot()"),before)
                    page.evaluate("()=>__worldTest.history('redo')")
                    self.assertEqual(page.evaluate("()=>__worldTest.snapshot().items.find(c=>c.name==='Second feed').screenItem"),added["screenItem"])
                    page.evaluate("d=>__worldTest.load(d)",doc)
                    self.assertEqual(page.locator(".tlworld").count(),1)
                    self.assertEqual(page.evaluate("()=>__worldTest.snapshot().items.map(c=>c.worldId)"),[1,1])
                    self.assertTrue(page.evaluate("()=>__worldTest.apply(JSON.stringify([{setTimelineWorlds:{starts:[0,4]}}]))"))
                    self.assertEqual(page.locator(".tlworld").count(),2)
                    # The overlay host must not expand to the full stage height.
                    scroll=page.locator("#tlScroll")
                    metrics=scroll.evaluate("""e=>({height:e.clientHeight,content:e.scrollHeight,
                        bottom:e.getBoundingClientRect().bottom,
                        timelineBottom:e.closest('.timeline').getBoundingClientRect().bottom})""")
                    self.assertGreater(metrics["height"],0)
                    self.assertGreater(metrics["content"],metrics["height"])
                    self.assertLessEqual(metrics["bottom"],metrics["timelineBottom"]+1)
                    scroll.evaluate("e=>{e.scrollTop=e.scrollHeight;}")
                    self.assertGreater(scroll.evaluate("e=>e.scrollTop"),0)
                    scroll.evaluate("e=>{e.scrollTop=0;}")
                    if not mobile:
                        scroll.hover()
                        page.keyboard.down("Shift")
                        try:
                            page.mouse.wheel(0,120)
                            page.wait_for_function("document.getElementById('tlScroll').scrollTop>0")
                        finally:
                            page.keyboard.up("Shift")
                        scroll.evaluate("e=>{e.scrollTop=0;}")
                    before=page.evaluate("()=>__worldTest.snapshot()")
                    self.assertEqual([c["worldId"] for c in before["items"]],[1,2])
                    self.assertEqual(page.evaluate("()=>__worldTest.query().map(c=>c.worldId)"),[1,2])
                    button=page.locator('[data-world-action="toggle"][data-world-start="0"]')
                    if mobile:button.tap()
                    else:button.click()
                    page.wait_for_function("document.querySelectorAll('.tlrow.worldCollapsed').length===4")
                    self.assertEqual(page.locator(".tlrow.worldCollapsed").count(),4)
                    self.assertEqual(button.get_attribute("aria-expanded"),"false")
                    self.assertEqual(page.evaluate("()=>__worldTest.snapshot()"),before)
                    if mobile:button.tap()
                    else:button.click()
                    page.wait_for_function("document.querySelectorAll('.tlrow.worldCollapsed').length===0")
                    self.assertEqual(page.locator(".tlrow.worldCollapsed").count(),0)
                    self.assertEqual(page.evaluate("()=>__worldTest.validate(__worldTest.snapshot()).timelineWorldStarts"),[0,4])
                    page.evaluate("()=>__worldTest.history('undo')")
                    self.assertEqual(page.locator(".tlworld").count(),1)
                    self.assertEqual(page.evaluate("()=>__worldTest.snapshot().items.map(c=>c.worldId)"),[1,1])
                    page.evaluate("()=>__worldTest.history('redo')")
                    self.assertEqual(page.locator(".tlworld").count(),2)
                    self.assertEqual(page.evaluate("()=>__worldTest.snapshot().items.map(c=>c.worldId)"),[1,2])
                    self.assertTrue(page.evaluate("()=>__worldTest.apply(JSON.stringify([{setTimelineWorlds:{starts:[0,3,6,9]}}]))"))
                    self.assertEqual(page.locator(".tlworld").count(),4)
                    # At four worlds the standard layout hides creation/configuration controls.
                    self.assertEqual(page.locator('[data-world-action="add"]').count(),0)
                    self.assertEqual(page.locator('[data-world-action="configure"]').count(),0)
                    before=page.evaluate("()=>__worldTest.snapshot()")
                    self.assertFalse(page.evaluate("()=>__worldTest.apply(JSON.stringify([{setTimelineWorlds:{starts:[0,2,4,6,8]}}]))"))
                    self.assertEqual(page.evaluate("()=>__worldTest.snapshot()"),before)
                    page.evaluate("()=>__worldTest.history('undo')")
                    self.assertEqual(page.locator('[data-world-action="add"]').count(),1)
                    self.assertTrue(page.locator('[data-world-action="add"]').is_enabled())
                    self.assertEqual(page.locator('[data-world-action="configure"]').count(),1)
                    saved=page.evaluate("()=>__worldTest.snapshot()")
                    page.evaluate("d=>__worldTest.load(d)",saved)
                    self.assertEqual(page.evaluate("()=>__worldTest.snapshot().items.map(c=>c.worldId)"),[1,2])
                    self.assertTrue(page.evaluate("()=>__worldTest.apply(JSON.stringify([{match:{id:1},set:{layer:5}}]))"))
                    self.assertEqual(page.evaluate("()=>__worldTest.snapshot().items.map(c=>c.worldId)"),[2,2])
                    page.evaluate("()=>__worldTest.history('undo')")
                    self.assertEqual(page.evaluate("()=>__worldTest.snapshot().items.map(c=>c.worldId)"),[1,2])
                    page.evaluate("()=>__worldTest.history('redo')")
                    self.assertEqual(page.evaluate("()=>__worldTest.snapshot().items.map(c=>c.worldId)"),[2,2])
                    page.evaluate("d=>__worldTest.load(d)",doc)
                    self.assertTrue(page.evaluate("()=>__worldTest.apply(JSON.stringify([{setTimelineWorlds:{starts:[0,4]}}]))"))
                    self.assertTrue(page.evaluate("()=>__worldTest.apply(JSON.stringify([{splitWorld:{id:1,time:1,worldId:2}}]))"))
                    split=page.evaluate("()=>__worldTest.snapshot()")
                    self.assertEqual(len(split["items"]),2)
                    self.assertEqual(split["items"][0]["worldMoves"],[{"at":1,"layer":4,"worldId":2}])
                    self.assertEqual((split["items"][0]["start"],split["items"][0]["length"]),(0,2))
                    self.assertEqual(page.locator('.tlclip[data-id="1"][data-world-segment]').count(),2)
                    portal=page.locator('.tlclip[data-id="1"] .portalOut')
                    entry=page.locator('.tlclip[data-id="1"] .portalIn')
                    nav=page.evaluate("()=>__worldTest.nav()")
                    # Light-only Canvas 2D pixels. Reveal the source before reading.
                    portal.scroll_into_view_if_needed()
                    page.evaluate("()=>{document.getElementById('tlScroll').scrollLeft=0;}")
                    page.wait_for_function("()=>{const p=__worldTest.portalPixels();return p&&p.red>0;}")
                    first=page.evaluate("()=>__worldTest.portalPixels()")
                    self.assertEqual(page.locator(".worldPortal svg").count(),0)
                    self.assertEqual(page.locator("#worldPortalCanvas").count(),1)
                    self.assertEqual(portal.evaluate("e=>getComputedStyle(e).backgroundColor"),"rgba(0, 0, 0, 0)")
                    self.assertEqual(portal.locator(".worldPortalLabel").evaluate("e=>getComputedStyle(e).color"),"rgb(255, 228, 235)")
                    self.assertEqual(entry.locator(".worldPortalLabel").evaluate("e=>getComputedStyle(e).color"),"rgb(214, 247, 255)")
                    second=page.evaluate("()=>__worldTest.portalPixels(.31)")
                    self.assertNotEqual(first["hash"],second["hash"])
                    self.assertGreater(second["red"],0)
                    self.assertFalse(page.evaluate("()=>!!document.getElementById('worldPortalCanvas').getContext('webgl')"))
                    entry.scroll_into_view_if_needed()
                    page.wait_for_function("()=>{const p=__worldTest.portalPixels();return p&&p.blue>0;}")
                    self.assertEqual(page.evaluate("()=>__worldTest.snapshot()"),split)
                    page.evaluate("()=>{document.getElementById('tlScroll').scrollLeft=0;}")
                    if mobile:entry.tap()
                    else:entry.click()
                    self.assertEqual(page.evaluate("()=>__worldTest.nav().layer"),1)
                    if mobile:portal.tap()
                    else:portal.click()
                    self.assertEqual(page.evaluate("()=>__worldTest.nav().layer"),4)
                    self.assertEqual(page.evaluate("()=>__worldTest.nav().position"),nav["position"])
                    page.evaluate("()=>__worldTest.history('undo')")
                    self.assertNotIn("worldMoves",page.evaluate("()=>__worldTest.snapshot()")["items"][0])
                    page.evaluate("()=>__worldTest.history('redo')")
                    self.assertEqual(page.evaluate("()=>__worldTest.snapshot()")["items"][0]["worldMoves"],split["items"][0]["worldMoves"])
                    page.evaluate("d=>__worldTest.load(d)",split)
                    self.assertEqual(page.locator('.tlclip[data-id="1"][data-world-segment]').count(),2)
                    context.close()
                # Compare actual fixed Chromium output of the same scene with/without metadata.
                frames=[]
                for starts in (None,[0,4],"portal"):
                    page=browser.new_page(viewport={"width":800,"height":600},service_workers="block")
                    page.route("**/*",route_static)
                    page.goto(prefix+"?offlineRender=1",wait_until="domcontentloaded")
                    project=dict(doc)
                    if starts is not None:
                        project["timelineWorldStarts"]=[0,4] if starts=="portal" else starts
                        project["items"]=[dict(c,worldId=1 if c["layer"]<4 else 2) for c in doc["items"]]
                        if starts=="portal":project["items"][0]["worldMoves"]=[{"at":1,"layer":4,"worldId":2}]
                    page.evaluate("d=>TokieOfflineFrames.init(d,320,180)",project)
                    page.evaluate("()=>TokieOfflineFrames.frameAt(.5)")
                    frames.append(page.screenshot(clip={"x":0,"y":0,"width":320,"height":180},animations="disabled"))
                    page.close()
                self.assertEqual(frames[0],frames[1])
                self.assertEqual(frames[0],frames[2])
                # Real offline frame endpoint, nested text feed, deterministic seek.
                page=browser.new_page(viewport={"width":800,"height":600},service_workers="block")
                page.route("**/*",route_static)
                page.goto(prefix+"?offlineRender=1",wait_until="domcontentloaded")
                fixed=dict(nested_doc,items=[dict(c) for c in nested_doc["items"]])
                # Source text ends before the linked screens/cameras.
                next(c for c in fixed["items"] if c["id"]==6)["length"]=1
                page.evaluate("d=>TokieOfflineFrames.init(d,320,180)",fixed)
                def capture_at(at):
                    page.evaluate("t=>TokieOfflineFrames.frameAt(t)",at)
                    return page.locator("#tlPreview").screenshot(animations="disabled")
                from PIL import Image
                from io import BytesIO
                def red_pixels(data):
                    return sum(r>g+20 and r>b+20 for r,g,b in Image.open(BytesIO(data)).convert("RGB").getdata())
                first=capture_at(.5)
                self.assertGreater(red_pixels(first),0)
                self.assertEqual(red_pixels(capture_at(1.5)),0)
                self.assertEqual(first,capture_at(.5))
                page.close()
                # Explicit cycle fallback is allowed, unlike unavailable pixels.
                page=browser.new_page(viewport={"width":800,"height":600},service_workers="block")
                page.route("**/*",route_static)
                page.goto(prefix+"?offlineRender=1",wait_until="domcontentloaded")
                page.evaluate("d=>TokieOfflineFrames.init(d,320,180)",cycle_doc)
                page.evaluate("()=>TokieOfflineFrames.frameAt(.5)")
                self.assertIn("循環参照",page.locator("canvas[data-screen-id='1']").get_attribute("data-screen-status"))
                page.close()
                # Unsupported effects must fail before frame capture.
                page=browser.new_page(viewport={"width":800,"height":600},service_workers="block")
                page.route("**/*",route_static)
                page.goto(prefix+"?offlineRender=1",wait_until="domcontentloaded")
                invalid=dict(fixed,items=[dict(c) for c in fixed["items"]])
                next(c for c in invalid["items"] if c["kind"]=="camera")["cameraItem"]={"projection":"orthographic","x":0,"y":0,"z":2000,"rotationX":0,"rotationY":0,"rotationZ":0,"zoom":100,"fov":45,"dofBlur":10}
                from playwright.sync_api import Error as PlaywrightError
                with self.assertRaisesRegex(PlaywrightError,"未対応カメラ設定"):
                    page.evaluate("d=>TokieOfflineFrames.init(d,320,180)",invalid)
                page.close()
            finally:
                browser.close()

if __name__=="__main__":
    unittest.main()
