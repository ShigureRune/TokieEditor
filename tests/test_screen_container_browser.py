"""A2–A4b: real PC fixed-frame screen exports decoded from the final containers."""
import copy
import hashlib
import urllib.request
from functools import lru_cache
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
from ffmpeg_test_utils import decode_video_frames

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



def glb_fixture(color=(1., 0., 0.), opacity=1.):
    """Minimal opaque colored glTF 2.0 triangle, independent of downloaded assets."""
    # A 3-vertex, non-indexed triangle (positions and float normals).
    positions = struct.pack("<9f", -1., -1., 0., 1., -1., 0., 0., 1., 0.)
    normals = struct.pack("<9f", *(0., 0., 1.) * 3)
    data = positions + normals
    data += bytes(-len(data) % 4)
    scene = dict(asset=dict(version="2.0"), buffers=[dict(byteLength=len(data))],
        bufferViews=[dict(buffer=0,byteOffset=0,byteLength=len(positions)),
                     dict(buffer=0,byteOffset=len(positions),byteLength=len(normals))],
        accessors=[dict(bufferView=0,componentType=5126,count=3,type="VEC3",
                        min=[-1,-1,0],max=[1,1,0]),
                   dict(bufferView=1,componentType=5126,count=3,type="VEC3")],
        materials=[dict(doubleSided=True,pbrMetallicRoughness=dict(
            baseColorFactor=[*color,opacity],metallicFactor=0.,roughnessFactor=1.),
            **({"alphaMode":"BLEND"} if opacity<1 else {}))],
        meshes=[dict(primitives=[dict(attributes=dict(POSITION=0,NORMAL=1),material=0)])],
        nodes=[dict(mesh=0)], scenes=[dict(nodes=[0])],scene=0)
    encoded=json.dumps(scene,separators=(",",":")).encode()
    encoded += b" " * (-len(encoded) % 4)
    return (struct.pack("<III",0x46546c67,2,12+8+len(encoded)+8+len(data))
            +struct.pack("<II",len(encoded),0x4e4f534a)+encoded
            +struct.pack("<II",len(data),0x004e4942)+data)


def glb_project(content):
    doc = project()
    doc["assets"] = [a for a in doc["assets"] if a["id"] != 20]
    doc["assets"].append(dict(id=22,kind="model",name="red.glb",duration=1,
        modelMeta=dict(size=len(content),hash=hashlib.sha256(content).hexdigest(),
            min=[-1,-1,0],max=[1,1,0],dimensions=[2,2,0])))
    doc["items"][5].update(kind="model",asset=22,name="GLB triangle",
        props=dict(x=0,y=0,z=0,scale=100))
    return doc

def glb_group_project(red, green):
    doc = glb_project(red)
    doc["assets"].append(dict(id=23,kind="model",name="green.glb",duration=1,
        modelMeta=dict(size=len(green),hash=hashlib.sha256(green).hexdigest(),
            min=[-1,-1,0],max=[1,1,0],dimensions=[2,2,0])))
    front = copy.deepcopy(doc["items"][5])
    front.update(id=8, asset=23, name="GLB front", layer=16,
                 props=dict(x=0,y=0,z=150,scale=100))
    doc["items"].append(front)
    return doc


def caption_project():
    doc = project()
    doc["assets"] = [a for a in doc["assets"] if a["id"] != 20]
    doc["items"][5].update(kind="text",asset=None,text="O",name="V6 side",
        # Text defaults to y=400 in nativeValidate; center it in the 320x180 camera.
        props=dict(x=0,y=0,z=0,scale=100,fontSize=112,rotationY=90,strokeWidth=0),
        material=dict(text3D=True,extrusionDepth=64,bevelEnabled=False,
                      color="#ff0000",sideColor="#ff0000",bevelColor="#ff0000",
                      emissionColor="#ff0000",emission=100))
    return doc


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


@lru_cache(maxsize=1)
def psd_bundle():
    # Exactly the decoder used by the editor, not a test compositor.
    with urllib.request.urlopen(render_browser.PSD_URL, timeout=20) as response:
        content = response.read(8 * 1024 * 1024 + 1)
    if not content or len(content) > 8 * 1024 * 1024:
        raise AssertionError("unexpected ag-psd bundle size")
    return content


def psd_fixture():
    """Real uncompressed 8-bit RGB PSD with independent RGBA layers."""
    w,h = 64,36
    specs = [("Yellow",(255,255,0),True),("Red",(255,0,0),False),
             ("Green",(0,255,0),True)]
    records, channels = [], []
    for name,color,hidden in specs:
        encoded = name.encode("ascii")
        pascal = bytes([len(encoded)]) + encoded
        pascal += b"\0" * (-len(pascal) % 4)
        extra = struct.pack(">II",0,0) + pascal
        values = [(-1,255),*enumerate(color)]
        records.append(struct.pack(">iiiiH",0,0,h,w,len(values))
            + b"".join(struct.pack(">hI",k,2+w*h) for k,v in values)
            + b"8BIMnorm" + bytes([255,0,2 if hidden else 0,0])
            + struct.pack(">I",len(extra)) + extra)
        channels.extend(b"\0\0"+bytes([v])*(w*h) for k,v in values)
    layer_info = struct.pack(">h",len(records)) + b"".join(records+channels)
    layer_info += b"\0" * (len(layer_info) % 2)
    section = struct.pack(">I",len(layer_info)) + layer_info + struct.pack(">I",0)
    # Composite is always red; a correct result must read the actual layers.
    content = (struct.pack(">4sH6sHIIHH",b"8BPS",1,b"\0"*6,3,h,w,8,3)
               + struct.pack(">III",0,0,len(section)) + section
               + b"\0\0" + b"\xff"*(w*h) + b"\0"*(2*w*h))
    meta = dict(hash=hashlib.sha256(content).hexdigest(),width=w,height=h,
                layers=[dict(id=str(i),name=name,visible=not hidden)
                        for i,(name,color,hidden) in enumerate(specs)])
    return content,meta


def psd_project(mode):
    content,meta = psd_fixture()
    doc = project()
    doc["assets"][0].update(kind="psd",name="layers.psd",psdMeta=meta)
    item = doc["items"][5]
    item.update(kind="psd",psdLayers={"0":dict(blink="show",period=.5,closed=.25)})
    if mode == "portrait":
        item.update(characterId="char-"+"2"*32,
                    portrait=dict(mode="psd",mouthClosed="2",mouthOpen="1",
                                  controls=dict(blink=False,mouth="open")))
    elif mode != "layers":
        raise ValueError(mode)
    return doc,content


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

    def check_container(self, fmt, start=None, end=None, video=False, boundary=None, portrait=False, psd=None, caption=False):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            self.Image.new("RGB", (W, H), (255, 0, 0)).save(root / "red.png")
            self.Image.new("RGB", (W, H), (0, 255, 0)).save(root / "green.png")
            doc = video_project() if video else project()
            if portrait:
                doc = portrait_project()
                portrait_fixture().save(root / "red.png")
            if caption:
                doc = caption_project()
            ag_psd = None
            if psd:
                doc,content = psd_project(psd)
                (root / "layers.psd").write_bytes(content)
                ag_psd = root / "ag-psd.js"
                ag_psd.write_bytes(psd_bundle())
            transition = None
            if video:
                source = video_fixture(root)
                if boundary:
                    doc, transition = boundary_video_project(source, boundary)
            original = copy.deepcopy(doc)
            output = root / ("screen." + fmt)
            self.assertEqual(render_browser.render(doc, root, output, fps=FPS,
                                                  start=start, end=end, ag_psd=ag_psd), output)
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

            pixels = decode_video_frames([
                "ffmpeg", "-v", "error", "-i", str(output), "-map", "0:v:0",
                "-fps_mode", "passthrough", "-pix_fmt", "rgb24", "-threads", "1",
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
                    if yellow_expected or (portrait or psd) and 4 <= a + k < 6:
                        self.assertGreater(yellow, 2000, "offset video second color")
                        self.assertLess(red, 10)
                    elif 2 <= a + k < 6:
                        self.assertGreater(red, 500 if caption else 2000, "W3 media through both screens")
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

    def test_screen_glb_single_fixed_webm(self):
        data=glb_fixture()
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp)
            (root / "red.glb").write_bytes(data)
            self.Image.new("RGB",(W,H),(0,255,0)).save(root / "green.png")
            doc=glb_project(data)
            original=copy.deepcopy(doc)
            output=root / "glb.webm"
            self.assertEqual(render_browser.render(doc,root,output,fps=FPS),output)
            self.assertEqual(doc,original)
            rgb=subprocess.check_output(["ffmpeg","-v","error","-i",str(output),
                "-map","0:v:0","-pix_fmt","rgb24","-threads","1",
                "-f","rawvideo","pipe:1"],timeout=30)
            size=W*H*3
            self.assertEqual(len(rgb),8*size)
            reds=[]
            for n in range(8):
                pixels=self.Image.frombytes("RGB",(W,H),rgb[n*size:(n+1)*size])
                reds.append(sum(a>120 and a>b+60 and a>c+60 for a,b,c in pixels.getdata()))
            self.assertEqual(reds[:2],[0,0])
            self.assertGreater(min(reds[2:6]),100)
            self.assertEqual(reds[6:],[0,0])

    def test_screen_glb_single_fixed_mp4(self):
        data=glb_fixture()
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp)
            (root / "red.glb").write_bytes(data)
            self.Image.new("RGB",(W,H),(0,255,0)).save(root / "green.png")
            doc=glb_project(data)
            output=root / "glb.mp4"
            self.assertEqual(render_browser.render(doc,root,output,fps=FPS),output)
            rgb=subprocess.check_output(["ffmpeg","-v","error","-i",str(output),
                "-map","0:v:0","-pix_fmt","rgb24","-threads","1",
                "-f","rawvideo","pipe:1"],timeout=30)
            size=W*H*3
            self.assertEqual(len(rgb),8*size)
            reds=[sum(a>120 and a>b+60 and a>c+60
                for a,b,c in self.Image.frombytes("RGB",(W,H),rgb[n*size:(n+1)*size]).getdata())
                for n in range(8)]
            self.assertEqual(reds[:2],[0,0])
            self.assertGreater(min(reds[2:6]),100)
            self.assertEqual(reds[6:],[0,0])

    def test_screen_glb_group_shared_depth_webm(self):
        red, green = glb_fixture(), glb_fixture((0.,1.,0.))
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp)
            (root / "red.glb").write_bytes(red)
            (root / "green.glb").write_bytes(green)
            self.Image.new("RGB",(W,H),(0,255,0)).save(root / "green.png")
            active_counts=[]
            for reversed_layers in (False,True):
                doc=glb_group_project(red,green)
                if reversed_layers:
                    doc["items"][5]["layer"]=16
                    next(c for c in doc["items"] if c["id"]==8)["layer"]=15
                original=copy.deepcopy(doc)
                output=root / ("group-reverse.webm" if reversed_layers else "group.webm")
                self.assertEqual(render_browser.render(doc,root,output,fps=FPS),output)
                self.assertEqual(doc,original)
                raw=subprocess.check_output(["ffmpeg","-v","error","-i",str(output),
                    "-map","0:v:0","-pix_fmt","rgb24","-threads","1",
                    "-f","rawvideo","pipe:1"],timeout=30)
                size=W*H*3
                self.assertEqual(len(raw),8*size)
                counts=[]
                for n in range(8):
                    pixels=self.Image.frombytes("RGB",(W,H),raw[n*size:(n+1)*size]).getdata()
                    counts.append((sum(r>120 and r>g+60 and r>b+60 for r,g,b in pixels),
                                   sum(g>120 and g>r+60 and g>b+60 for r,g,b in pixels)))
                self.assertTrue(all(max(r,g)>100 for r,g in counts[2:6]),counts)
                self.assertTrue(all(r<10 and g<10 for r,g in counts[:2]+counts[6:]),counts)
                active_counts.append(counts[3])
            # Shared Z-buffer keeps the nearer opaque model independent
            # of the two items' timeline order.
            self.assertEqual(active_counts[0][0]>active_counts[0][1],
                             active_counts[1][0]>active_counts[1][1])

    def test_screen_solids_with_planar_layer_between(self):
        red,green=glb_fixture(),glb_fixture((0.,1.,0.))
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp)
            (root/"red.glb").write_bytes(red)
            (root/"green.glb").write_bytes(green)
            self.Image.new("RGB",(W,H),(0,255,0)).save(root/"green.png")
            doc=glb_group_project(red,green)
            # A planar caption separates the two independent depth runs.
            doc["items"].append(dict(id=10,kind="text",text="X",name="X",asset=None,
                start=.25,length=.5,layer=15,offset=0,fadeIn=0,fadeOut=0,
                props=dict(x=90,y=0,fontSize=24,color="#0000ff"),animation={},effects={}))
            output=root/"interleaved.webm"
            self.assertEqual(render_browser.render(doc,root,output,fps=FPS),output)

    def test_screen_v6_side_webm(self):
        self.check_container("webm", caption=True)

    def test_screen_mixed_v6_glb_shared_depth_webm(self):
        data=glb_fixture()
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp)
            (root / "red.glb").write_bytes(data)
            self.Image.new("RGB",(W,H),(0,255,0)).save(root / "green.png")
            results=[]
            for reverse in (False,True):
                doc=glb_project(data)
                caption=copy.deepcopy(caption_project()["items"][5])
                caption.update(id=8,layer=16,props=dict(x=0,y=0,z=150,scale=100,fontSize=112,strokeWidth=0))
                caption["material"].update(color="#00ff00",sideColor="#00ff00",bevelColor="#00ff00",emissionColor="#00ff00")
                doc["items"].append(caption)
                if reverse:
                    doc["items"][5]["layer"]=16
                    caption["layer"]=15
                output=root / ("mixed-reverse.webm" if reverse else "mixed.webm")
                self.assertEqual(render_browser.render(doc,root,output,fps=FPS),output)
                raw=subprocess.check_output(["ffmpeg","-v","error","-i",str(output),
                    "-map","0:v:0","-pix_fmt","rgb24","-threads","1",
                    "-f","rawvideo","pipe:1"],timeout=30)
                size=W*H*3
                self.assertEqual(len(raw),8*size)
                pixels=self.Image.frombytes("RGB",(W,H),raw[3*size:4*size]).getdata()
                counts=(sum(r>120 and r>g+60 and r>b+60 for r,g,b in pixels),
                        sum(g>120 and g>r+60 and g>b+60 for r,g,b in pixels))
                self.assertGreater(counts[0],100,counts)
                self.assertGreater(counts[1],100,counts)
                results.append(counts)
            for a,b in zip(*results):
                self.assertAlmostEqual(a,b,delta=max(30,a*.05))

    def test_screen_separated_transparent_glb(self):
        red=glb_fixture(opacity=.45)
        green=glb_fixture((0.,1.,0.),opacity=.55)
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp)
            (root/"red.glb").write_bytes(red)
            (root/"green.glb").write_bytes(green)
            self.Image.new("RGB",(W,H),(0,0,0)).save(root/"green.png")
            doc=glb_group_project(red,green)
            output=root/"transparent-glb.webm"
            self.assertEqual(render_browser.render(doc,root,output,fps=FPS),output)
            raw=subprocess.check_output(["ffmpeg","-v","error","-i",str(output),
                "-map","0:v:0","-pix_fmt","rgb24","-threads","1","-f","rawvideo","pipe:1"],timeout=30)
            size=W*H*3
            self.assertEqual(len(raw),8*size)
            pixels=list(self.Image.frombytes("RGB",(W,H),raw[3*size:4*size]).getdata())
            self.assertGreater(sum(r>35 and g>35 and b<min(r,g)*.7 for r,g,b in pixels),100)

    def test_screen_separated_transparent_captions(self):
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp)
            self.Image.new("RGB",(W,H),(0,255,0)).save(root/"green.png")
            doc=caption_project()
            back=doc["items"][5]
            back.update(text="O")
            back["props"].update(rotationY=0)
            back["material"].update(opacity=45,transmission=0)
            front=copy.deepcopy(back)
            front.update(id=8,layer=16)
            front["props"].update(z=180,x=20)
            front["material"].update(color="#00ff00",sideColor="#00ff00",bevelColor="#00ff00",
                                     emissionColor="#00ff00",opacity=55)
            doc["items"].append(front)
            output=root/"transparent.webm"
            self.assertEqual(render_browser.render(doc,root,output,fps=FPS),output)
            raw=subprocess.check_output(["ffmpeg","-v","error","-i",str(output),
                "-map","0:v:0","-pix_fmt","rgb24","-threads","1","-f","rawvideo","pipe:1"],timeout=30)
            size=W*H*3
            self.assertEqual(len(raw),8*size)
            pixels=list(self.Image.frombytes("RGB",(W,H),raw[3*size:4*size]).getdata())
            self.assertGreater(sum(r>60 and r>g+30 for r,g,b in pixels),100)
            self.assertGreater(sum(g>60 and g>r+30 for r,g,b in pixels),100)
            # The overlapping antialiased surfaces retain both color channels.
            self.assertGreater(sum(r>35 and g>35 and b<min(r,g)*.7 for r,g,b in pixels),30)
            back["material"]["opacity"]=100
            output=root/"opaque-back.webm"
            self.assertEqual(render_browser.render(doc,root,output,fps=FPS),output)
            raw=subprocess.check_output(["ffmpeg","-v","error","-i",str(output),
                "-map","0:v:0","-pix_fmt","rgb24","-threads","1","-f","rawvideo","pipe:1"],timeout=30)
            pixels=list(self.Image.frombytes("RGB",(W,H),raw[3*size:4*size]).getdata())
            self.assertGreater(sum(r>35 and g>35 and b<min(r,g)*.7 for r,g,b in pixels),30)

    def test_screen_intersecting_transparent_glb(self):
        red=glb_fixture(opacity=.5)
        green=glb_fixture((0.,1.,0.),opacity=.5)
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp)
            (root/"red.glb").write_bytes(red)
            (root/"green.glb").write_bytes(green)
            self.Image.new("RGB",(W,H),(0,0,0)).save(root/"green.png")
            doc=glb_group_project(red,green)
            doc["items"][5]["props"].update(z=0,rotationY=35)
            doc["items"][-1]["props"].update(z=0,rotationY=-35)
            output=root/"intersecting-glb.webm"
            self.assertEqual(render_browser.render(doc,root,output,fps=FPS),output)
            raw=subprocess.check_output(["ffmpeg","-v","error","-i",str(output),
                "-map","0:v:0","-pix_fmt","rgb24","-threads","1","-f","rawvideo","pipe:1"],timeout=30)
            size=W*H*3
            image=self.Image.frombytes("RGB",(W,H),raw[3*size:4*size])
            pixels=list(image.getdata())
            self.assertGreater(sum(r>35 and g>35 and b<min(r,g)*.7 for r,g,b in pixels),100)
            # The front surface changes across the intersection.
            differences=[[],[]]
            for i,(r,g,b) in enumerate(pixels):
                if r>35 and g>35 and b<min(r,g)*.7:
                    differences[(i%W)//(W//2)].append(r-g)
            self.assertTrue(all(differences))
            self.assertLess(sum(differences[0])/len(differences[0])*sum(differences[1])/len(differences[1]),0)

    def test_screen_intersecting_transparent_captions(self):
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp)
            self.Image.new("RGB",(W,H),(0,255,0)).save(root/"green.png")
            doc=caption_project()
            back=doc["items"][5]
            back["props"].update(rotationY=35)
            back["material"].update(opacity=45,transmission=0)
            front=copy.deepcopy(back)
            front.update(id=8,layer=16)
            front["props"]["rotationY"]=-35
            front["material"].update(color="#00ff00",sideColor="#00ff00",bevelColor="#00ff00",emissionColor="#00ff00")
            doc["items"].append(front)
            output=root/"intersecting.webm"
            self.assertEqual(render_browser.render(doc,root,output,fps=FPS),output)
            raw=subprocess.check_output(["ffmpeg","-v","error","-i",str(output),
                "-map","0:v:0","-pix_fmt","rgb24","-threads","1","-f","rawvideo","pipe:1"],timeout=30)
            size=W*H*3
            image=self.Image.frombytes("RGB",(W,H),raw[3*size:4*size])
            pixels=list(image.getdata())
            self.assertGreater(sum(r>50 and r>g+25 for r,g,b in pixels),50)
            self.assertGreater(sum(g>50 and g>r+25 for r,g,b in pixels),50)

    def test_screen_native_refractive_caption_with_opaque_background(self):
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp)
            self.Image.new("RGB",(W,H),(0,255,0)).save(root/"green.png")
            doc=caption_project()
            back=doc["items"][5]
            back["props"].update(rotationY=0)
            front=copy.deepcopy(back)
            front.update(id=8,layer=16,text="O")
            front["props"].update(z=150,x=25)
            front["material"].update(transmission=70,emission=0,opacity=100)
            doc["items"].append(front)
            output=root/"glass.webm"
            self.assertEqual(render_browser.render(doc,root,output,fps=FPS),output)
            glass=subprocess.check_output(["ffmpeg","-v","error","-i",str(output),
                "-map","0:v:0","-pix_fmt","rgb24","-threads","1","-f","rawvideo","pipe:1"])
            front["material"]["transmission"]=0
            output=root/"opaque.webm"
            self.assertEqual(render_browser.render(doc,root,output,fps=FPS),output)
            opaque=subprocess.check_output(["ffmpeg","-v","error","-i",str(output),
                "-map","0:v:0","-pix_fmt","rgb24","-threads","1","-f","rawvideo","pipe:1"])
            self.assertEqual(len(glass),len(opaque))
            size=W*H*3
            self.assertGreater(sum(abs(a-b) for a,b in zip(glass[3*size:4*size],opaque[3*size:4*size])),10000)

    def test_screen_glb_world_light_and_v6_opacity(self):
        data=glb_fixture()
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp)
            (root / "red.glb").write_bytes(data)
            self.Image.new("RGB",(W,H),(0,255,0)).save(root / "green.png")
            def frame(doc,name):
                output=root / (name+".webm")
                self.assertEqual(render_browser.render(doc,root,output,fps=FPS),output)
                raw=subprocess.check_output(["ffmpeg","-v","error","-i",str(output),
                    "-map","0:v:0","-pix_fmt","rgb24","-threads","1","-f","rawvideo","pipe:1"],timeout=30)
                size=W*H*3
                self.assertEqual(len(raw),8*size)
                return self.Image.frombytes("RGB",(W,H),raw[3*size:4*size])
            brightness=[]
            for intensity in (15,300):
                doc=glb_project(data)
                doc["items"].append(dict(id=9,kind="light",text="ambient",name="ambient",asset=None,start=0,length=1,layer=18,
                    offset=0,fadeIn=0,fadeOut=0,
                    props={"visible":True},animation={},effects={},light={"lightType":"ambient",
                    "props":{"intensity":intensity,"color":"#ffffff"},"keys":[]}))
                pixels=frame(doc,"light"+str(intensity)).getdata()
                brightness.append(sum(r for r,g,b in pixels))
            self.assertGreater(brightness[1],brightness[0]+1000,brightness)
            brightness=[]
            for opacity in (35,100):
                doc=caption_project()
                doc["items"][5]["material"]["opacity"]=opacity
                pixels=frame(doc,"caption"+str(opacity)).getdata()
                brightness.append(sum(r for r,g,b in pixels))
            self.assertGreater(brightness[1],brightness[0]+1000,brightness)

    def test_screen_audio_export_sync(self):
        import math
        import wave
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp)
            self.Image.new("RGB",(W,H),(50,80,50)).save(root/"green.png")
            self.Image.new("RGB",(W,H),(50,80,50)).save(root/"red.png")
            with wave.open(str(root/"tone.wav"),"wb") as wav:
                wav.setparams((1,2,48000,0,"NONE","not compressed"))
                wav.writeframes(b"".join(struct.pack("<h",int(12000*math.sin(2*math.pi*440*n/48000))) for n in range(48000)))
            doc=project()
            doc["assets"].append(dict(id=24,kind="audio",name="tone.wav",duration=1))
            doc["items"].append(dict(id=9,kind="audio",text="tone",name="tone",asset=24,
                start=.25,length=.5,layer=16,offset=0,fadeIn=0,fadeOut=0,
                props={"visible":True,"volume":100,"pan":0,"muted":False},animation={},effects={}))
            for ext in ("mp4","webm"):
                output=root/("screen-audio."+ext)
                self.assertEqual(render_browser.render(doc,root,output,fps=FPS),output)
                raw=subprocess.check_output(["ffmpeg","-v","error","-i",str(output),"-map","0:a:0",
                    "-ac","1","-ar","48000","-f","s16le","pipe:1"])
                samples=struct.unpack("<"+"h"*(len(raw)//2),raw)
                def peak(a,b):return max(abs(v) for v in samples[int(a*48000):int(b*48000)])
                self.assertLess(peak(.04,.15),100)
                self.assertGreater(peak(.35,.55),1000)
                self.assertLess(peak(.85,.95),100)

    def test_screen_surface_light(self):
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp)
            self.Image.new("RGB",(W,H),(50,80,50)).save(root/"green.png")
            self.Image.new("RGB",(W,H),(50,80,50)).save(root/"red.png")
            for target,layer in ((1,2),(4,10)):
                brightness=[]
                for intensity in (10,300):
                    doc=project()
                    doc["items"].append(dict(id=9,kind="light",text="ambient",name="ambient",
                        asset=None,start=0,length=1,layer=layer,offset=0,fadeIn=0,fadeOut=0,
                        props={"visible":True},animation={},effects={},light={"lightType":"ambient",
                        "props":{"intensity":intensity,"color":"#ffffff","targetMode":"selected","targetIds":str(target)},"keys":[]}))
                    output=root/("surface"+str(target)+"-"+str(intensity)+".webm")
                    self.assertEqual(render_browser.render(doc,root,output,fps=FPS),output)
                    raw=subprocess.check_output(["ffmpeg","-v","error","-i",str(output),
                        "-map","0:v:0","-pix_fmt","rgb24","-threads","1","-f","rawvideo","pipe:1"])
                    size=W*H*3
                    pixels=self.Image.frombytes("RGB",(W,H),raw[3*size:4*size]).getdata()
                    brightness.append(sum(g for r,g,b in pixels))
                self.assertGreater(brightness[1],brightness[0]+1000,brightness)

    def test_screen_planar_world_light(self):
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp)
            self.Image.new("RGB",(W,H),(180,30,30)).save(root / "red.png")
            self.Image.new("RGB",(W,H),(0,255,0)).save(root / "green.png")
            brightness=[]
            for intensity in (15,100):
                doc=project()
                doc["items"].append(dict(id=9,kind="light",text="ambient",name="ambient",asset=None,
                    start=0,length=1,layer=18,offset=0,fadeIn=0,fadeOut=0,props={"visible":True},
                    animation={},effects={},light={"lightType":"ambient",
                    "props":{"intensity":intensity,"color":"#ffffff"},"keys":[]}))
                output=root / ("planar"+str(intensity)+".webm")
                self.assertEqual(render_browser.render(doc,root,output,fps=FPS),output)
                raw=subprocess.check_output(["ffmpeg","-v","error","-i",str(output),
                    "-map","0:v:0","-pix_fmt","rgb24","-threads","1","-f","rawvideo","pipe:1"],timeout=30)
                size=W*H*3
                pixels=self.Image.frombytes("RGB",(W,H),raw[3*size:4*size]).getdata()
                brightness.append(sum(r for r,g,b in pixels))
            self.assertGreater(brightness[1],brightness[0]+1000,brightness)

    def test_screen_glb_point_light_uses_editor_coordinates(self):
        data=glb_fixture()
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp)
            (root/"red.glb").write_bytes(data)
            self.Image.new("RGB",(W,H),(0,255,0)).save(root/"green.png")
            brightness=[]
            for y in (-45,45):
                doc=glb_project(data)
                doc["items"][5]["props"]["y"]=45
                doc["items"].append(dict(id=9,kind="light",text="point",name="point",asset=None,
                    start=0,length=1,layer=18,offset=0,fadeIn=0,fadeOut=0,props={"visible":True},
                    animation={},effects={},light={"lightType":"point","keys":[],
                    "props":{"x":0,"y":y,"z":20,"range":40,"autoRange":False,
                             "intensity":300,"emitterVisible":False,"color":"#ffffff"}}))
                output=root / ("point"+str(y)+".webm")
                self.assertEqual(render_browser.render(doc,root,output,fps=FPS),output)
                raw=subprocess.check_output(["ffmpeg","-v","error","-i",str(output),
                    "-map","0:v:0","-pix_fmt","rgb24","-threads","1","-f","rawvideo","pipe:1"],timeout=30)
                size=W*H*3
                pixels=self.Image.frombytes("RGB",(W,H),raw[3*size:4*size]).getdata()
                brightness.append(sum(r for r,g,b in pixels))
            self.assertGreater(brightness[1],brightness[0]+1000,brightness)

    def test_screen_psd_layers_webm(self):
        self.check_container("webm", psd="layers")

    def test_screen_psd_portrait_mp4(self):
        self.check_container("mp4", psd="portrait")

    def test_screen_psd_hash_mismatch_rejected(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            doc,content = psd_project("layers")
            doc["assets"][0]["psdMeta"]["hash"] = "0"*64
            (root / "layers.psd").write_bytes(content)
            self.Image.new("RGB",(W,H),(0,255,0)).save(root / "green.png")
            bundle = root / "ag-psd.js"
            bundle.write_bytes(psd_bundle())
            output = root / "failed.webm"
            from playwright.sync_api import Error as PlaywrightError
            with self.assertRaisesRegex(PlaywrightError,"PSD metadata mismatch"):
                render_browser.render(doc,root,output,fps=FPS,ag_psd=bundle)
            self.assertFalse(output.exists())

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
