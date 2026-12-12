"""Render the actual Tokie preview in isolated Chromium, then mux with FFmpeg."""
import argparse
import os
import sys
import copy
import json
import math
import mimetypes
import shutil
import subprocess
import tempfile
from pathlib import Path
from urllib.parse import urlsplit, unquote
from render_project import load_project, plan, f
from render_options import codec_options, range_options, frame_range, add_cli_options, validate_camera_fields

ROOT=(Path(sys._MEIPASS) if getattr(sys,"frozen",False) else Path(__file__).resolve().parent.parent).resolve()
ORIGIN="http://127.0.0.1:8765"
PSD_URL="https://cdn.jsdelivr.net/npm/ag-psd@30.2.0/dist/bundle.js"
LOCAL_PSD="/engine/vendor/offline/ag-psd/bundle.js"
MAX_BYTES=512*1024*1024

def media_paths(doc, root):
    root=root.resolve()
    if len(doc["assets"])>100 or len(doc["items"])>100:raise ValueError("browser renderer: maximum 100 assets/items")
    paths={};total=0
    for a in doc["assets"]:
        name=a["name"];aid=a["id"]
        if type(aid) is not int or aid<=0 or aid in paths or not isinstance(name,str) or not name or "/" in name or "\\" in name or name in (".",".."):raise ValueError("invalid asset name or id")
        path=(root/name).resolve()
        if path.parent!=root or not path.is_file():raise ValueError("missing or unsafe asset: "+name)
        size=path.stat().st_size;total+=size
        if size>256*1024*1024 or total>MAX_BYTES:raise ValueError("browser media memory limit")
        paths[aid]=path
    return paths

def audio_project(doc, media, directory, fps):
    # Keep the actual preview audio policy: top image/video supplies video audio.
    # Visual settings are rendered by Chromium, not evaluated again in FFmpeg.
    if any(c.get("kind")=="model" for c in doc["items"]):raise ValueError("GLB rendering is not implemented")
    d=copy.deepcopy(doc)
    d.pop("camera",None)  # Visual camera is handled by Chromium.
    d.pop("cameraKeys",None)
    d.pop("cameraView",None)
    d.pop("cameraEffects",None)
    d.pop("initialProjection",None)  # Visual projection is handled by Chromium.
    d.pop("planarCoordinates",None)  # Visual coordinates are decoded in the actual browser preview.
    for c in d["items"]:
        c.pop("material",None)  # Chromium renders material appearance.
        k=c["kind"];visible=c["props"].get("visible",True)
        if k in ("audio","video"):
            if c.get("groupPath"):raise ValueError("grouped audio/video audio unsupported")
            c["props"]={k:v for k,v in c["props"].items() if k in ("volume","muted","visible","pan")}
            c["animation"]={k:v for k,v in c["animation"].items() if k in ("volume","pan")}
            c["effects"]={k:v for k,v in c["effects"].items() if k in ("audioEQ","audioCompressor")}
        elif k=="image" and not c.get("portrait"):
            c["props"]={"visible":visible};c["animation"]={};c["effects"]={};c.pop("groupPath",None)
        else:
            c["kind"]="text";c.pop("portrait",None);c.pop("light",None);c.pop("cameraItem",None);c["props"]={"visible":False};c["animation"]={};c["effects"]={};c.pop("groupPath",None)
    # use actual media names for video/audio; image inputs are skipped in final mux.
    return load_project(d,media,fps=fps)

def local_static(path):
    rel=unquote(path).lstrip("/") or "index.html"
    # Windows one-file extraction may use an 8.3 temporary directory alias.
    # Compare canonical paths on both sides of the containment check.
    root=ROOT.resolve()
    p=(root/rel).resolve()
    if not p.is_relative_to(root) or not p.is_file():return None
    if rel in ("index.html","manifest.webmanifest","icon.svg","sw.js"):return p
    if rel.split("/")[0] in ("ui","engine","assets","presets") and p.suffix.lower() in (".js",".mjs",".css",".svg",".png",".json",".webp",".woff",".woff2"):
        return p
    return None

def capture(doc, paths, project, directory, ag_psd=None, executable=None, caption3d="v6"):
    from playwright.sync_api import sync_playwright
    url=render_url(caption3d)
    w,h,rate,duration,_,_=project
    frames=round(duration*rate)
    if frames>36000 or w*h>4096*2160:raise ValueError("browser export: max 36,000 frames and 8,847,360 pixels")
    if ag_psd is None: ag_psd=local_static(LOCAL_PSD)
    if any(a["kind"]=="psd" for a in doc["assets"]) and (ag_psd is None or not ag_psd.is_file()):raise ValueError("PSD requires local ag-psd 30.2.0 bundle.js (--ag-psd)")
    out=directory/"browser.mkv"
    if local_static("/index.html") is None:
        raise RuntimeError(f"Bundled editor index.html is missing: {ROOT}")
    route_errors=[]
    def route_request(route):
        url=route.request.url;parts=urlsplit(url)
        path=None
        if url==PSD_URL and ag_psd:path=ag_psd
        elif f"{parts.scheme}://{parts.netloc}"==ORIGIN:
            if parts.path.startswith("/__render_media/"):
                raw=parts.path.rsplit("/",1)[-1]
                if raw.isascii() and raw.isdecimal() and len(raw)<=16:path=paths.get(int(raw))
            elif parts.path==LOCAL_PSD and ag_psd:path=ag_psd
            else:path=local_static(parts.path)
        if path is None or route.request.method!="GET":
            if f"{parts.scheme}://{parts.netloc}"==ORIGIN and route.request.method=="GET":
                route_errors.append(f"Missing local resource: {parts.path}")
            route.abort();return
        mime="application/javascript" if path.suffix in (".js",".mjs") else mimetypes.guess_type(path.name)[0] or "application/octet-stream"
        try:
            # Application assets are read by Python instead of the driver.
            # Media can be large; retain path fulfillment for media files.
            payload={"path":str(path)} if parts.path.startswith("/__render_media/") else {"body":path.read_bytes()}
            route.fulfill(status=200,content_type=mime,headers={"Cache-Control":"no-store"},**payload)
        except Exception as exc:
            route_errors.append(f"{parts.path}: {exc}")
            try:route.abort()
            except Exception:pass
    with sync_playwright() as pw:
        bundled=Path(pw.chromium.executable_path)
        chromium_executable=executable or (shutil.which("chromium") if not bundled.is_file() else None)
        browser=pw.chromium.launch(headless=True,executable_path=str(chromium_executable) if chromium_executable else None,args=["--enable-unsafe-swiftshader"])
        try:
            context=browser.new_context(viewport={"width":w,"height":h},device_scale_factor=1,service_workers="block",reduced_motion="no-preference")
            context.route("**/*",route_request)
            page=context.new_page()
            page.set_default_timeout(30000)
            try:
                page.goto(url,wait_until="load")
                page.wait_for_function("typeof TokieOfflineFrames !== 'undefined'")
            except Exception as exc:
                detail="; ".join(route_errors[:10])
                raise RuntimeError(f"Offline editor failed to load from {ROOT}: {detail or exc}") from exc
            page.evaluate("async ([doc,w,h])=>TokieOfflineFrames.init(doc,w,h)",[doc,w,h])
            node=page.locator("#tlPreview")
            box=node.bounding_box()
            if not box or abs(box["width"]-w)>.01 or abs(box["height"]-h)>.01:raise ValueError("preview size mismatch")
            encoder=subprocess.Popen(["ffmpeg","-v","error","-nostdin","-f","image2pipe","-framerate",f(rate),"-vcodec","png","-i","pipe:0","-an","-c:v","ffv1","-pix_fmt","bgra","-threads","1","-n",str(out)],stdin=subprocess.PIPE)
            try:
                for n in range(frames):
                    page.evaluate("async t=>TokieOfflineFrames.frameAt(t)",n/rate)
                    png=node.screenshot(type="png",animations="allow")
                    encoder.stdin.write(png)
                    if n%max(1,round(rate))==0:print(f"frames {n+1}/{frames}",flush=True)
                encoder.stdin.close();encoder.stdin=None
                if encoder.wait()!=0:raise RuntimeError("browser intermediate failed")
            finally:
                if encoder.poll() is None:encoder.kill()
                if encoder.stdin:encoder.stdin.close()
                encoder.wait()
        finally:browser.close()
    return out

def render_url(caption3d="v6"):
    if caption3d not in ("v1","v2","v3","v5","v6"):raise ValueError("invalid caption engine")
    return ORIGIN+"/?offlineRender=1"+{"v1":"&caption3dv2=0","v2":"&caption3dv2=1&caption3dv3=0","v3":"&caption3dv3=1","v5":"&caption3dv5=1","v6":"&caption3dv6=1"}[caption3d]

def render(doc,media,output,fps=None,ag_psd=None,executable=None,quality="standard",start=None,end=None,caption3d="v6"):
    render_url(caption3d)
    output=output.resolve()
    if output.exists() or output.suffix.lower() not in (".mp4",".webm"):raise ValueError("choose a new MP4/WebM output")
    if not shutil.which("ffmpeg") or not shutil.which("ffprobe"):raise ValueError("FFmpeg/ffprobe required")
    validate_camera_fields(doc)
    paths=media_paths(doc,media)
    with tempfile.TemporaryDirectory(prefix="tokie-browser-",dir=output.parent) as tmp:
        directory=Path(tmp)
        project=audio_project(doc,media,directory,fps)
        rate,duration=project[2:4]
        frame_range(rate,round(duration*rate),start,end)
        codec=codec_options(output.suffix,quality)
        video=capture(doc,paths,project,directory,ag_psd,executable,caption3d)
        stage=directory/("video"+output.suffix)
        progress=["-progress","pipe:1","-nostats"] if os.environ.get("TOKIE_RENDER_PROGRESS")=="1" else []
        if progress:print("TOKIE_PHASE encode",flush=True)
        subprocess.run(range_options(plan(project,directory,spatial_video=video),rate,round(duration*rate),start,end)+codec+progress+["-n",str(stage)],check=True)
        with output.open("xb") as dst,stage.open("rb") as src:shutil.copyfileobj(src,dst)
    return output

def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("project",type=Path)
    p.add_argument("--media-dir",type=Path,required=True)
    p.add_argument("--output",type=Path,required=True)
    p.add_argument("--fps",type=float)
    p.add_argument("--ag-psd",type=Path,help="local ag-psd 30.2.0 dist/bundle.js")
    p.add_argument("--chromium",type=Path,help="optional installed Chromium executable")
    p.add_argument("--caption3d",choices=("v1","v2","v3","v5","v6"),default="v6",help="3D caption engine (V6 default; V1/V2/V3/V5 diagnostics)")
    add_cli_options(p)
    a=p.parse_args()
    try:
        if a.project.stat().st_size>32*1024*1024:raise ValueError("project too large")
        doc=json.loads(a.project.read_text(encoding="utf-8-sig"))
        print(render(doc,a.media_dir,a.output,a.fps,a.ag_psd,a.chromium,a.quality,a.start,a.end,a.caption3d))
    except Exception as exc:p.exit(1,f"browser render failed: {exc}\n")

if __name__=="__main__":main()
