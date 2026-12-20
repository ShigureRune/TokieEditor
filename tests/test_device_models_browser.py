"""Initial device models in the editor and fixed-frame compositor."""
import os
import shutil
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "scripts"))
import render_browser


class DeviceModelsBrowserTests(unittest.TestCase):
    def test_visibility_history_and_fixed_frame(self):
        try:
            from playwright.sync_api import sync_playwright
        except ImportError:
            if os.environ.get("TOKIE_REQUIRE_BROWSER_TEST") == "1":
                raise
            self.skipTest("Playwright unavailable")
        edge = Path("C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe")
        executable = str(edge) if edge.is_file() else shutil.which("chromium")
        prefix = "http://127.0.0.1:8765/"

        def serve(route):
            url = route.request.url
            path = render_browser.local_static(url[len(prefix):].split("?", 1)[0]) if url.startswith(prefix) else None
            if not path:
                route.abort()
            elif path.name == "index.html":
                html = path.read_text(encoding="utf-8")
                marker = "setupOfflineFrames();\nsetupPerformance();"
                bridge = """globalThis.__deviceTest={
                  load:d=>nativeInstall(nativeValidate(d)), snapshot:()=>nativeSnapshot(),
                  select:id=>select(clips.find(c=>c.id===id),true),
                  apply:s=>applyCodeText(s,false),
                  preview:()=>lastRenderedPlaneIds.has(1),
                  variant:(d,kind)=>{
                    const next=structuredClone(d),c=next.items[0];c.kind=kind;
                    if(kind==='camera')c.cameraItem={...TokieCamera.defaultItem(),z:0};
                    if(kind==='light')c.light=TokieLights.createNew('spot');
                    if(kind==='screen')c.screenItem={cameraId:null,width:120,height:80};
                    if(kind==='speaker')c.audioPatch={microphoneId:null};
                    c.deviceModelVisible=true;nativeInstall(nativeValidate(next));
                  },
                  feed:(d,visible)=>{
                    const next=structuredClone(d),base=next.items[0];
                    next.items=[
                      {...base,kind:'screen',screenItem:{cameraId:2,width:240,height:135}},
                      {...base,id:2,kind:'camera',layer:7,cameraItem:TokieCamera.defaultItem()},
                      {...base,id:3,kind:'microphone',layer:8,deviceModelVisible:visible}
                    ];
                    nativeInstall(nativeValidate(next));
                  },
                  frame:async()=>{
                    const canvas=document.createElement('canvas');canvas.width=320;canvas.height=180;
                    const ctx=canvas.getContext('2d'),pool=new Map();
                    try{
                      for(let i=0;i<64;i++){
                        if(paintFixedScreenFrame(ctx,clips, new Map(),0,pool))
                          return Array.from(ctx.getImageData(0,0,320,180).data);
                        await settleScreenSolids(pool);
                      }
                      throw Error('frame did not settle');
                    }finally{clearScreenSolids(pool);}
                  }
                };\n"""
                route.fulfill(content_type="text/html; charset=utf-8", body=html.replace(marker, bridge + marker))
            else:
                route.fulfill(path=str(path))

        project = dict(schema="tokie-project/1", name="Devices", width=320, height=180,
                       fps=8, layerCount=28, position=0, timelineWorldStarts=[0, 7, 14, 21],
                       initialProjection="orthographic", assets=[],
                       items=[dict(id=1, kind="microphone", name="Mic", text="Mic", asset=None,
                                   start=0, length=1, offset=0, fadeIn=0, fadeOut=0, layer=0,
                                   props={}, animation={}, effects={})])
        with sync_playwright() as pw:
            if not executable and not Path(pw.chromium.executable_path).is_file():
                if os.environ.get("TOKIE_REQUIRE_BROWSER_TEST") == "1":
                    self.fail("Chromium unavailable")
                self.skipTest("Chromium unavailable")
            browser = pw.chromium.launch(headless=True, executable_path=executable,
                                         args=["--enable-unsafe-swiftshader"])
            try:
                page = browser.new_page()
                page.route("**/*", serve)
                page.goto(prefix, wait_until="domcontentloaded")
                page.evaluate("d=>__deviceTest.load(d)", project)
                page.evaluate("()=>__deviceTest.select(1)")
                self.assertEqual(page.locator("#deviceModelVisible").input_value(), "false")
                off = page.evaluate("()=>__deviceTest.frame()")
                page.locator("#deviceModelVisible").select_option("true")
                saved = page.evaluate("()=>__deviceTest.snapshot()")
                self.assertTrue(saved["items"][0]["deviceModelVisible"])
                page.wait_for_function("()=>__deviceTest.preview()", timeout=30000)
                on = page.evaluate("()=>__deviceTest.frame()")
                self.assertNotEqual(off, on)
                page.evaluate("d=>__deviceTest.load(d)", saved)
                self.assertTrue(page.evaluate("()=>__deviceTest.snapshot().items[0].deviceModelVisible"))
                page.evaluate("""()=>__deviceTest.apply(JSON.stringify([
                  {match:{id:1},set:{deviceModelVisible:false}}
                ]))""")
                self.assertNotIn("deviceModelVisible", page.evaluate("()=>__deviceTest.snapshot().items[0]"))
                for kind in ("camera", "light", "speaker", "screen"):
                    with self.subTest(kind=kind):
                        page.evaluate("([d,k])=>__deviceTest.variant(d,k)", [project, kind])
                        page.wait_for_function("()=>__deviceTest.preview()", timeout=30000)
                        self.assertTrue(page.evaluate("()=>__deviceTest.snapshot().items[0].deviceModelVisible"))
                        self.assertEqual(len(page.evaluate("()=>__deviceTest.frame()")), 320*180*4)
                page.evaluate("d=>__deviceTest.feed(d,false)", project)
                feed_off=page.evaluate("()=>__deviceTest.frame()")
                page.evaluate("d=>__deviceTest.feed(d,true)", project)
                self.assertNotEqual(feed_off,page.evaluate("()=>__deviceTest.frame()"))
            finally:
                browser.close()


if __name__ == "__main__":
    unittest.main()
