"""One small fixed-frame export covering aperture, exit plane and automatic passage."""
import tempfile
import unittest
import math
import struct
import subprocess
import wave
from pathlib import Path

from test_screen_container_browser import W, H, FPS, project, render_browser, decode_video_frames


class PortalBrowserTests(unittest.TestCase):
    def test_partial_and_sound(self):
        from PIL import Image
        doc = project()
        door, _, camera, _, _, actor, _ = doc["items"]
        door["screenItem"].update(portal=True, width=84, height=84)
        camera["cameraItem"].update(x=300, z=0)
        actor.update(worldId=1, layer=1, start=0, length=1,
                     props=dict(rotationY=45, scale=80),
                     animation=dict(z=dict(easing="linear", values=[120,-90])))
        tone = dict(actor, id=9, layer=2, kind="audio", asset=30, props=dict(volume=80),
                    animation=dict(actor["animation"], x=dict(easing="linear", values=[-1200,900])))
        doc["items"] = [door, camera, actor, tone]
        doc["assets"][1] = dict(id=30,kind="audio",name="tone.wav",duration=1)
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            Image.new("RGB", (W,H), "red").save(root / "red.png")
            with wave.open(str(root / "tone.wav"), "wb") as wav:
                wav.setparams((1,2,48000,0,"NONE",""))
                wav.writeframes(b"".join(struct.pack("<h",int(8000*math.sin(n*.06))) for n in range(48000)))
            out = root / "pass.webm"
            render_browser.render(doc,root,out,fps=FPS)
            raw = decode_video_frames(["ffmpeg","-v","error","-i",str(out),"-pix_fmt","rgb24","-threads","1","-f","rawvideo","pipe:1"],timeout=30)
            def red(frame,x):
                return raw[(frame*H*W+90*W+x)*3]
            self.assertGreater(red(4,95),150)   # outside, in W1
            self.assertGreater(red(4,180),150)  # through the opening
            self.assertLess(red(4,225),50)      # behind the wall
            pcm=subprocess.check_output(["ffmpeg","-v","error","-i",str(out),"-ac","2","-ar","48000","-f","s16le","-"])
            samples=list(struct.iter_unpack("<hh",pcm))
            def levels(start):
                return [sum(abs(v[ch]) for v in samples[start:start+4000]) for ch in (0,1)]
            left,right=levels(1000)
            self.assertGreater(left,right*1.2)
            left,right=levels(43000)
            self.assertGreater(right,left*1.2)

    def test_passage(self):
        from PIL import Image
        doc = project()
        door, _, camera, _, _, actor, wall = doc["items"]
        doc["items"] = [door, camera, actor, wall]
        door["screenItem"].update(portal=True, width=120, height=120)
        camera["cameraItem"].update(x=300, z=0)
        wall.update(worldId=2, layer=8, props=dict(x=300, z=-100))
        # A red wall between the virtual eye and the exit must be clipped.
        doc["items"].append(dict(wall, id=8, layer=10, asset=20, props=dict(x=300, z=100)))
        # At frame 4 the centre crosses the aperture. By frame 7 the
        # traveller must disappear behind its edge, not continue in W1.
        actor.update(worldId=1, layer=1, start=0, length=1, props=dict(scale=10),
                     animation=dict(x=dict(easing="linear", values=[-100, 100]),
                                    z=dict(easing="linear", values=[70, -70])))
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            Image.new("RGB", (W, H), "red").save(root / "red.png")
            Image.new("RGB", (W, H), "lime").save(root / "green.png")
            out = root / "portal.mp4"
            render_browser.render(doc, root, out, fps=FPS)
            raw = decode_video_frames(["ffmpeg", "-v", "error", "-i", str(out),
                                       "-pix_fmt", "rgb24", "-threads", "1",
                                       "-f", "rawvideo", "pipe:1"], timeout=30)
            def pixel(frame, x, y):
                i = (frame * H * W + y * W + x) * 3
                return tuple(raw[i:i+3])
            self.assertGreater(pixel(0, 160, 90)[1], 160)
            self.assertLess(max(pixel(0, 110, 40)), 50)
            self.assertGreater(pixel(0, 60, 90)[0], 160)
            self.assertGreater(pixel(4, 174, 90)[0], 160)
            self.assertLess(max(pixel(7, 260, 90)), 50)
