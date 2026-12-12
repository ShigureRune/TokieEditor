"""Browser-level regression for fixed-size preview compositing and offline PCM."""
import os
import unittest
from pathlib import Path


class FrameExportBrowserTest(unittest.TestCase):
    def test_composition_and_audio(self):
        try:
            from playwright.sync_api import sync_playwright
        except ImportError:
            if os.environ.get("TOKIE_REQUIRE_BROWSER_TEST") == "1":
                self.fail("Playwright is required")
            self.skipTest("optional Chromium integration test")
        engine = Path(__file__).resolve().parents[1] / "engine"
        with sync_playwright() as pw:
            browser = pw.chromium.launch(headless=True, args=["--enable-unsafe-swiftshader"])
            try:
                page = browser.new_page(viewport={"width": 320, "height": 240})
                page.set_content("""<style>
                #stage{position:relative;width:160px;height:90px;overflow:hidden}
                #stage canvas{position:absolute;left:0;top:0;width:160px;height:90px}
                #blue{z-index:3;clip-path:inset(0 50% 0 0);transform:translateX(40px)}
                #red{z-index:1} #hidden{z-index:5}
                </style><div id="stage"><canvas id="red" width="160" height="90"></canvas>
                <canvas id="blue" width="160" height="90"></canvas>
                <canvas id="hidden" hidden width="160" height="90"></canvas></div>""")
                page.add_script_tag(path=str(engine / "tokie-frame-export.js"))
                page.add_script_tag(path=str(engine / "audio-engine.js"))
                data = page.evaluate("""async () => {
                    for(const [id,color] of [["red","#ff0000"],["blue","#0000ff"],["hidden","#00ff00"]]){
                        const c=document.getElementById(id),p=c.getContext("2d");
                        p.fillStyle=color;p.fillRect(0,0,c.width,c.height);
                    }
                    const stage=document.getElementById("stage"),out=document.createElement("canvas");
                    out.width=160;out.height=90;const ctx=out.getContext("2d");
                    TokieFrameExport.paintPreview(ctx,stage,160,90);
                    const pixel=x=>Array.from(ctx.getImageData(x,45,1,1).data);
                    const left=pixel(10),middle=pixel(60),right=pixel(150);
                    document.getElementById("blue").style.filter="url(#missing)";
                    let rejected=false;try{TokieFrameExport.paintPreview(ctx,stage,160,90);}catch(e){rejected=/SVG/.test(e.message);}
                    // 0.5 seconds of mono 48 kHz PCM generated in memory.
                    const count=24000,buf=new ArrayBuffer(44+count*2),v=new DataView(buf);
                    const str=(p,s)=>{for(let i=0;i<s.length;i++)v.setUint8(p+i,s.charCodeAt(i));};
                    str(0,"RIFF");v.setUint32(4,36+count*2,true);str(8,"WAVE");
                    str(12,"fmt ");v.setUint32(16,16,true);v.setUint16(20,1,true);v.setUint16(22,1,true);
                    v.setUint32(24,48000,true);v.setUint32(28,96000,true);v.setUint16(32,2,true);v.setUint16(34,16,true);
                    str(36,"data");v.setUint32(40,count*2,true);
                    for(let i=0;i<count;i++)v.setInt16(44+i*2,Math.round(14000*Math.sin(2*Math.PI*440*i/48000)),true);
                    const url=URL.createObjectURL(new Blob([buf],{type:"audio/wav"}));
                    try{
                        const clip={id:1,kind:"audio",start:.25,length:.5,offset:0,fadeIn:0,fadeOut:0,props:{visible:true},url};
                        const mixed=await TokieFrameExport.mixAudio({clips:[clip],start:0,end:1,duration:1,
                            signal:new AbortController().signal,sample:(_c,k)=>k==="volume"?100:0,effects:TokieAudio});
                        const ch=mixed.getChannelData(0),rms=(a,b)=>Math.sqrt(ch.slice(a,b).reduce((s,x)=>s+x*x,0)/(b-a));
                        return {left,middle,right,rejected,rate:mixed.sampleRate,channels:mixed.numberOfChannels,
                            before:rms(0,10000),during:rms(14000,20000),after:rms(38000,47000)};
                    }finally{URL.revokeObjectURL(url);}
                }""")
                self.assertEqual(data["left"], [255, 0, 0, 255])
                self.assertEqual(data["middle"], [0, 0, 255, 255])
                self.assertEqual(data["right"], [255, 0, 0, 255])
                self.assertTrue(data["rejected"])
                self.assertEqual((data["rate"], data["channels"]), (48000, 2))
                self.assertLess(data["before"], .001)
                self.assertGreater(data["during"], .05)
                self.assertLess(data["after"], .001)
            finally:
                browser.close()
