"""Real encoded file regression, using the pinned runtime codec package."""
import base64
import json
import os
import subprocess
import tempfile
import unittest
from pathlib import Path


class FrameExportCodecBrowserTest(unittest.TestCase):
    def _run_export(self, fmt):
        bundle = os.environ.get("TOKIE_MEDIABUNNY_BUNDLE")
        if not bundle:
            if os.environ.get("TOKIE_REQUIRE_MP4_CODEC") == "1":
                self.fail("required codec bundle not configured")
            self.skipTest("codec bundle not configured; dedicated CI step runs this test")
        bundle = Path(bundle)
        self.assertTrue(bundle.is_file(), str(bundle))
        from playwright.sync_api import sync_playwright
        engine = Path(__file__).resolve().parents[1] / "engine"
        cdn = "https://cdn.jsdelivr.net/npm/mediabunny@1.65.2/+esm"
        with sync_playwright() as pw:
            channel = os.environ.get("TOKIE_CODEC_BROWSER_CHANNEL")
            browser = pw.chromium.launch(headless=True, **({"channel": channel} if channel else {}))
            try:
                page = browser.new_page()
                page.route("http://localhost/", lambda route: route.fulfill(
                    status=200, content_type="text/html", body="<!doctype html><title>Codec test</title>"))
                page.route(cdn, lambda route: route.fulfill(
                    status=200, content_type="text/javascript",
                    headers={"access-control-allow-origin": "*"}, path=str(bundle)))
                page.goto("http://localhost/")
                page.add_script_tag(path=str(engine / "tokie-web-export.js"))
                page.add_script_tag(path=str(engine / "tokie-frame-export.js"))
                result = page.evaluate("""async fmt => {
                    const m=await import("https://cdn.jsdelivr.net/npm/mediabunny@1.65.2/+esm");
                    if(!TokieFrameExport.supported())throw Error("WebCodecs unavailable");
                    const vc=await m.getFirstEncodableVideoCodec(fmt==="mp4"?["avc"]:["vp9","vp8"],
                        {width:160,height:90,frameRate:12});
                    const ac=await m.getFirstEncodableAudioCodec(fmt==="mp4"?["aac"]:["opus"],
                        {numberOfChannels:2,sampleRate:48000});
                    if(!vc||!ac)return {unsupported:true,vc,ac};
                    const signal=new AbortController().signal;
                    const pcm=new AudioBuffer({length:48000,numberOfChannels:2,sampleRate:48000});
                    for(let c=0;c<2;c++){
                        const ch=pcm.getChannelData(c);
                        for(let i=12000;i<36000;i++)ch[i]=.3*Math.sin(2*Math.PI*440*i/48000);
                    }
                    const times=[],progress=[];
                    const blob=await TokieFrameExport.encode({
                        width:160,height:90,fps:12,start:2,end:3,format:fmt,quality:"standard",signal,
                        audioBuffer:pcm,draw:(ctx,t)=>{
                            times.push(t);
                            ctx.fillStyle=t<2.5?"#ff0000":"#0000ff";ctx.fillRect(0,0,160,90);
                        },onProgress:(n,total)=>progress.push([n,total])
                    });
                    const url=URL.createObjectURL(blob);
                    try{
                        // Decode the generated video's embedded audio using the production mixer.
                        const clip={id:1,kind:"video",start:0,length:1,offset:0,layer:0,props:{visible:true},url,file:blob};
                        const mixed=await TokieFrameExport.mixAudio({
                            clips:[clip],start:0,end:1,duration:1,signal,
                            sample:(_c,k)=>k==="volume"?100:0
                        });
                        const ch=mixed.getChannelData(0),rms=(a,b)=>Math.sqrt(ch.slice(a,b).reduce((s,x)=>s+x*x,0)/(b-a));
                        const bytes=new Uint8Array(await blob.arrayBuffer());
                        let str="";for(let i=0;i<bytes.length;i+=8192)str+=String.fromCharCode(...bytes.subarray(i,i+8192));
                        return {type:blob.type,data:btoa(str),times,progress,vc,ac,
                            before:rms(1000,8000),during:rms(16000,30000),after:rms(40000,47000)};
                    }finally{URL.revokeObjectURL(url);}
                }""", fmt)
            finally:
                browser.close()
        if result.get("unsupported"):
            if fmt == "mp4":
                message = "runner lacks H.264/AAC WebCodecs: " + str(result)
                if os.environ.get("TOKIE_REQUIRE_MP4_CODEC") == "1":
                    self.fail(message)
                self.skipTest(message)
            self.fail("WebM video/audio codecs unavailable: " + str(result))
        self.assertEqual(result["type"], "video/" + fmt)
        self.assertEqual(len(result["times"]), 12)
        for i, t in enumerate(result["times"]):
            self.assertAlmostEqual(t, 2 + i / 12, places=8)
        self.assertEqual(result["progress"][-1], [12, 12])
        self.assertLess(result["before"], .035)
        self.assertGreater(result["during"], .08)
        self.assertLess(result["after"], .035)
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / ("output." + fmt)
            path.write_bytes(base64.b64decode(result["data"]))
            info = json.loads(subprocess.check_output([
                "ffprobe", "-v", "error", "-count_frames", "-show_streams",
                "-show_format", "-of", "json", str(path)
            ]))
            video = next(s for s in info["streams"] if s["codec_type"] == "video")
            audio = next(s for s in info["streams"] if s["codec_type"] == "audio")
            self.assertEqual((video["width"], video["height"]), (160, 90))
            self.assertEqual(int(video["nb_read_frames"]), 12)
            self.assertIn(video["codec_name"], ("vp8", "vp9") if fmt == "webm" else ("h264",))
            self.assertEqual(audio["codec_name"], "opus" if fmt == "webm" else "aac")
            self.assertEqual((int(audio["sample_rate"]), audio["channels"]), (48000, 2))
            self.assertAlmostEqual(float(info["format"]["duration"]), 1, delta=.12)
            pixels = subprocess.check_output(["ffmpeg", "-v", "error", "-i", str(path),
                "-map", "0:v:0", "-vf", "scale=1:1", "-pix_fmt", "rgb24", "-f", "rawvideo", "-"])
            self.assertEqual(len(pixels), 36)
            self.assertGreater(pixels[0], 180)
            self.assertLess(pixels[2], 70)
            self.assertGreater(pixels[-1], 180)
            self.assertLess(pixels[-3], 70)

    def test_webm_with_embedded_audio(self):
        self._run_export("webm")

    def test_mp4_with_embedded_audio_when_supported(self):
        self._run_export("mp4")
