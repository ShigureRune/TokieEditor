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
                    const final=document.createElement("canvas");final.width=160;final.height=90;
                    const finalCtx=final.getContext("2d"),effects={color:{...TokieVisualFilters.defaults("color"),brightness:0}};
                    const fixedRow={surface:out,opacity:100,scale:100,effects};
                    TokieMobileExport.paint(finalCtx,160,90,[fixedRow]);
                    const glintBeforeFilter=rgba(final,80,45);
                    TokieMobileExport.paint(finalCtx,160,90,[fixedRow]);
                    const repeated=rgba(final,80,45);
                    // The legacy order added a visible purple glint AFTER blackening.
                    TokieMobileExport.paint(finalCtx,160,90,[{...fixedRow,surface:source,glintEffect:glint}]);
                    const oldOrder=rgba(final,80,45);
                    const mask=[[0,0],[.5,0],[.5,1],[0,1]];
                    const shadow={shadow:{x:12,y:0,radius:0,color:"#ff0000"}};
                    TokieMobileExport.paintSolidEffects(out,source,160,90,{mask});
                    TokieMobileExport.paint(finalCtx,160,90,[{surface:out,opacity:100,scale:100,effects:shadow}]);
                    const maskBeforeShadow=rgba(final,86,45),maskedRaw=rgba(out,86,45);
                    TokieMobileExport.paint(finalCtx,160,90,[{surface:source,opacity:100,scale:100,effects:shadow,mask}]);
                    const shadowBeforeMask=rgba(final,86,45);
                    TokieMobileExport.paintSolidEffects(out,source,160,90,{mask:[]});
                    TokieMobileExport.paint(finalCtx,160,90,[{surface:out,opacity:100,scale:100,effects:shadow}]);
                    const emptyMask=rgba(final,80,45);
                    const api=EnvironmentParticles,burn={duration:1,seed:3,stagger:72};
                    const sample=(inverse)=>{
                        const burnConfig=api.normalizeClip("dissolveBurn",{mode:"all",inverse});
                        const entries=[{key:"@burn",type:"dissolveBurn",particle:{type:"dissolveBurn",applyBelow:0,seed:3,lifetime:1,stagger:72},clip:burnConfig}];
                        TokieMobileExport.paintSolidEffects(out,source,160,90,{attached:{api,burn,burnConfig,entries,time:2,wind:{}}});
                        return rgba(out,80,45);
                    };
                    return {glinted,outside,original,glintBeforeFilter,repeated,oldOrder,maskBeforeShadow,maskedRaw,shadowBeforeMask,emptyMask,normal:sample(false),inverse:sample(true)};
                }""")
                self.assertEqual(result["outside"],[0,0,0,0])
                self.assertEqual(result["original"][:3],[0,0,0])
                self.assertEqual(result["glinted"][3],result["original"][3])
                self.assertGreater(result["glinted"][0],0)
                self.assertEqual(result["glintBeforeFilter"],[0,0,0,255],result)
                self.assertEqual(result["repeated"],result["glintBeforeFilter"],result)
                self.assertGreater(result["oldOrder"][0],0,result)
                self.assertEqual(result["maskedRaw"],[0,0,0,0],result)
                self.assertGreater(result["maskBeforeShadow"][0],30,result)
                self.assertEqual(result["shadowBeforeMask"],[0,0,0,255],result)
                self.assertEqual(result["emptyMask"],[0,0,0,255],result)
                self.assertEqual(result["normal"],[0,0,0,0])
                self.assertGreater(result["inverse"][3],0)
            finally:
                browser.close()

    def test_local_exposure_follows_texture_pixels(self):
        try:
            from playwright.sync_api import sync_playwright
        except ImportError:
            if os.environ.get("TOKIE_REQUIRE_BROWSER_TEST") == "1":
                self.fail("Playwright required")
            self.skipTest("optional Chromium pixel test")
        root = Path(__file__).resolve().parent.parent
        with sync_playwright() as pw:
            browser = pw.chromium.launch(headless=True)
            try:
                page = browser.new_page()
                for path in ("engine/visual-filters.js","engine/renderer/effects.js","engine/tokie-mobile-export.js"):
                    page.add_script_tag(path=str(root/path))
                result = page.evaluate("""() => {
                    const canvas=document.createElement("canvas"),source=document.createElement("canvas");
                    canvas.width=canvas.height=128;source.width=64;source.height=32;
                    const ctx=canvas.getContext("2d"),src=source.getContext("2d");
                    src.fillStyle="rgb(160,100,60)";src.fillRect(0,0,64,32);
                    src.clearRect(8,12,8,8);
                    const pose={x:0,y:0,z:0,scale:1,rx:0,ry:0,rz:0};
                    let sampled;
                    const sample=(p,n)=>{
                        sampled={...p};
                        const data=new Uint8ClampedArray(n*n*4);
                        for(let y=0;y<n;y++)for(let x=0;x<n;x++){
                            const i=(y*n+x)*4,g=x<n/2?64:128;
                            data.set([g,g,g,255],i);
                        }
                        return data;
                    };
                    const row={source,sourceWidth:64,sourceHeight:32,x:0,y:0,scale:100,rotation:0,opacity:100,
                        light:{local:{pose,size:32,sample}}};
                    const pixel=(x,y)=>Array.from(ctx.getImageData(x,y,1,1).data);
                    const paint=(rotation,x=0)=>TokieMobileExport.paint(ctx,128,128,[{...row,rotation,x,
                        light:{local:{pose:{...pose,x,rz:rotation},size:32,sample}}}]);
                    paint(0);
                    const left=pixel(52,64),right=pixel(84,64),hole=pixel(44,64),outside=pixel(10,10);
                    paint(90,8);
                    const top=pixel(72,52),bottom=pixel(72,84),rotatedHole=pixel(72,44),actualPose=sampled;
                    const pixels=ctx.getImageData(0,0,128,128).data;
                    paint(90,8);
                    const repeated=ctx.getImageData(0,0,128,128).data;
                    const deterministic=pixels.every((v,i)=>v===repeated[i]);
                    return {left,right,hole,outside,top,bottom,rotatedHole,actualPose,deterministic};
                }""")
                for name, expected in (("left", [80,50,30,255]),("right",[161,100,60,255])):
                    self.assertTrue(all(abs(a-b)<=1 for a,b in zip(result[name],expected)),result)
                for name in ("hole","outside","rotatedHole"):
                    self.assertEqual(result[name],[0,0,0,255],result)
                self.assertEqual(result["top"],result["left"],result)
                self.assertEqual(result["bottom"],result["right"],result)
                self.assertEqual(result["actualPose"],{"x":8,"y":0,"z":0,"scale":1,"rx":0,"ry":0,"rz":90,"width":64,"height":32,"ax":.5,"ay":.5})
                self.assertTrue(result["deterministic"])
            finally:
                browser.close()


    def test_fixed_psd_and_atlas_portrait_sampling_pixels(self):
        try:
            from playwright.sync_api import sync_playwright
        except ImportError:
            if os.environ.get("TOKIE_REQUIRE_BROWSER_TEST") == "1":
                self.fail("Playwright required")
            self.skipTest("optional Chromium integration test")
        root=Path(__file__).resolve().parent.parent
        html=(root/"index.html").read_text(encoding="utf-8")
        def section(start,end):
            a=html.index(start)
            return html[a:html.index(end,a)]
        source="\n".join([
            section("const psdDefaults=", "const psdLimits="),
            section("function psdLayerPose(", "function psdFlatten("),
            section("function paintPsdPixels(", "function drawPsd("),
            section("function paintPortraitPixels(", "function drawPortraits("),
            section("function visualSourceTime(", "function particleRenderSettings("),
            section("function sampleAssetPlane(", "async function frame(at)")
        ])
        with sync_playwright() as pw:
            chromium=pw.chromium.launch(headless=True)
            try:
                page=chromium.new_page()
                for path in ("engine/portraits.js","engine/visual-filters.js","engine/renderer/effects.js","engine/tokie-mobile-export.js"):
                    page.add_script_tag(path=str(root/path))
                result=page.evaluate("""async source=>{
                    const canvas=(w,h)=>{const c=document.createElement('canvas');c.width=w;c.height=h;return c;};
                    const layer=(id,color,x=0,y=0,w=8,h=8,visible=true)=>{
                        const c=canvas(w,h);const ctx=c.getContext('2d');ctx.fillStyle=color;ctx.fillRect(0,0,w,h);
                        return {id,visible,alpha:1,left:x,top:y,canvas:c};
                    };
                    const atlas=canvas(48,16),a=atlas.getContext('2d');
                    for(const [i,color] of [[0,'#ff0000'],[1,'#0000ff']]){
                        a.fillStyle=color;a.fillRect(0,i*8,8,8);
                        a.fillStyle='#00ff00';a.fillRect(3*8+2,i*8+2,2,2);
                        a.fillStyle='#ffff00';a.fillRect(5*8+5,i*8+2,2,2);
                    }
                    const img=new Image();img.src=atlas.toDataURL();await img.decode();
                    const assets=new Map([[1,{psd:{meta:{width:8,height:8},layers:[layer('e','#ffff00',5,2,2,2,false),layer('m','#00ff00',2,2,2,2,false),layer('body','#0000ff')]}}]]);
                    const entries=new Map([[17,{el:img}]]),assetSurfaces=new Map();
                    const controls={blink:true,blinkInterval:1,mouth:'auto'};
                    const voices=[{start:0,length:1,duration:1,offset:0,volume:100,envelope:[0,100]}];
                    const portraitPose=(c,active)=>TokiePortrait.pose(active.at,c.id,voices,c.portrait.controls);
                    const api=new Function('assets','entries','assetSurfaces','portraitPose',
                        'let position=12,compressionFrame="original",assetPlaneRevision=0;const projectWidth=8,projectHeight=8;'+source+
                        ';return {sample:sampleAssetPlane,state:()=>[position,compressionFrame]};')(assets,entries,assetSurfaces,portraitPose);
                    const image={id:17,kind:'image',asset:2,start:0,portrait:{mode:'atlas',width:8,height:8,expressions:['normal','other'],expression:0,cues:[{time:.5,expression:1}],controls}};
                    const psd={id:34,kind:'psd',asset:1,start:0,portrait:{mode:'psd',eyesClosed:'e',mouthOpen:'m',controls},psdLayers:{}};
                    const output=canvas(8,8),ctx=output.getContext('2d');
                    const read=(c,x,y)=>Array.from(c.getContext('2d').getImageData(x,y,1,1).data);
                    const sample=(clip,at)=>{
                        const row=api.sample(clip,{at},at,'fixed');
                        TokieMobileExport.paint(ctx,8,8,[{...row,x:0,y:0,scale:100,rotation:0,opacity:100}]);
                        return {body:read(output,0,0),mouth:read(output,2,2),eyes:read(output,5,2),revision:row.planeRevision};
                    };
                    const early=sample(image,.1),late=sample(image,.9),again=sample(image,.9);
                    const psdEarly=sample(psd,.1),psdLate=sample(psd,.9);
                    return {early,late,again,psdEarly,psdLate,state:api.state(),surfaces:assetSurfaces.size};
                }""",source)
                self.assertEqual(result["early"]["body"],[255,0,0,255],result)
                for key in ("late","again","psdLate"):
                    self.assertEqual(result[key]["body"],[0,0,255,255],result)
                    self.assertEqual(result[key]["mouth"],[0,255,0,255],result)
                    self.assertEqual(result[key]["eyes"],[255,255,0,255],result)
                self.assertEqual(result["psdEarly"]["mouth"],[0,0,255,255],result)
                self.assertEqual(result["psdEarly"]["eyes"],[0,0,255,255],result)
                self.assertGreater(result["again"]["revision"],result["late"]["revision"])
                self.assertEqual(result["state"],[12,"original"],result)
                self.assertEqual(result["surfaces"],2,result)
            finally:
                chromium.close()

    def test_fixed_audio_effects_render_pcm(self):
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
                for path in ("engine/renderer/frame.js", "engine/audio-engine.js", "engine/tokie-frame-export.js"):
                    page.add_script_tag(path=str(root/path))
                result = page.evaluate("""async()=>{
                    const ac=new OfflineAudioContext(1,48000,48000);
                    const buffer=ac.createBuffer(1,48000,48000),samples=buffer.getChannelData(0);
                    for(let i=0;i<samples.length;i++)samples[i]=.25*Math.sin(2*Math.PI*1000*i/48000);
                    const track={canDecode:async()=>true};
                    const lib={Input:class{async getPrimaryAudioTrack(){return track;}async getFirstTimestamp(){return 0;}dispose(){}},BlobSource:class{},AudioBufferSink:class{async *buffers(){yield {buffer,timestamp:0};}}};
                    const eq={low:0,mid:12,high:0},comp={threshold:-32,ratio:12,knee:0,attack:1,release:100};
                    const item={id:1,kind:"audio",start:0,end:.8,offset:0,file:{}};
                    async function render(effects,pan=0,gain=1){
                        const b=await TokieFrameExport.mixAudio(lib,[{...item,effects}],0,1,()=>({gain,pan}),null);
                        const rms=(c,from,to)=>Math.sqrt(b.getChannelData(c).slice(from,to).reduce((s,v)=>s+v*v,0)/(to-from));
                        return {left:rms(0,12000,30000),right:rms(1,12000,30000),tail:rms(0,40000,47000)};
                    }
                    return {dry:await render(null),neutral:await render({audioEQ:{low:0,mid:0,high:0}}),eq:await render({audioEQ:eq}),compressed:await render({audioEQ:eq,audioCompressor:comp}),again:await render({audioEQ:eq,audioCompressor:comp}),pan:await render({audioEQ:eq},1,.5)};
                }""")
                self.assertGreater(result["eq"]["left"], result["dry"]["left"] * 2, result)
                self.assertLess(result["compressed"]["left"], result["eq"]["left"] * .8, result)
                self.assertAlmostEqual(result["dry"]["left"], result["neutral"]["left"], places=6)
                self.assertAlmostEqual(result["compressed"]["left"], result["again"]["left"], places=6)
                self.assertLess(result["compressed"]["tail"], 1e-6, result)
                self.assertLess(result["pan"]["left"], 1e-6, result)
                self.assertGreater(result["pan"]["right"], 0, result)
            finally:
                browser.close()


    def test_fixed_audio_latency_and_range_history(self):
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
                for path in ("engine/renderer/frame.js", "engine/audio-engine.js", "engine/tokie-frame-export.js"):
                    page.add_script_tag(path=str(root/path))
                result = page.evaluate("""async()=>{
                    const rate=48000,ac=new OfflineAudioContext(1,rate,rate);
                    const impulse=ac.createBuffer(1,rate,rate),wave=ac.createBuffer(1,rate,rate);
                    impulse.getChannelData(0)[4800]=.5;
                    impulse.getChannelData(0)[38300]=.5;
                    const samples=wave.getChannelData(0);
                    for(let i=0;i<rate;i++)samples[i]=(i<22000?.8:.07)*Math.sin(2*Math.PI*500*i/rate);
                    const track={canDecode:async()=>true};
                    const lib={Input:class{constructor(o){this.buffer=o.source.buffer;}async getPrimaryAudioTrack(){return {...track,buffer:this.buffer};}async getFirstTimestamp(){return 0;}dispose(){}},BlobSource:class{constructor(buffer){this.buffer=buffer;}},AudioBufferSink:class{constructor(track){this.buffer=track.buffer;}async *buffers(){yield {buffer:this.buffer,timestamp:0};}}};
                    const comp={threshold:-32,ratio:12,knee:0,attack:1,release:500};
                    const item={id:1,kind:"audio",start:0,end:.8,offset:0};
                    const mix=(file,effects,start=0,duration=1)=>TokieFrameExport.mixAudio(lib,[{...item,file,effects}],start,duration,()=>({gain:1,pan:0}),null);
                    const dry=await mix(impulse,null),wet=await mix(impulse,{audioCompressor:comp});
                    const peaks=b=>{const a=b.getChannelData(0);return [a.findIndex(v=>Math.abs(v)>1e-5),a.findIndex((v,i)=>i>20000&&Math.abs(v)>1e-5)];};
                    const effects={audioEQ:{low:5,mid:6,high:0},audioCompressor:comp};
                    const full=await mix(wave,effects),cut=await mix(wave,effects,.512,.256);
                    const a=full.getChannelData(0),b=cut.getChannelData(0);
                    let error=0,energy=0;
                    for(let i=0;i<b.length;i++){error+=(a[24576+i]-b[i])**2;energy+=a[24576+i]**2;}
                    return {dry:peaks(dry),wet:peaks(wet),length:cut.length,relativeError:Math.sqrt(error/Math.max(energy,1e-20))};
                }""")
                self.assertEqual(result["dry"],[4800,38300],result)
                self.assertTrue(all(abs(a-b)<=2 for a,b in zip(result["dry"],result["wet"])),result)
                self.assertEqual(result["length"],12288,result)
                self.assertLess(result["relativeError"],.03,result)
            finally:
                browser.close()
