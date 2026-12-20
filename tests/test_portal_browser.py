"""One small fixed-frame export covering aperture, exit plane and automatic passage."""
import tempfile
import unittest
from pathlib import Path

from test_screen_container_browser import W, H, FPS, project, render_browser, decode_video_frames


class PortalBrowserTests(unittest.TestCase):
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
