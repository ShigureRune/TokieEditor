import os,shutil,tempfile,unittest
from importlib.util import find_spec
from pathlib import Path
from test_screen_container_browser import project,glb_project,glb_fixture,render_browser,decode_video_frames,W,H,FPS
from test_audio_patch_browser import browser_path

def setUpModule():
    global Image
    if not all(find_spec(x) for x in ("PIL","playwright")) or not all(shutil.which(x) for x in ("ffmpeg","ffprobe")):
        if os.environ.get("TOKIE_REQUIRE_BROWSER_TEST")=="1":
            raise AssertionError("Playwright, PIL and FFmpeg/ffprobe required")
        raise unittest.SkipTest("optional Chromium/container integration")
    from PIL import Image

def shot(doc,angle=0):
    door,_,cam,_,_,actor,wall=doc["items"]
    door["screenItem"].update(portal=True,cameraPass=True,width=72,height=72)
    lens=dict(cam["cameraItem"],projection="perspective",fov=70,zoom=100,z=24,dofBlur=2,focusDistance=150,focusRange=50)
    eye=dict(cam,id=12,worldId=1,layer=6,cameraItem=dict(lens,keys=[
        dict(time=0,frame=lens,ease="linear"),dict(time=.875,frame=dict(lens,z=-18),ease="linear")]))
    cam["cameraItem"].update(z=0,x=300 if angle else 0,rotationY=angle)
    doc["items"]=[door,cam,eye]
    return door,cam,eye,actor,wall

def light(idx,layer,z):
    return dict(id=idx,kind="light",text="point",name="point",asset=None,start=0,length=1,layer=layer,worldId=layer//7+1,
        offset=0,fadeIn=0,fadeOut=0,props={},animation={},effects={},light=dict(lightType="point",
        props=dict(x=0,y=0,z=z,intensity=150,range=2000,emitterVisible=False,color="#ffffff"),keys=[]))

def render(doc,root,ext):
    out=root/("shot."+ext)
    render_browser.render(doc,root,out,fps=FPS,executable=browser_path())
    raw=decode_video_frames(["ffmpeg","-v","error","-i",str(out),"-pix_fmt","rgb24","-threads","1","-f","rawvideo","pipe:1"],timeout=30)
    n=W*H*3
    assert len(raw)==n*FPS
    return [Image.frombytes("RGB",(W,H),raw[i:i+n]) for i in range(0,len(raw),n)]

class PortalTransport(unittest.TestCase):
    def test_rotated_camera(self):
        doc=project()
        door,cam,eye,_,wall=shot(doc,90)
        wall.update(layer=8,worldId=2,props=dict(x=180,rotationY=90,scale=200))
        doc["items"].append(wall)
        doc["assets"]=doc["assets"][1:]
        with tempfile.TemporaryDirectory() as td:
            root=Path(td)
            image=Image.new("RGB",(W,H),"lime")
            image.paste("blue",(W//2+12,0,W//2+20,H))
            image.save(root/"green.png")
            frames=render(doc,root,"mp4")
            centers=[]
            for k,im in enumerate(frames):
                self.assertGreater(im.getpixel((160,90))[1],140,k)
                marker=[x for x in range(W) if im.getpixel((x,H//2))[2]>130]
                self.assertTrue(marker,k)
                centers.append(sum(marker)/len(marker))
            self.assertGreater(min(centers),W//2)
            self.assertGreater(centers[-1],centers[0])
            self.assertLess(max(abs(x-y) for x,y in zip(centers,centers[1:])),5,centers)
    def test_direct_glb(self):
        data=glb_fixture()
        doc=glb_project(data)
        door,cam,eye,actor,_=shot(doc)
        door["screenItem"].update(lightPass=True,width=40,height=40)
        actor.update(layer=8,worldId=2,start=0,length=1,props=dict(z=-150,scale=110))
        doc["items"].extend([actor,light(10,5,150)])
        doc["assets"]=doc["assets"][1:]
        with tempfile.TemporaryDirectory() as td:
            root=Path(td)
            (root/"red.glb").write_bytes(data)
            frames=render(doc,root,"webm")
            im=frames[4]
            self.assertGreater(im.getpixel((160,90))[0],65)
            self.assertLess(im.getpixel((212,96))[0],40)

    def test_spot_floor_and_wall(self):
        doc=project()
        door,cam,eye,block,wall=shot(doc)
        door["screenItem"].update(lightPass=True,width=48,height=48)
        wall.update(layer=8,worldId=2,props=dict(z=-150,rotationX=42,scale=220))
        block.update(start=0,length=1,layer=2,worldId=1,props=dict(z=75,scale=2))
        lamp=light(10,5,150)
        lamp["light"]["lightType"]="spot"
        lamp["light"]["props"].update(rotationX=-90,angle=70,softness=10)
        doc["items"].extend([wall,block,lamp])
        with tempfile.TemporaryDirectory() as td:
            root=Path(td)
            Image.new("RGB",(W,H),"lime").save(root/"green.png")
            Image.new("RGB",(W,H),"red").save(root/"red.png")
            im=render(doc,root,"mp4")[4]
            self.assertLess(im.getpixel((160,90))[1],40)
            self.assertGreater(im.getpixel((185,90))[1],100)
            self.assertLess(im.getpixel((230,90))[1],40)

    def test_lamp_moves_without_spill(self):
        doc=project()
        door,cam,eye,_,wall=shot(doc)
        door["screenItem"].update(lightTravel=True)
        wall.update(layer=8,worldId=2,props=dict(z=-150,scale=200))
        lamp=light(10,5,90)
        lamp["light"]["keys"]=[dict(time=0,field="z",value=90,ease="linear"),dict(time=.875,field="z",value=-15,ease="linear")]
        ambient=dict(light(11,10,0),light=dict(lightType="ambient",props=dict(intensity=1)))
        doc["items"].extend([wall,lamp,ambient])
        doc["assets"]=doc["assets"][1:]
        with tempfile.TemporaryDirectory() as td:
            root=Path(td)
            Image.new("RGB",(W,H),"lime").save(root/"green.png")
            frames=render(doc,root,"mp4")
            self.assertLess(frames[4].getpixel((160,90))[1],40)
            self.assertGreater(frames[7].getpixel((160,90))[1],100)

    def test_two_doors_and_cycle(self):
        doc=project()
        mid,third=doc["items"][3:5]
        door,cam,eye,red,wall=shot(doc)
        mid.update(props=dict(z=-9))
        mid["screenItem"].update(portal=True,cameraPass=True,width=40,height=40)
        third["cameraItem"].update(z=0)
        red.update(start=0,length=1,layer=16,worldId=3,props=dict(z=-140,scale=220))
        back=dict(door,id=21,layer=17,worldId=3,props=dict(z=-80,x=800),
                  screenItem=dict(portal=True,cameraId=3,width=8,height=8,lightPass=True))
        door["screenItem"]["lightPass"]=mid["screenItem"]["lightPass"]=True
        doc["items"].extend([mid,third,red,back])
        doc["assets"]=doc["assets"][:1]
        with tempfile.TemporaryDirectory() as td:
            root=Path(td)
            Image.new("RGB",(W,H),"red").save(root/"red.png")
            frames=render(doc,root,"mp4")
            for k,im in enumerate(frames):
                self.assertGreater(im.getpixel((160,90))[0],120,k)

    def test_manual_and_reload(self):
        from playwright.sync_api import sync_playwright
        prefix="http://127.0.0.1:8765/"
        def serve(route):
            url=route.request.url
            path=render_browser.local_static(url[len(prefix):].split("?",1)[0]) if url.startswith(prefix) else None
            if not path:
                route.abort()
            elif path.name=="index.html":
                marker="setupOfflineFrames();"
                bridge="""globalThis.transportTest={load:d=>nativeInstall(nativeValidate(d)),
                save:()=>nativeSnapshot(),select:id=>select(clips.find(c=>c.id===id),true),
                apply:s=>applyCodeText(s,false),edit:commit=>cameraItemAutoChange(commit),
                fixed:t=>{const canvas=document.createElement("canvas");canvas.width=320;canvas.height=180;
                    return paintFixedScreenFrame(canvas.getContext("2d"),clips,new Map(),t,new Map())},
                state:t=>{const ix=portalFrameIndex(clips,t);return [ix.root,ix.shot?.id,ix.shot?.portalRig?.rotationY]}};"""
                html=path.read_text(encoding="utf-8")
                route.fulfill(content_type="text/html; charset=utf-8",body=html.replace(marker,bridge+marker))
            else:
                route.fulfill(path=str(path))
        doc=project()
        door,cam,eye,_,_=shot(doc,90)
        doc["assets"]=[]
        del eye["cameraItem"]["keys"]
        del door["screenItem"]["cameraPass"]
        with sync_playwright() as pw:
            browser=pw.chromium.launch(headless=True,executable_path=browser_path())
            try:
                page=browser.new_page()
                errors=[]
                page.on("pageerror",lambda e:errors.append(str(e)))
                page.route("**/*",serve)
                page.goto(prefix,wait_until="load")
                page.evaluate("d=>{transportTest.load(d);transportTest.select(1)}",doc)
                self.assertFalse(page.locator("#portal-cameraPass").is_checked())
                page.evaluate("""()=>{document.querySelector('#portal-cameraPass').click();
                   transportTest.apply(JSON.stringify([{match:{id:1},set:{screenItem:{lightTravel:true,lightPass:true}}}]));
                   transportTest.select(12);
                   document.querySelector('[data-camera-item-field="z"]').value='-18';
                   transportTest.edit(false)}""")
                self.assertEqual(page.evaluate("()=>transportTest.state(0)"),[2,12,90])
                page.evaluate("()=>transportTest.edit(true)")
                saved=page.evaluate("()=>transportTest.save()")
                settings=next(x for x in saved["items"] if x["id"]==1)["screenItem"]
                self.assertTrue(all(settings[k] for k in ["cameraPass","lightPass","lightTravel"]))
                self.assertEqual(page.evaluate("()=>transportTest.state(.5)"),[2,12,90])
                page.evaluate("d=>transportTest.load(d)",saved)
                self.assertEqual(page.evaluate("()=>transportTest.state(.5)"),[2,12,90])
                self.assertEqual(page.evaluate("()=>transportTest.state(0)[0]"),1)
                self.assertTrue(page.evaluate("()=>[0,.5].every(t=>transportTest.fixed(t))"))
                self.assertFalse(errors)
            finally:
                browser.close()
