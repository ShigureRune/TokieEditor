"""Real fixed-frame WebCodecs container regression; no screen capture or mocks."""
import json
import math
import os
import shutil
import struct
import subprocess
import sys
import tempfile
import unittest
import urllib.error
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
from ffmpeg_test_utils import decode_video_frames
MODULE_URL = "https://cdn.jsdelivr.net/npm/mediabunny@1.65.2/dist/bundles/mediabunny.min.mjs"


class FixedContainerBrowserTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        try:
            from playwright.sync_api import sync_playwright
        except ImportError:
            if os.environ.get("TOKIE_REQUIRE_BROWSER_TEST") == "1":
                raise AssertionError("Playwright required")
            raise unittest.SkipTest("optional Chromium integration test")
        if not shutil.which("ffmpeg") or not shutil.which("ffprobe"):
            if os.environ.get("TOKIE_REQUIRE_BROWSER_TEST") == "1":
                raise AssertionError("ffmpeg/ffprobe required for container validation")
            raise unittest.SkipTest("ffmpeg/ffprobe required for container validation")
        # Use the exact production module. External CDN unavailability is reported
        # as a skip rather than silently substituting a different encoder.
        try:
            with urllib.request.urlopen(MODULE_URL, timeout=20) as response:
                cls.bundle = response.read(8 * 1024 * 1024 + 1).decode("utf-8")
        except (OSError, UnicodeError) as error:
            if os.environ.get("TOKIE_REQUIRE_BROWSER_TEST") == "1":
                raise AssertionError("Pinned encoder unavailable: " + str(error)) from error
            raise unittest.SkipTest("Pinned encoder unavailable: " + str(error))
        if len(cls.bundle) > 8 * 1024 * 1024:
            raise AssertionError("Unexpected encoder module size")
        cls.sync_playwright = staticmethod(sync_playwright)

    def check_container(self, fmt, audio):
        with self.sync_playwright() as pw:
            browser = pw.chromium.launch(headless=True)
            try:
                page = browser.new_page()
                # WebCodecs requires a secure context; about:blank is not a reliable origin.
                page.route("https://tokie.test/", lambda route: route.fulfill(status=200, content_type="text/html", body="<!doctype html><title>Fixed export test</title>"))
                page.goto("https://tokie.test/")
                self.assertTrue(page.evaluate("isSecureContext && typeof VideoEncoder === 'function' && typeof VideoFrame === 'function'"))
                for path in ("engine/renderer/frame.js", "engine/audio-engine.js", "engine/tokie-frame-export.js"):
                    page.add_script_tag(path=str(ROOT / path))
                result = page.evaluate("""async ({bundle,fmt,audio})=>{
                    const url=URL.createObjectURL(new Blob([bundle],{type:"text/javascript"}));
                    try{
                        const lib=await import(url),rate=48000,fps=20;
                        const videoCodec=await lib.getFirstEncodableVideoCodec(fmt==="mp4"?["avc"]:["vp9","vp8"],{width:64,height:64,frameRate:fps});
                        if(!videoCodec)return {skip:"Video codec unsupported: "+fmt};
                        if(audio&&!await lib.getFirstEncodableAudioCodec(fmt==="mp4"?["aac"]:["opus"],{numberOfChannels:2,sampleRate:rate,bitrate:128000}))
                            return {skip:"Audio codec unsupported: "+fmt};
                        const canvas=document.createElement("canvas");canvas.width=canvas.height=64;
                        const ctx=canvas.getContext("2d");
                        const data=new ArrayBuffer(44+rate*2),view=new DataView(data);
                        const tag=(offset,s)=>{for(let i=0;i<s.length;i++)view.setUint8(offset+i,s.charCodeAt(i));};
                        tag(0,"RIFF");view.setUint32(4,data.byteLength-8,true);tag(8,"WAVE");tag(12,"fmt ");
                        view.setUint32(16,16,true);view.setUint16(20,1,true);view.setUint16(22,1,true);
                        view.setUint32(24,rate,true);view.setUint32(28,rate*2,true);view.setUint16(32,2,true);view.setUint16(34,16,true);
                        tag(36,"data");view.setUint32(40,rate*2,true);
                        for(let i=12000;i<16800;i++)view.setInt16(44+i*2,Math.round(14000*Math.sin(2*Math.PI*1000*i/rate)),true);
                        const effects={audioEQ:{low:0,mid:3,high:0},audioCompressor:{threshold:-18,ratio:4,knee:0,attack:1,release:100}};
                        const items=audio?[{id:1,kind:"audio",start:2,end:2.6,offset:0,file:new Blob([data],{type:"audio/wav"}),effects}]:null;
                        const times=[];
                        const blob=await TokieFrameExport.encode({canvas,start:2,end:2.6,fps,format:fmt,bitrate:500000,
                            audioItems:items,levelAt:()=>({gain:1,pan:0}),library:lib,
                            render:(t,i)=>{times.push(t);ctx.fillStyle=i<5?"#ff0000":"#00ff00";ctx.fillRect(0,0,64,64);}});
                        return {bytes:Array.from(new Uint8Array(await blob.arrayBuffer())),times,type:blob.type};
                    }finally{URL.revokeObjectURL(url);}
                }""", {"bundle": self.bundle, "fmt": fmt, "audio": audio})
            finally:
                browser.close()
        if "skip" in result:
            print("Fixed container: " + fmt + " / audio=" + str(audio) + ": " + result["skip"], flush=True)
            if fmt == "webm" and os.environ.get("TOKIE_REQUIRE_BROWSER_TEST") == "1":
                self.fail(result["skip"])
            self.skipTest(result["skip"])
        self.assertEqual(result["type"], "video/" + fmt)
        self.assertEqual(len(result["times"]), 12)
        for i, timestamp in enumerate(result["times"]):
            self.assertAlmostEqual(timestamp, 2 + i / 20, places=8)
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / ("fixed." + fmt)
            path.write_bytes(bytes(result["bytes"]))
            self.assertGreater(path.stat().st_size, 100)
            probe = json.loads(subprocess.check_output(["ffprobe", "-v", "error", "-show_streams", "-show_format", "-of", "json", str(path)], timeout=30))
            video = [s for s in probe["streams"] if s["codec_type"] == "video"]
            sound = [s for s in probe["streams"] if s["codec_type"] == "audio"]
            self.assertEqual(len(video), 1)
            self.assertEqual((video[0]["width"], video[0]["height"]), (64, 64))
            self.assertEqual(len(sound), int(audio))
            self.assertAlmostEqual(float(probe["format"]["duration"]), .6, delta=.09)
            frames = decode_video_frames(["ffmpeg", "-v", "error", "-i", str(path), "-map", "0:v:0", "-fps_mode", "passthrough", "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], timeout=30)
            size = 64 * 64 * 3
            self.assertEqual(len(frames), 12 * size)
            for i in range(12):
                r, g, b = frames[i * size + (32 * 64 + 32) * 3:i * size + (32 * 64 + 32) * 3 + 3]
                self.assertGreater(r if i < 5 else g, 150)
                self.assertLess(g if i < 5 else r, 80)
            if audio:
                self.assertEqual(sound[0]["channels"], 2)
                pcm = subprocess.check_output(["ffmpeg", "-v", "error", "-i", str(path), "-map", "0:a:0", "-ac", "1", "-ar", "48000", "-f", "f32le", "-"], timeout=30)
                samples = [s[0] for s in struct.iter_unpack("<f", pcm)]
                self.assertAlmostEqual(len(samples) / 48000, .6, delta=.08)
                # Codec priming can differ; align to within one 20 fps frame.
                window = 480
                rms = [math.sqrt(sum(v*v for v in samples[i:i+window])/window) for i in range(0,len(samples)-window+1,window)]
                maximum = max(rms)
                self.assertGreater(maximum, .01)
                onset = next(i for i, value in enumerate(rms) if value > maximum * .2) / 100
                self.assertAlmostEqual(onset, .25, delta=.05)
                self.assertLess(max(rms[:15]), maximum * .1)
                self.assertLess(max(rms[45:]), maximum * .1)

    def test_editor_fixed_parcel_lifecycle(self):
        # No cloud clip. A single updraft begins dry, condenses, then mixes out.
        from test_weather_browser import weather_project
        doc = weather_project()
        doc.update(width=160, height=90, fps=1)
        doc["items"] = [doc["items"][-1]]
        doc["items"][0]["length"] = 3
        doc["items"][0]["light"]["props"].update(
            skyWeatherCondensation=True, skyWeatherPhysicalClouds=True,
            skyWeatherCloudCount=1, skyWeatherOpacity=0, skyWeatherCloudAge=0,
            skyWeatherPressureVariation=0, skyWeatherVapor=14, skyWeatherVaporVariation=0,
            skyWeatherUpdraft=5, skyWeatherUpdraftVariation=0, skyWeatherWindSpeed=0,
            skyWeatherLiftDuration=120, skyWeatherTimeScale=120,
            skyWeatherZ=-140000, skyWeatherWidth=200000, skyWeatherDepth=200000)
        for fmt in ("webm", "mp4"):
            with self.subTest(format=fmt):
                before, peak, after = self.editor_fixed_frames(doc, fmt)
                change = sum(abs(a-b) for a, b in zip(before, peak))
                self.assertGreater(change, 10000)
                self.assertLess(sum(abs(a-b) for a, b in zip(before, after)), change * .1)

    def check_editor_bloom(self, sky, tube=False, cut=False, fmt="webm", procedural=False, forest=False, terrain=False, earth=False):
        # Exercise the actual editor's fixed Canvas/WebGL sampling and pinned
        # WebCodecs encoder, not a synthetic render callback or screen recording.
        def clip(i,kind,layer,start,length,**extra):
            return dict(id=i,kind=kind,text=kind,name=kind,asset=None,start=start,length=length,layer=layer,
                offset=0,fadeIn=0,fadeOut=0,props={"visible":True,"x":0,"y":0},animation={},effects={},**extra)
        if forest:
            a=clip(1,"text",0,0,3,material={"text3D":False,"captionForest":True,
                "captionForestDensity":80,"captionForestSpeed":5,"captionForestSeed":17,"captionTerrain":terrain,"captionEarth":earth})
            if earth:a["material"]["captionForest"]=False
            a["text"]="B8O"
            a["props"].update(fontSize=64)
            b=None
        elif procedural:
            a=clip(1,"text",0,0,3,material={"text3D":True,"captionProcedural":True,
                "captionProceduralSpeed":1,"captionProceduralSource":
                "vec3 material(vec3 p,float t){return vec3(0.5+0.45*sin(p.x*8.0+t*2.0),0.2,0.1);}",
                "faceMaterialMode":"common","color":"#ffffff","receiveLight":False,"castShadow":False})
            a["text"]="B8O"
            a["props"].update(fontSize=36,rotationY=30)
            b=None
        elif cut:
            a=clip(1,"text",0,0,3,material={"text3D":True,"emission":100,"emissionColor":"#ff0000",
                "faceMaterialMode":"common","color":"#ff0000","receiveLight":False,"castShadow":False,
                "captionCutEnabled":True,"captionCutAxis":"x"})
            a["text"]="B8O"
            a["props"].update(fontSize=36,rotationY=35)
            a["animation"]={"material.captionCutPosition":{"values":[-75,75],"easing":"linear"}}
            b=None
        elif tube:
            a=clip(1,"light",0,0,3,light={"lightType":"fluorescent","props":{
                "tubeLength":100,"emitterSize":8,"rotationZ":90,"intensity":1000,"glassMaterial":True,
                "tubeBloomStrength":0,"color":"#e0f5ff"},"keys":[]})
            b=None
        elif sky:
            p={"rotationX":90,"celestialSize":3,"celestialHalo":0,"intensity":1000,"bloomContribution":100}
            a=clip(1,"light",0,0,3,light={"lightType":"directional","props":{**p,"directionalMode":"sun","rotationY":-8},"keys":[]})
            b=clip(2,"light",1,0,3,light={"lightType":"directional","props":{**p,"directionalMode":"moon","rotationY":8,"moonPhase":50},"keys":[]})
        else:
            a=clip(1,"text",0,0,3,material={"text3D":True,"emission":100,"emissionColor":"#ff0000",
                "faceMaterialMode":"common","color":"#ff0000","receiveLight":False,"castShadow":False})
            a["text"]="I"
            a["props"].update(x=-12,fontSize=32)
            b=clip(2,"particle",1,0,3,particle={"type":"minecraftBillboard","motion":"spark","count":1,
                "size":24,"opacity":100,"spread":0,"depth":0,"speed":0,"gravity":0,"wind":0,
                "lifetime":1,"loop":1,"seed":1,"sprite":"1x1:ffffffff","color":"#0000ff"})
            b["props"]["x"]=12
        camera=clip(3,"camera",2,1,1,cameraItem={"projection":"orthographic","x":0,"y":0,"z":2000,
            "rotationX":0,"rotationY":0,"rotationZ":0,"zoom":100,"fov":45,"bloomStrength":400,
            "bloomRadius":40,"bloomThreshold":0,"bloomExposure":800})
        if cut or procedural or forest:
            camera["cameraItem"]["bloomStrength"]=0
        doc={"schema":"tokie-project/1","name":"Fixed bloom WebM regression","width":160,"height":90,"fps":1,
            "initialProjection":"orthographic","layerCount":3,"position":0,"assets":[],"items":[a,camera] if tube or cut or procedural or forest else [a,b,camera]}
        off,on,again=self.editor_fixed_frames(doc,fmt)
        self.assert_bloom_frames(off,on,again,sky,tube,cut,procedural,forest)

    def editor_fixed_frames(self,doc,fmt):
        sys.path.insert(0, str(ROOT / "scripts"))
        import render_browser as renderer
        def route_static(route):
            url=route.request.url
            if url==MODULE_URL:
                route.fulfill(status=200,body=self.bundle,content_type="application/javascript",
                    headers={"Access-Control-Allow-Origin":"*"})
                return
            if not url.startswith(renderer.ORIGIN+"/"):route.abort();return
            path=renderer.local_static(url[len(renderer.ORIGIN):].split("?",1)[0])
            if path is None:route.abort();return
            if path.suffix in (".js",".mjs"):
                route.fulfill(path=str(path),content_type="application/javascript")
            else:route.fulfill(path=str(path))
        with self.sync_playwright() as pw:
            instance=pw.chromium.launch(headless=True,args=["--enable-unsafe-swiftshader"])
            try:
                page=instance.new_page(viewport={"width":800,"height":600},device_scale_factor=1,service_workers="block")
                page.route("**/*",route_static)
                page.goto(renderer.render_url("v6"),wait_until="load")
                self.assertTrue(page.evaluate("isSecureContext && typeof VideoEncoder === 'function' && typeof VideoFrame === 'function'"))
                awaitable="doc=>TokieOfflineFrames.init(doc,160,90)"
                page.evaluate(awaitable,doc)
                page.evaluate("""(fmt)=>{
                    document.getElementById("renderOpen").click();
                    const format=document.getElementById("renderFormat");
                    format.value=fmt;format.dispatchEvent(new Event("change"));
                    const audio=document.getElementById("renderWebAudio");
                    audio.checked=false;audio.dispatchEvent(new Event("change"));
                    const fps=document.getElementById("renderFps");
                    fps.value="1";fps.dispatchEvent(new Event("input"));
                }""",fmt)
                self.assertFalse(page.locator("#renderStart").is_disabled(),page.locator("#renderLocalHint").inner_text())
                page.evaluate("()=>document.getElementById('renderStart').click()")
                page.wait_for_function("""()=>{
                    const status=document.getElementById("renderJobStatus").textContent;
                    const link=document.getElementById("renderDownload");
                    return (!link.hidden&&link.href.startsWith("blob:"))||status.startsWith("フレーム確定描画停止:");
                }""",timeout=90000)
                status=page.locator("#renderJobStatus").inner_text()
                self.assertTrue(status.startswith("書き出し完了"),status)
                result=page.evaluate("""async()=>{
                    const link=document.getElementById("renderDownload");
                    const blob=await (await fetch(link.href)).blob();
                    return {bytes:Array.from(new Uint8Array(await blob.arrayBuffer())),type:blob.type};
                }""")
                self.assertEqual(result["type"],"video/"+fmt)
            finally:instance.close()
        with tempfile.TemporaryDirectory() as folder:
            path=Path(folder)/("bloom."+fmt)
            path.write_bytes(bytes(result["bytes"]))
            self.assertGreater(path.stat().st_size,100)
            probe=json.loads(subprocess.check_output(["ffprobe","-v","error","-show_streams","-show_format","-of","json",str(path)],timeout=30))
            video=[s for s in probe["streams"] if s["codec_type"]=="video"]
            self.assertEqual(len(video),1)
            self.assertEqual((video[0]["width"],video[0]["height"]),(160,90))
            self.assertFalse(any(s["codec_type"]=="audio" for s in probe["streams"]))
            self.assertAlmostEqual(float(probe["format"]["duration"]),3,delta=.15)
            raw=decode_video_frames(["ffmpeg","-v","error","-i",str(path),"-map","0:v:0","-fps_mode","passthrough","-f","rawvideo","-pix_fmt","rgb24","-"],timeout=30)
            size=160*90*3
            self.assertEqual(len(raw),3*size)
            return tuple(raw[n*size:(n+1)*size] for n in range(3))

    def assert_bloom_frames(self,off,on,again,sky,tube,cut,procedural,forest):
        size=len(off)
        if procedural or forest:
            for frame in (off,on,again):
                self.assertGreater(sum(frame),1000)
            self.assertGreater(sum(abs(a-b) for a,b in zip(off,on)),1000)
            self.assertGreater(sum(abs(a-b) for a,b in zip(on,again)),1000)
            return
        if cut:
            self.assertGreater(sum(off),1000)
            self.assertGreater(sum(again),sum(off)+1000)
            self.assertGreater(sum(again),sum(on)+1000)
            return
            # Inspect encoded pixels outside the unbloomed geometry; allow
            # lossy-codec drift, but require a visible increase only on frame 1.
            lit=sum(1 for i in range(0,size,3) if max(off[i:i+3])<=8 and max(again[i:i+3])<=8 and max(on[i:i+3])>24)
            self.assertGreater(lit,40)
            self.assertGreater(sum(on),max(sum(off),sum(again))+1000)
            if not sky and not tube:
                mixed=sum(1 for i in range(0,size,3) if max(off[i:i+3])<=8 and on[i]>12 and on[i+2]>12)
                self.assertGreater(mixed,10)

    def test_editor_fixed_webm_fluorescent_surface_bloom(self):
        self.check_editor_bloom(sky=False,tube=True)

    def test_editor_fixed_webm_earth_caption(self):
        self.check_editor_bloom(sky=False,forest=True,earth=True)

    def test_editor_fixed_mp4_earth_caption(self):
        self.check_editor_bloom(sky=False,forest=True,earth=True,fmt="mp4")

    def test_editor_fixed_webm_terrain_caption(self):
        self.check_editor_bloom(sky=False,forest=True,terrain=True)

    def test_editor_fixed_mp4_terrain_caption(self):
        self.check_editor_bloom(sky=False,forest=True,terrain=True,fmt="mp4")

    def test_editor_fixed_webm_forest_caption(self):
        self.check_editor_bloom(sky=False,forest=True)

    def test_editor_fixed_mp4_forest_caption(self):
        self.check_editor_bloom(sky=False,forest=True,fmt="mp4")

    def test_editor_fixed_webm_procedural_caption(self):
        self.check_editor_bloom(sky=False,procedural=True)

    def test_editor_fixed_mp4_procedural_caption(self):
        self.check_editor_bloom(sky=False,procedural=True,fmt="mp4")

    def test_editor_fixed_webm_caption_cut(self):
        self.check_editor_bloom(sky=False,cut=True)

    def test_editor_fixed_mp4_caption_cut(self):
        self.check_editor_bloom(sky=False,cut=True,fmt="mp4")

    def check_editor_screen(self, fmt, invalid=None, video=False, boundary=None, portrait=False, psd=None, caption=False, glb=False):
        # Normal hosted editor (not offlineRender mode). Only fixture loading is
        # bridged; the UI, frame callback, pinned WebCodecs and download are real.
        from io import BytesIO
        from PIL import Image
        from test_screen_container_browser import (project, video_project, video_fixture,
                                                   boundary_video_project, expected_video_yellow,
                                                   portrait_project, portrait_fixture, psd_project, psd_bundle, caption_project, glb_fixture, glb_project, glb_group_project, W, H, FPS)
        sys.path.insert(0, str(ROOT / "scripts"))
        import render_browser as renderer
        doc = project()
        media = {}
        for aid, color in ((20, (255, 0, 0)), (21, (0, 255, 0))):
            stream = BytesIO()
            Image.new("RGB", (W, H), color).save(stream, format="PNG")
            media[str(aid)] = list(stream.getvalue())
        if portrait:
            doc = portrait_project()
            stream = BytesIO()
            portrait_fixture().save(stream, format="PNG")
            media["20"] = list(stream.getvalue())
        if caption:
            doc = caption_project()
        if glb:
            content = glb_fixture()
            doc = glb_project(content)
            media["22"] = list(content)
            if glb == "group":
                second = glb_fixture((0.,1.,0.))
                doc = glb_group_project(content, second)
                media["23"] = list(second)
        bundle = None
        if psd:
            doc,content = psd_project(psd)
            media["20"] = list(content)
            bundle = psd_bundle()
        transition = None
        if video:
            doc = video_project()
            with tempfile.TemporaryDirectory() as folder:
                source = video_fixture(Path(folder))
                media["20"] = list(source.read_bytes())
                if boundary:
                    doc, transition = boundary_video_project(source, boundary)
        if invalid == "image":
            media["20"] = [0, 1, 2, 3]
        if invalid == "unmuted":
            doc["items"][5]["props"]["muted"] = False
        if invalid == "camera":
            next(c for c in doc["items"] if c["id"] == 3)["cameraItem"]["dofBlur"] = 10
        origin = "https://tokie.test/"
        def route_static(route):
            url = route.request.url
            if url == MODULE_URL:
                route.fulfill(status=200, body=self.bundle, content_type="application/javascript",
                              headers={"Access-Control-Allow-Origin": "*"})
                return
            if url == renderer.PSD_URL and bundle is not None:
                route.fulfill(status=200, body=bundle, content_type="application/javascript")
                return
            if not url.startswith(origin):
                route.abort()
                return
            path = renderer.local_static(url[len(origin):].split("?", 1)[0])
            if path is None:
                route.abort()
                return
            if path.name == "index.html":
                html = path.read_text(encoding="utf-8")
                marker = "setupOfflineFrames();\nsetupPerformance();"
                assert html.count(marker) == 1
                bridge = """globalThis.__screenExportTest={load:async(doc,media)=>{
                    const state=nativeValidate(doc);
                    for(const a of state.assets){
                        a.file=new File([new Uint8Array(media[a.id])],a.path,{type:a.kind==="video"?"video/webm":a.kind==="psd"?"image/vnd.adobe.photoshop":a.kind==="model"?"model/gltf-binary":"image/png"});a.url=URL.createObjectURL(a.file);
                        if(a.kind==="model")await TokieModelPreview.verifyAsset(a.file,a.modelMeta);
                        if(a.kind==="psd"){
                            a.psd=await decodePsd(a.file);
                            if(JSON.stringify(a.psd.meta)!==JSON.stringify(a.psdMeta)||a.psd.warnings.length)throw Error("PSD fixture metadata or warnings mismatch");
                        }
                    }
                    nativeInstall(state);
                },snapshot:()=>nativeSnapshot(),seek:t=>{stopClock();position=t;show();}};\n"""
                if caption:
                    # Test-only instrumentation: keep actual rendering rows unchanged.
                    bridge += """{
                        const trace=[];
                        function stats(c){
                            if(!c)return null;
                            const d=c.getContext("2d").getImageData(0,0,c.width,c.height).data;
                            let visible=0,red=0,nonblack=0,maxR=0,maxG=0,maxB=0;
                            for(let i=0;i<d.length;i+=4){
                                const [r,g,b,a]=[d[i],d[i+1],d[i+2],d[i+3]];
                                if(a>0){visible++;if(r||g||b)nonblack++;
                                    if(r>120&&r>g+60&&r>b+60)red++;
                                    maxR=Math.max(maxR,r);maxG=Math.max(maxG,g);maxB=Math.max(maxB,b);}
                            }
                            return {width:c.width,height:c.height,visible,red,nonblack,maxR,maxG,maxB};
                        }
                        function record(stage,details,canvas){
                            try{trace.push({stage,time:position,...details,pixels:stats(canvas)});}
                            catch(e){trace.push({stage,time:position,probeError:String(e)});}
                            if(trace.length>36)trace.shift();
                        }
                        const captionRow=screenCaptionRow;
                        screenCaptionRow=function(c,camera,rig,frame,...rest){
                            const row=captionRow(c,camera,rig,frame,...rest);
                            record("capture",{id:c.id,camera:camera.id,opacity:row?.opacity??null,
                                scale:row?.scale??null,rotationY:evaluated(c,"rotationY"),
                                material:materialRenderSettings(c),error:String(frame.solids.get(camera.id+":"+c.id)?.error||""),
                                pending:screenSolidsPending(frame.solids)},row?.surface);
                            return row;
                        };
                        const feed=renderScreenFeed;
                        renderScreenFeed=function(c,frame,ancestry=[],...rest){
                            const result=feed(c,frame,ancestry,...rest);
                            record("feed",{id:c.id,ancestry,status:result.status},result.canvas);
                            return result;
                        };
                        __screenExportTest.trace=()=>({trace:trace.slice(),screens:[...document.querySelectorAll("canvas[data-screen-id]")].map(c=>({id:c.dataset.screenId,status:c.dataset.screenStatus,pixels:stats(c)}))});
                    }\n"""
                route.fulfill(body=html.replace(marker, bridge + marker), content_type="text/html; charset=utf-8")
            elif path.suffix in (".js", ".mjs"):
                route.fulfill(path=str(path), content_type="application/javascript")
            else:
                route.fulfill(path=str(path))
        with self.sync_playwright() as pw:
            browser = pw.chromium.launch(headless=True, args=["--enable-unsafe-swiftshader"])
            try:
                page = browser.new_page(viewport={"width":800,"height":600}, service_workers="block")
                page.route("**/*", route_static)
                page.goto(origin, wait_until="load")
                self.assertTrue(page.evaluate("isSecureContext && typeof VideoEncoder === 'function'"))
                page.evaluate("([d,m])=>__screenExportTest.load(d,m)", [doc,media])
                if (video or portrait or psd) and not invalid:
                    samples = ((.375,False),(.625,True),(.375,False))
                    if boundary:
                        at = transition - doc["items"][5]["offset"] + doc["items"][5]["start"]
                        samples = ((at-.002,False),(at+.002,True),(at-.002,False),(at,True))
                    for at, yellow in samples:
                        page.evaluate("t=>__screenExportTest.seek(t)",at)
                        page.wait_for_function("""yellow=>{const c=document.querySelector("canvas[data-screen-id=\'1\']");if(!c)return false;const [r,g,b]=c.getContext("2d").getImageData(c.width/2,c.height/2,1,1).data;return r>150&&b<80&&(yellow?g>150:g<80);}""",arg=yellow,timeout=15000)
                    page.evaluate("()=>__screenExportTest.seek(0)")
                if caption:
                    for at,active in ((.375,True),(.875,False),(.625,True)):
                        page.evaluate("t=>__screenExportTest.seek(t)",at)
                        try:
                            page.wait_for_function("""active=>{const c=document.querySelector("canvas[data-screen-id='1']");if(!c)return false;const d=c.getContext("2d").getImageData(0,0,c.width,c.height).data;let n=0;for(let i=0;i<d.length;i+=4)if(d[i]>120&&d[i]>d[i+1]+60&&d[i]>d[i+2]+60)n++;return active?n>500:n===0;}""",arg=active,timeout=15000)
                        finally:
                            print("A6b1 screen trace at "+str(at)+": "+json.dumps(page.evaluate("()=>__screenExportTest.trace()"),ensure_ascii=False),flush=True)
                    page.evaluate("()=>__screenExportTest.seek(0)")
                before = page.evaluate("()=>__screenExportTest.snapshot()")
                page.evaluate("""({fmt,fps})=>{
                    document.getElementById("renderOpen").click();
                    const format=document.getElementById("renderFormat");
                    format.value=fmt;format.dispatchEvent(new Event("change"));
                    const audio=document.getElementById("renderWebAudio");
                    audio.checked=false;audio.dispatchEvent(new Event("change"));
                    const rate=document.getElementById("renderFps");rate.value=String(fps);rate.dispatchEvent(new Event("input"));
                }""", {"fmt":fmt,"fps":FPS})
                self.assertFalse(page.locator("#renderStart").is_disabled(), page.locator("#renderLocalHint").inner_text())
                page.evaluate("()=>document.getElementById('renderStart').click()")
                page.wait_for_function("""()=>{
                    const status=document.getElementById("renderJobStatus").textContent,link=document.getElementById("renderDownload");
                    return (!link.hidden&&link.href.startsWith("blob:"))||status.startsWith("フレーム確定描画停止:");
                }""", timeout=90000)
                status = page.locator("#renderJobStatus").inner_text()
                self.assertEqual(page.evaluate("()=>__screenExportTest.snapshot()"), before)
                if invalid:
                    self.assertTrue(status.startswith("フレーム確定描画停止:"), status)
                    self.assertIn("未対応カメラ設定" if invalid == "camera" else "ミュート素材" if invalid == "unmuted" else "素材", status)
                    self.assertTrue(page.locator("#renderDownload").is_hidden())
                    return
                if fmt == "mp4" and "WebCodecsエンコーダーに非対応" in status:
                    self.skipTest(status)
                self.assertTrue(status.startswith("書き出し完了"), status)
                result = page.evaluate("""async()=>{
                    const blob=await (await fetch(document.getElementById("renderDownload").href)).blob();
                    return {bytes:Array.from(new Uint8Array(await blob.arrayBuffer())),type:blob.type};
                }""")
                self.assertEqual(result["type"], "video/" + fmt)
            finally:
                browser.close()
        with tempfile.TemporaryDirectory() as folder:
            output = Path(folder) / ("screen." + fmt)
            output.write_bytes(bytes(result["bytes"]))
            probe = json.loads(subprocess.check_output(["ffprobe","-v","error","-show_streams","-show_format","-of","json",str(output)],timeout=30))
            self.assertEqual(len(probe["streams"]), 1)
            v = probe["streams"][0]
            self.assertEqual((v["codec_type"],v["width"],v["height"]), ("video",W,H))
            self.assertIn(v["codec_name"], ["h264"] if fmt == "mp4" else ["vp9","vp8"])
            self.assertAlmostEqual(float(probe["format"]["duration"]), 1, delta=.10)
            raw = decode_video_frames(["ffmpeg","-v","error","-i",str(output),"-map","0:v:0","-fps_mode","passthrough","-pix_fmt","rgb24","-threads","1","-f","rawvideo","pipe:1"], timeout=30)
            size = W*H*3
            self.assertEqual(len(raw), FPS*size)
            counts = []
            for n in range(FPS):
                pixels = Image.frombytes("RGB",(W,H),raw[n*size:(n+1)*size]).getdata()
                red = green = blue = yellow = 0
                for r,g,b in pixels:
                    red += r>120 and r>g+60 and r>b+60
                    green += g>120 and g>r+60 and g>b+60
                    blue += b>120 and b>r+60 and b>g+60
                    yellow += r>120 and g>120 and b<80
                counts.append((red,green,blue,yellow))
                with self.subTest(frame=n, source_video=video):
                    yellow_expected = video and (expected_video_yellow(doc, n, transition)
                                                 if boundary else 4<=n<6)
                    if glb:
                        if 2<=n<6:
                            self.assertGreater(red+green if glb=="group" else red,100)
                        else:
                            self.assertLess(red+green,10)
                        if glb!="group":
                            self.assertLess(green,10)
                        continue
                    if yellow_expected or (portrait or psd) and 4<=n<6:
                        self.assertGreater(yellow,2000)
                        self.assertLess(red,10)
                    else:
                        self.assertGreater(red,500 if caption else 2000) if 2<=n<6 else self.assertLess(red,10)
                        self.assertLess(yellow,10)
                    self.assertLess(green,10)
                    self.assertGreater(blue,20)
            print(f"browser screen {fmt}, source_video={video}: RGB counts={counts}",flush=True)

    def test_editor_screen_glb_group_webm(self):
        self.check_editor_screen("webm", glb="group")

    def test_editor_screen_glb_webm(self):
        self.check_editor_screen("webm", glb=True)

    def test_editor_screen_glb_mp4(self):
        self.check_editor_screen("mp4", glb=True)

    def test_editor_screen_webm(self):
        self.check_editor_screen("webm")

    def test_editor_screen_mp4(self):
        self.check_editor_screen("mp4")

    def test_editor_screen_video_webm(self):
        self.check_editor_screen("webm", video=True)

    def test_editor_screen_video_mp4(self):
        self.check_editor_screen("mp4", video=True)

    def test_editor_screen_video_nominal_boundary_webm(self):
        self.check_editor_screen("webm", video=True, boundary="nominal")

    def test_editor_screen_video_exact_pts_boundary_webm(self):
        self.check_editor_screen("webm", video=True, boundary="pts")

    def test_editor_screen_portrait_webm(self):
        self.check_editor_screen("webm", portrait=True)

    def test_editor_screen_v6_side_webm(self):
        self.check_editor_screen("webm", caption=True)

    def test_editor_screen_psd_layers_webm(self):
        self.check_editor_screen("webm", psd="layers")

    def test_editor_screen_psd_portrait_webm(self):
        self.check_editor_screen("webm", psd="portrait")

    def test_editor_screen_video_unmuted_rejected(self):
        self.check_editor_screen("webm", video=True, invalid="unmuted")

    def test_editor_screen_unsupported_camera(self):
        self.check_editor_screen("webm", invalid="camera")

    def test_editor_screen_corrupt_image(self):
        self.check_editor_screen("webm", invalid="image")
    def test_editor_fixed_webm_material_billboard_bloom(self):
        self.check_editor_bloom(sky=False)

    def test_editor_fixed_webm_shared_sky_bloom(self):
        self.check_editor_bloom(sky=True)

    def test_real_fixed_webm_with_audio(self):
        self.check_container("webm", True)

    def test_real_fixed_mp4_video_only(self):
        self.check_container("mp4", False)

    def test_real_fixed_mp4_with_audio(self):
        self.check_container("mp4", True)
