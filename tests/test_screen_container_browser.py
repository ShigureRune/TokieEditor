"""A2–A4b: real PC fixed-frame screen exports decoded from the final containers."""
import copy
import json
import os
import shutil
import struct
import subprocess
import sys
import tempfile
import unittest
from fractions import Fraction
from importlib.util import find_spec
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "scripts"))
import render_browser

W, H, FPS = 320, 180, 8


def project():
    def item(cid, kind, layer, start=0, length=1, **fields):
        return dict(id=cid, kind=kind, layer=layer, worldId=layer // 7 + 1,
                    text=kind, name=kind, asset=None, start=start, length=length,
                    offset=0, fadeIn=0, fadeOut=0, props={}, animation={}, effects={}) | fields

    rig = dict(projection="orthographic", x=0, y=0, z=2000,
               rotationX=0, rotationY=0, rotationZ=0, zoom=100, fov=45)
    return dict(schema="tokie-project/1", name="A2 screen container",
                width=W, height=H, fps=FPS, position=0, layerCount=28,
                timelineWorldStarts=[0, 7, 14, 21], initialProjection="orthographic",
                assets=[dict(id=20, kind="image", name="red.png", duration=1),
                        dict(id=21, kind="image", name="green.png", duration=1)],
                items=[
                    item(1, "screen", 0, screenItem=dict(cameraId=3, width=W, height=H)),
                    item(2, "text", 1, props=dict(x=0, y=-45, fontSize=36, color="#0000ff", strokeWidth=0)) | {"text": "W1"},
                    item(3, "camera", 7, cameraItem=dict(rig)),
                    item(4, "screen", 8, screenItem=dict(cameraId=5, width=W, height=H)),
                    item(5, "camera", 14, cameraItem=dict(rig)),
                    item(6, "image", 15, start=.25, length=.5, asset=20),
                    item(7, "image", 21, asset=21),
                ])


def portrait_project():
    doc = project()
    doc["items"][5].update(characterId="char-"+"1"*32,
        portrait=dict(mode="atlas", width=W, height=H, expressions=["red","yellow"],
                      expression=0, cues=[dict(time=.25, expression=1)],
                      controls=dict(blink=False, mouth="open")))
    return doc


def portrait_fixture():
    from PIL import Image
    image = Image.new("RGBA", (W*6,H*2))
    # Body alone is deliberately green; only the selected mouth cell covers
    # it. Wrong expression, wrong mouth, or drawing the atlas whole fails.
    for i,color in enumerate(((255,0,0,255),(255,255,0,255))):
        image.paste((0,255,0,255),(0,i*H,W,(i+1)*H))
        image.paste(color,(W*3,i*H,W*4,(i+1)*H))
    return image


def video_project():
    doc = project()
    doc["assets"][0].update(kind="video", name="red-yellow.webm")
    # Test points lie 1/4 source frame inside each frame, not at a PTS boundary.
    # Opus pre-skip / container timestamp origins can shift a boundary by ms.
    doc["items"][5].update(kind="video", offset=.28125, props={"muted": True})
    return doc


def video_fixture(root):
    # Video has an audible track deliberately; exports must not leak it.
    path = root / "red-yellow.webm"
    subprocess.run(["ffmpeg", "-v", "error", "-f", "lavfi", "-i",
                    f"color=c=red:s={W}x{H}:r={FPS}:d=0.5",
                    "-f", "lavfi", "-i", f"color=c=yellow:s={W}x{H}:r={FPS}:d=0.5",
                    "-f", "lavfi", "-i", "sine=frequency=1000:sample_rate=48000:duration=1",
                    "-filter_complex", "[0:v][1:v]concat=n=2:v=1:a=0[v]",
                    "-map", "[v]", "-map", "2:a", "-c:v", "libvpx-vp9", "-threads", "1",
                    "-c:a", "libopus", "-t", "1", str(path)], check=True, timeout=30)
    pts = video_frame_pts(path)
    if len(pts) != FPS or any(abs(t-i/FPS) > .02 for i,t in enumerate(pts)):
        raise AssertionError(f"unexpected source video timestamps: {pts}")
    print(f"screen source frame PTS: {pts}", flush=True)
    return path


def video_frame_pts(path):
    # Older ffprobe releases may omit pts_time; request decoded frames
    # explicitly and read their best-effort presentation timestamps.
    probe = json.loads(subprocess.check_output([
        "ffprobe", "-v", "error", "-select_streams", "v:0", "-show_frames",
        "-show_entries", "frame=best_effort_timestamp_time,pts_time", "-of", "json",
        str(path)], timeout=30, text=True))
    return [float(frame.get("best_effort_timestamp_time") or frame["pts_time"])
            for frame in probe["frames"]]


def boundary_video_project(path, mode):
    """Test the container PTS hypothesis without biasing production seeks."""
    doc = video_project()
    transition = video_frame_pts(path)[FPS // 2]
    if mode not in ("nominal", "pts"):
        raise ValueError(mode)
    doc["items"][5]["offset"] = .25 if mode == "nominal" else round(transition - .25, 9)
    return doc, transition


def expected_video_yellow(doc, n, transition):
    item = doc["items"][5]
    at = n / FPS
    if not item["start"] <= at < item["start"] + item["length"]:
        return False
    # Decimal fixture timestamps are exact to ms; avoid binary float noise
    # in the test oracle only. This does not alter the renderer timestamps.
    return round(item["offset"] + at - item["start"], 9) >= round(transition, 9)


class ScreenContainerBrowserTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        required = os.environ.get("TOKIE_REQUIRE_BROWSER_TEST") == "1"
        if not find_spec("playwright") or not all(shutil.which(x) for x in ("ffmpeg", "ffprobe")):
            if required:
                raise AssertionError("Playwright and FFmpeg/ffprobe required")
            raise unittest.SkipTest("optional Chromium/container integration")
        from PIL import Image
        cls.Image = Image

    def check_container(self, fmt, start=None, end=None, video=False, boundary=None, portrait=False):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            self.Image.new("RGB", (W, H), (255, 0, 0)).save(root / "red.png")
            self.Image.new("RGB", (W, H), (0, 255, 0)).save(root / "green.png")
            doc = video_project() if video else project()
            if portrait:
                doc = portrait_project()
                portrait_fixture().save(root / "red.png")
            transition = None
            if video:
                source = video_fixture(root)
                if boundary:
                    doc, transition = boundary_video_project(source, boundary)
            original = copy.deepcopy(doc)
            output = root / ("screen." + fmt)
            self.assertEqual(render_browser.render(doc, root, output, fps=FPS,
                                                  start=start, end=end), output)
            self.assertEqual(doc, original)
            self.assertGreater(output.stat().st_size, 100)
            info = json.loads(subprocess.check_output([
                "ffprobe", "-v", "error", "-count_frames", "-show_streams",
                "-show_format", "-of", "json", str(output)], timeout=30))
            streams = info["streams"]
            self.assertEqual(sorted(s["codec_type"] for s in streams), ["audio", "video"])
            video_stream = next(s for s in streams if s["codec_type"] == "video")
            audio = next(s for s in streams if s["codec_type"] == "audio")
            self.assertEqual(video_stream["codec_name"], "h264" if fmt == "mp4" else "vp9")
            self.assertEqual(audio["codec_name"], "aac" if fmt == "mp4" else "opus")
            self.assertIn(fmt, info["format"]["format_name"].split(","))
            self.assertEqual((video_stream["width"], video_stream["height"]), (W, H))
            self.assertEqual(Fraction(video_stream["avg_frame_rate"]), FPS)
            a = round((start or 0) * FPS)
            b = round((end if end is not None else 1) * FPS)
            n = b - a
            self.assertEqual(int(video_stream["nb_read_frames"]), n)
            self.assertAlmostEqual(float(info["format"]["duration"]), n / FPS, delta=.10)

            pixels = subprocess.check_output([
                "ffmpeg", "-v", "error", "-i", str(output), "-map", "0:v:0",
                "-vsync", "0", "-pix_fmt", "rgb24", "-threads", "1",
                "-f", "rawvideo", "pipe:1"], timeout=30)
            size = W * H * 3
            self.assertEqual(len(pixels), size * n)
            counts = []
            for k in range(n):
                rgb = self.Image.frombytes("RGB", (W, H), pixels[k * size:(k + 1) * size])
                red = green = blue = yellow = 0
                for r, g, bl in rgb.getdata():
                    red += r > 120 and r > g + 60 and r > bl + 60
                    green += g > 120 and g > r + 60 and g > bl + 60
                    blue += bl > 120 and bl > r + 60 and bl > g + 60
                    yellow += r > 120 and g > 120 and bl < 80
                counts.append((red, green, blue, yellow))
                with self.subTest(frame=a + k):
                    yellow_expected = video and (expected_video_yellow(doc, a + k, transition)
                                                 if boundary else 4 <= a + k < 6)
                    if yellow_expected or portrait and 4 <= a + k < 6:
                        self.assertGreater(yellow, 2000, "offset video second color")
                        self.assertLess(red, 10)
                    elif 2 <= a + k < 6:
                        self.assertGreater(red, 2000, "W3 media through both screens")
                        self.assertLess(yellow, 10)
                    else:
                        self.assertLess(red, 10, "inactive media must disappear")
                        self.assertLess(yellow, 10)
                    self.assertLess(green, 10, "unreferenced W4 must not leak")
                    self.assertGreater(blue, 20, "W1 subtitle must remain on top")

            pcm = subprocess.check_output([
                "ffmpeg", "-v", "error", "-i", str(output), "-map", "0:a:0",
                "-ac", "1", "-ar", "48000", "-f", "s16le", "pipe:1"], timeout=30)
            self.assertGreater(len(pcm), 0)
            self.assertLessEqual(max(abs(x[0]) for x in struct.iter_unpack("<h", pcm)), 4)
            self.assertAlmostEqual(len(pcm) / (2 * 48000), n / FPS, delta=.10)
            print(f"screen container {fmt}: frames={n}, range={a}:{b}, RGB counts={counts}", flush=True)

    def test_screen_mp4_full_timeline(self):
        self.check_container("mp4")

    def test_screen_webm_selected_range(self):
        self.check_container("webm", start=.125, end=.875)

    def test_screen_video_mp4(self):
        self.check_container("mp4", video=True)

    def test_screen_video_webm(self):
        self.check_container("webm", start=.125, end=.875, video=True)

    def test_screen_video_nominal_boundary_webm(self):
        self.check_container("webm", video=True, boundary="nominal")

    def test_screen_video_exact_pts_boundary_webm(self):
        self.check_container("webm", video=True, boundary="pts")

    def test_screen_portrait_webm(self):
        self.check_container("webm", portrait=True)

    def test_corrupt_source_does_not_create_output(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            (root / "red.png").write_bytes(b"not a PNG")
            self.Image.new("RGB", (W, H), (0, 255, 0)).save(root / "green.png")
            output = root / "failed.mp4"
            from playwright.sync_api import Error as PlaywrightError
            with self.assertRaises(PlaywrightError):
                render_browser.render(project(), root, output, fps=FPS)
            self.assertFalse(output.exists())


if __name__ == "__main__":
    unittest.main()
