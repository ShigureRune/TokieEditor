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
                bridge="globalThis.__worldTest={load:d=>nativeInstall(nativeValidate(d)),apply:s=>applyCodeText(s,false),snapshot:()=>nativeSnapshot(),query:()=>clips.map(tokieQueryItem),nav:()=>({layer,position,selected}),validate:d=>nativeValidate(d),history:d=>applyCodeHistory(d)};\n"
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
                    page.evaluate("d=>__worldTest.load(d)",doc)
                    self.assertEqual(page.locator(".tlworld").count(),1)
                    self.assertEqual(page.evaluate("()=>__worldTest.snapshot().items.map(c=>c.worldId)"),[1,1])
                    self.assertTrue(page.evaluate("()=>__worldTest.apply(JSON.stringify([{setTimelineWorlds:{starts:[0,4]}}]))"))
                    self.assertEqual(page.locator(".tlworld").count(),2)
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
                    self.assertTrue(page.locator('[data-world-action="add"]').is_disabled())
                    before=page.evaluate("()=>__worldTest.snapshot()")
                    self.assertFalse(page.evaluate("()=>__worldTest.apply(JSON.stringify([{setTimelineWorlds:{starts:[0,2,4,6,8]}}]))"))
                    self.assertEqual(page.evaluate("()=>__worldTest.snapshot()"),before)
                    page.evaluate("()=>__worldTest.history('undo')")
                    self.assertFalse(page.locator('[data-world-action="add"]').is_disabled())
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
                    # The portal is a solid half-cylinder with a separately projected curved wall.
                    # A split navigates to the destination; reveal the source before checking its culled SVG.
                    portal.scroll_into_view_if_needed()
                    page.evaluate("()=>{const s=document.getElementById('tlScroll');s.scrollLeft=0;}")
                    face=portal.locator(".worldPortalFace")
                    page.wait_for_function("()=>{const f=document.querySelector('.portalOut .worldPortalFace');return f?.getAttribute('d')?.length>100&&getComputedStyle(f).visibility==='visible';}")
                    before_path=face.get_attribute("d")
                    wall=portal.locator(".worldPortalSide")
                    before_wall=wall.get_attribute("d")
                    self.assertTrue(before_wall and len(before_wall)>100)
                    self.assertNotEqual(before_path,before_wall)
                    self.assertEqual(portal.locator(".worldPortalFacet").count(),24)
                    self.assertEqual(portal.evaluate("e=>getComputedStyle(e).backgroundColor"),"rgba(0, 0, 0, 0)")
                    # Colors are direction-specific, including the matching glow and particles.
                    for button,colors in ((entry,("rgb(94, 220, 255)","rgb(184, 241, 255)","rgb(59, 184, 255)","rgb(224, 250, 255)")),(portal,("rgb(255, 106, 142)","rgb(255, 179, 196)","rgb(255, 79, 122)","rgb(255, 224, 232)"))):
                        self.assertEqual(tuple(button.evaluate("e=>{const face=getComputedStyle(e.querySelector('.worldPortalFace'));return [face.fill,face.stroke,getComputedStyle(e.querySelector('.worldPortalGlow')).stroke,getComputedStyle(e.querySelector('.worldPortalParticles')).fill];}")),colors)
                    page.evaluate("()=>{document.getElementById('tlScroll').scrollLeft=24;}")
                    page.evaluate("()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))")
                    self.assertEqual(face.get_attribute("d"),before_path)
                    self.assertEqual(wall.get_attribute("d"),before_wall)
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
            finally:
                browser.close()

if __name__=="__main__":
    unittest.main()
