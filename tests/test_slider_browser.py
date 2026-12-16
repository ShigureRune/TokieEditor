"""Trusted pointer/touch regression for the production inspector slider."""
import os
import shutil
import unittest
from importlib.util import find_spec
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent


class InspectorSliderBrowserTests(unittest.TestCase):
    def test_touch_track_steps_and_thumb_drag(self):
        self.check_slider(True)

    def test_mouse_track_steps_and_keyboard(self):
        self.check_slider(False)

    def check_slider(self, touch):
        if not find_spec("playwright"):
            if os.environ.get("TOKIE_REQUIRE_BROWSER_TEST") == "1":
                self.fail("Playwright required")
            self.skipTest("optional Chromium slider regression")
        from playwright.sync_api import sync_playwright
        html = (ROOT / "index.html").read_text(encoding="utf-8")
        start = html.index("const inspectorPrecisionKeys=")
        end = html.index("const fadeGroup=", start)
        # Use actual inspector slider CSS, not a fake native input geometry.
        css = "\n".join(line for line in html.splitlines()
                        if line.startswith((".ipSliderRow", "body.wsPortrait .inspector .ipSliderRow")))
        desktop = (ROOT / "ui/workspace.css").read_text(encoding="utf-8")
        css += "\n" + "\n".join(line for line in desktop.splitlines()
                                  if line.startswith("body:not(.wsPortrait) .inspector .ipSliderRow"))
        with sync_playwright() as pw:
            bundled = Path(pw.chromium.executable_path)
            exe = shutil.which("chromium") if not bundled.is_file() else None
            instance = pw.chromium.launch(headless=True, executable_path=exe)
            try:
                page = instance.new_page(viewport={"width": 390, "height": 844},
                                         has_touch=touch, is_mobile=touch, device_scale_factor=1)
                cls = "wsPortrait" if touch else ""
                page.set_content('<meta name="viewport" content="width=device-width,initial-scale=1">'
                                 '<style>' + css + '\n#ipForm{width:350px;margin:30px auto;}'
                                 '.ipField{min-width:0}.ipField input{width:100%;min-width:0}</style>'
                                 '<body class="' + cls + '"><div class="inspector" id="ipForm">'
                                 '<label class="ipField">明るさ<input type="number" min="0" max="100" step="1" '
                                 'value="50" data-light-prop="intensity"></label></div></body>')
                page.add_script_tag(content=(ROOT / "engine/tokie-slider.js").read_text(encoding="utf-8"))
                # Production functions; only the selected item/model hooks are stubbed.
                page.evaluate("""source=>{
                  const ipForm=document.querySelector("#ipForm"),clip={};
                  const find=()=>clip,layerClipLocked=()=>false,groupSelection=new Set();
                  const projectWidth=1920,projectHeight=1080;
                  let lightPreview=null;const show=()=>{};
                  const input=ipForm.querySelector("input");
                  window.commits=[];input.addEventListener("change",()=>commits.push(input.valueAsNumber));
                  new Function("ipForm","find","layerClipLocked","groupSelection","projectWidth","projectHeight","show",
                   "let lightPreview=null;"+source+";installInspectorSliders();")(
                    ipForm,find,layerClipLocked,groupSelection,projectWidth,projectHeight,show);
                  window.sliderGeometry=()=>{
                    const r=document.querySelector(".ipSlider"),b=r.getBoundingClientRect(),s=getComputedStyle(r);
                    const l=parseFloat(s.borderLeftWidth)||0,rr=parseFloat(s.borderRightWidth)||0;
                    return {...TokieSlider.geometry(b.left+l,b.width-l-rr,parseFloat(s.getPropertyValue("--tokie-slider-thumb"))||16,
                     +r.min,+r.max,r.valueAsNumber),y:b.top+b.height/2};
                  };
                }""", html[start:end])
                def value():
                    return page.locator("input[type=number]").evaluate("(e)=>e.valueAsNumber")
                def commits():
                    return page.evaluate("window.commits")
                def geometry():
                    return page.evaluate("sliderGeometry()")
                def tap(x,y):
                    if touch:
                        page.touchscreen.tap(x,y)
                    else:
                        page.mouse.click(x,y)
                g=geometry()
                tap(g["start"]+g["travel"]*.93,g["y"])
                self.assertEqual(value(),51)
                self.assertEqual(commits(),[51])
                g=geometry()
                tap(g["start"]+g["travel"]*.07,g["y"])
                self.assertEqual(value(),50)
                self.assertEqual(commits(),[51,50])
                g=geometry()
                tap(g["center"],g["y"])
                self.assertEqual(value(),50)
                self.assertEqual(commits(),[51,50])
                if touch:
                    session=page.context.new_cdp_session(page)
                    def event(kind,x=None,y=None):
                        session.send("Input.dispatchTouchEvent",{"type":kind,"touchPoints":[] if x is None else [{"x":x,"y":y}]})
                    g=geometry()
                    event("touchStart",g["center"],g["y"])
                    event("touchMove",g["start"]+g["travel"]*.75,g["y"])
                    event("touchEnd")
                    self.assertLessEqual(abs(value()-75),1)
                    self.assertEqual(len(commits()),3)
                    old=value()
                    g=geometry()
                    event("touchStart",g["center"],g["y"])
                    event("touchMove",g["start"]+g["travel"]*.4,g["y"])
                    event("touchCancel")
                    self.assertEqual(value(),old)
                    self.assertEqual(len(commits()),3)
                else:
                    g=geometry()
                    page.mouse.move(g["center"],g["y"])
                    page.mouse.down()
                    page.mouse.move(g["start"]+g["travel"]*.75,g["y"],steps=4)
                    page.mouse.up()
                    self.assertLessEqual(abs(value()-75),1)
                    old=value()
                    page.locator(".ipSlider").press("ArrowRight")
                    self.assertEqual(value(),old+1)
                    self.assertEqual(len(commits()),4)
            finally:
                instance.close()
