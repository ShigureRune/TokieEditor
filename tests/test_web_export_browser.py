"""Browser encoder integration without automating real screen-sharing permission."""
import os
import unittest
from pathlib import Path


class WebExportBrowserTest(unittest.TestCase):
    def test_real_media_recorder_webm(self):
        try:
            from playwright.sync_api import sync_playwright
        except ImportError:
            if os.environ.get("TOKIE_REQUIRE_BROWSER_TEST") == "1":
                self.fail("Playwright is required")
            self.skipTest("optional Chromium integration test")
        source = Path(__file__).resolve().parent.parent / "engine" / "tokie-web-export.js"
        with sync_playwright() as pw:
            browser = pw.chromium.launch(headless=True, args=["--enable-unsafe-swiftshader"])
            try:
                page = browser.new_page()
                page.add_script_tag(path=str(source))
                result = page.evaluate("""async () => {
                    const canvas=document.createElement("canvas");
                    canvas.width=160;canvas.height=90;
                    const ctx=canvas.getContext("2d");
                    ctx.fillStyle="#ff0000";ctx.fillRect(0,0,160,90);
                    const stream=canvas.captureStream(15);
                    let timer;
                    try {
                        const blob=await TokieWebExport.record({
                            stream,format:"webm",audio:false,quality:"standard",fps:15,width:160,height:90,
                            play:()=>new Promise(resolve=>{
                                let i=0;timer=setInterval(()=>{
                                    ctx.fillStyle=i++%2?"#ff0000":"#00ff00";ctx.fillRect(0,0,160,90);
                                    if(i===10){clearInterval(timer);resolve();}
                                },70);
                            })
                        });
                        const url=URL.createObjectURL(blob),video=document.createElement("video");
                        try {
                            video.preload="metadata";video.src=url;
                            await new Promise((resolve,reject)=>{
                                const timeout=setTimeout(()=>reject(Error("decode timeout")),5000);
                                video.onloadedmetadata=()=>{clearTimeout(timeout);resolve();};
                                video.onerror=()=>{clearTimeout(timeout);reject(Error("decode failed"));};
                            });
                            return {size:blob.size,type:blob.type,w:video.videoWidth,h:video.videoHeight};
                        }finally{video.removeAttribute("src");video.load();URL.revokeObjectURL(url);}
                    }finally{clearInterval(timer);for(const track of stream.getTracks())track.stop();}
                }""")
                self.assertGreater(result["size"], 100)
                self.assertTrue(result["type"].startswith("video/webm"))
                self.assertEqual((result["w"], result["h"]), (160, 90))
            finally:
                browser.close()
