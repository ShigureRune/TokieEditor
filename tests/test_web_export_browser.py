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

    def test_mobile_canvas_compositor_and_encoder(self):
        try:
            from playwright.sync_api import sync_playwright
        except ImportError:
            if os.environ.get("TOKIE_REQUIRE_BROWSER_TEST") == "1":
                self.fail("Playwright required")
            self.skipTest("optional Chromium integration test")
        root = Path(__file__).resolve().parent.parent
        with sync_playwright() as pw:
            browser = pw.chromium.launch(headless=True)
            try:
                page = browser.new_page(viewport={"width":390,"height":844},is_mobile=True,has_touch=True)
                for path in ("engine/tokie-web-export.js","engine/visual-filters.js","engine/renderer/effects.js","engine/tokie-minecraft-glint.js","engine/tokie-mobile-export.js"):
                    page.add_script_tag(path=str(root/path))
                result=page.evaluate("""async()=>{
                    const canvas=document.createElement('canvas');canvas.width=160;canvas.height=90;document.body.append(canvas);
                    const ctx=canvas.getContext('2d'),source=new Image();
                    const src=document.createElement('canvas');src.width=160;src.height=90;
                    const c=src.getContext('2d');c.fillStyle='#ff0000';c.fillRect(0,0,160,90);
                    source.src=src.toDataURL();await source.decode();
                    const draw=x=>TokieMobileExport.paint(ctx,160,90,[{source,x,y:0,scale:50,rotation:0,opacity:100}]);
                    draw(0);const center=Array.from(ctx.getImageData(80,45,1,1).data),corner=Array.from(ctx.getImageData(0,0,1,1).data);
                    const stream=canvas.captureStream(15);
                    try{
                      const blob=await TokieWebExport.record({stream,format:'webm',audio:false,quality:'fast',fps:15,width:160,height:90,preferGeneric:true,play:()=>new Promise(resolve=>{let i=0;const id=setInterval(()=>{draw(i*3);if(++i===10){clearInterval(id);resolve();}},70);})});
                      const url=URL.createObjectURL(blob),video=document.createElement('video');
                      try{video.src=url;await new Promise((resolve,reject)=>{const timeout=setTimeout(()=>reject(Error('decode timeout')),5000);video.onloadedmetadata=()=>{clearTimeout(timeout);resolve();};video.onerror=()=>{clearTimeout(timeout);reject(Error('decode failed'));};});return {center,corner,w:video.videoWidth,h:video.videoHeight,size:blob.size};}
                      finally{video.removeAttribute('src');video.load();URL.revokeObjectURL(url);}
                    }finally{for(const track of stream.getTracks())track.stop();}
                }""")
                self.assertEqual(result["center"],[255,0,0,255])
                self.assertEqual(result["corner"],[0,0,0,255])
                self.assertEqual((result["w"],result["h"]),(160,90))
                self.assertGreater(result["size"],100)
            finally:browser.close()

    def test_fixed_canvas_particle_filter_and_lower_mask_pixels(self):
        try:
            from playwright.sync_api import sync_playwright
        except ImportError:
            if os.environ.get("TOKIE_REQUIRE_BROWSER_TEST") == "1":
                self.fail("Playwright required")
            self.skipTest("optional Chromium integration test")
        root = Path(__file__).resolve().parent.parent
        with sync_playwright() as pw:
            browser = pw.chromium.launch(headless=True)
            try:
                page = browser.new_page()
                for path in ("engine/environment-particles.js","engine/visual-filters.js","engine/renderer/effects.js","engine/tokie-minecraft-glint.js","engine/tokie-mobile-export.js"):
                    page.add_script_tag(path=str(root/path))
                result = page.evaluate("""() => {
                    const canvas=document.createElement("canvas"),source=document.createElement("canvas");
                    canvas.width=source.width=160;canvas.height=source.height=90;
                    const ctx=canvas.getContext("2d"),src=source.getContext("2d");
                    src.fillStyle="#ff0000";src.fillRect(0,0,160,90);
                    const mask=TokieRenderEffects.lowerMask([{layer:2,progress:.5,p:{seed:1}}],1,{burnEdge:()=>.5});
                    const color={...TokieVisualFilters.defaults("color"),brightness:0};
                    TokieMobileExport.paint(ctx,160,90,[{source,x:0,y:0,scale:100,rotation:0,opacity:100,mask}]);
                    const top=Array.from(ctx.getImageData(80,20,1,1).data),bottom=Array.from(ctx.getImageData(80,70,1,1).data);
                    TokieMobileExport.paint(ctx,160,90,[{source,x:0,y:0,scale:100,rotation:0,opacity:100,effects:{color}}]);
                    const filtered=Array.from(ctx.getImageData(80,20,1,1).data);
                    const p=EnvironmentParticles.normalize({type:"snow",count:60,seed:5});
                    EnvironmentParticles.draw(src,p,.5,160,90,60);
                    const first=Array.from(src.getImageData(0,0,160,90).data);
                    EnvironmentParticles.draw(src,p,.5,160,90,60);
                    const second=src.getImageData(0,0,160,90).data;
                    TokieMobileExport.paint(ctx,160,90,[{source,x:0,y:0,scale:100,rotation:0,opacity:100}]);
                    return {top,bottom,filtered,deterministic:first.every((x,i)=>x===second[i]),hasParticles:first.some((x,i)=>i%4===3&&x>0)};
                }""")
                self.assertEqual(result["top"], [255,0,0,255])
                self.assertEqual(result["bottom"], [0,0,0,255])
                self.assertEqual(result["filtered"], [0,0,0,255])
                self.assertTrue(result["deterministic"])
                self.assertTrue(result["hasParticles"])
            finally:
                browser.close()

    def test_attached_clipping_and_source_burn(self):
        try:
            from playwright.sync_api import sync_playwright
        except ImportError:
            if os.environ.get("TOKIE_REQUIRE_BROWSER_TEST") == "1":
                self.fail("Playwright required")
            self.skipTest("optional Chromium integration test")
        root = Path(__file__).resolve().parent.parent
        with sync_playwright() as pw:
            browser = pw.chromium.launch(headless=True)
            try:
                page = browser.new_page()
                for path in ("engine/environment-particles.js","engine/visual-filters.js","engine/renderer/effects.js","engine/tokie-minecraft-glint.js","engine/tokie-mobile-export.js"):
                    page.add_script_tag(path=str(root/path))
                result = page.evaluate("""() => {
                    const canvas=document.createElement("canvas"),source=document.createElement("canvas");
                    canvas.width=source.width=160;canvas.height=source.height=90;
                    const ctx=canvas.getContext("2d"),src=source.getContext("2d");
                    src.fillStyle="#ff0000";src.fillRect(40,20,80,50);
                    const api=EnvironmentParticles,burn={duration:1,seed:3,stagger:72};
                    const sample=(inverse,time)=>{
                        const burnConfig=api.normalizeClip("dissolveBurn",{mode:"all",inverse});
                        const entries=[{key:"@burn",type:"dissolveBurn",particle:{type:"dissolveBurn",applyBelow:0,seed:3,lifetime:1,stagger:72},clip:burnConfig}];
                        TokieMobileExport.paint(ctx,160,90,[{source,x:0,y:0,scale:100,rotation:0,opacity:100,attached:{api,burn,burnConfig,entries,time,wind:{}}}]);
                        return Array.from(ctx.getImageData(80,45,1,1).data);
                    };
                    return {normal:sample(false,2),inverse:sample(true,2)};
                }""")
                self.assertEqual(result["normal"], [0,0,0,255])
                self.assertEqual(result["inverse"], [255,0,0,255])
            finally:
                browser.close()

    def test_fixed_solid_post_and_glint_preserve_alpha(self):
        try:
            from playwright.sync_api import sync_playwright
        except ImportError:
            if os.environ.get("TOKIE_REQUIRE_BROWSER_TEST") == "1":
                self.fail("Playwright required")
            self.skipTest("optional Chromium integration test")
        root = Path(__file__).resolve().parent.parent
        with sync_playwright() as pw:
            browser = pw.chromium.launch(headless=True)
            try:
                page = browser.new_page()
                for path in ("engine/environment-particles.js","engine/visual-filters.js","engine/renderer/effects.js","engine/tokie-minecraft-glint.js","engine/tokie-mobile-export.js"):
                    page.add_script_tag(path=str(root/path))
                result=page.evaluate("""() => {
                    const source=document.createElement("canvas"),out=document.createElement("canvas");
                    source.width=160;source.height=90;const s=source.getContext("2d");
                    s.fillStyle="rgba(0,0,0,.5)";s.fillRect(40,20,80,50);
                    const rgba=(c,x,y)=>Array.from(c.getContext("2d").getImageData(x,y,1,1).data);
                    const glint={value:{color:"#ff00ff",strength:100,speed:1,spacing:28,angle:35},time:.2};
                    TokieMobileExport.paintSolidEffects(out,source,160,90,{glint});
                    const glinted=rgba(out,80,45),outside=rgba(out,5,5),original=rgba(source,80,45);
                    const api=EnvironmentParticles,burn={duration:1,seed:3,stagger:72};
                    const sample=(inverse)=>{
                        const burnConfig=api.normalizeClip("dissolveBurn",{mode:"all",inverse});
                        const entries=[{key:"@burn",type:"dissolveBurn",particle:{type:"dissolveBurn",applyBelow:0,seed:3,lifetime:1,stagger:72},clip:burnConfig}];
                        TokieMobileExport.paintSolidEffects(out,source,160,90,{attached:{api,burn,burnConfig,entries,time:2,wind:{}}});
                        return rgba(out,80,45);
                    };
                    return {glinted,outside,original,normal:sample(false),inverse:sample(true)};
                }""")
                self.assertEqual(result["outside"],[0,0,0,0])
                self.assertEqual(result["original"][:3],[0,0,0])
                self.assertEqual(result["glinted"][3],result["original"][3])
                self.assertGreater(result["glinted"][0],0)
                self.assertEqual(result["normal"],[0,0,0,0])
                self.assertGreater(result["inverse"][3],0)
            finally:
                browser.close()
