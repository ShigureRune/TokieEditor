"""Real fixed-frame WebCodecs container regression; no screen capture or mocks."""
import json
import math
import os
import shutil
import struct
import subprocess
import tempfile
import unittest
import urllib.error
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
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
            frames = subprocess.check_output(["ffmpeg", "-v", "error", "-i", str(path), "-map", "0:v:0", "-vsync", "0", "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], timeout=30)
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

    def test_real_fixed_webm_with_audio(self):
        self.check_container("webm", True)

    def test_real_fixed_mp4_video_only(self):
        self.check_container("mp4", False)

    def test_real_fixed_mp4_with_audio(self):
        self.check_container("mp4", True)
