"""Opt-in local render jobs; one job, private temporary workspace, no shell."""
import json
import math
import os
import re
import secrets
import shutil
import signal
import subprocess
from win_process import hidden_run, hidden_popen
import sys
import tempfile
import threading
from pathlib import Path
from render_options import codec_options, frame_range, CAMERA_FIELDS, validate_camera_fields

MAX_MEDIA=512*1024*1024
MAX_FILE=256*1024*1024
MAX_DOC=32*1024*1024
ROOT=Path(__file__).resolve().parent

def validate(payload):
    if not isinstance(payload,dict) or not {"project","backend","format","fps","sizes"}<=set(payload) or set(payload)-{"project","backend","format","fps","sizes","quality","start","end","caption3d"}:raise ValueError("invalid render request")
    doc=payload["project"]
    if not isinstance(doc,dict) or doc.get("schema")!="tokie-project/1":raise ValueError("invalid project")
    if payload["backend"] not in ("ffmpeg","browser") or payload["format"] not in ("mp4","webm"):raise ValueError("invalid output")
    engine=payload.get("caption3d","v6" if payload["backend"]=="browser" else "v1")
    if engine not in ("v1","v2","v3","v5","v6") or engine in ("v2","v3","v5","v6") and payload["backend"]!="browser":raise ValueError("Solid 3D captions require Chromium browser renderer")
    validate_camera_fields(doc)
    if any(key in doc for key in CAMERA_FIELDS) and payload["backend"]!="browser":raise ValueError("independent camera requires Chromium browser renderer")
    rate=payload["fps"]
    if type(rate) not in (int,float) or not math.isfinite(rate) or not 1<=rate<=120:raise ValueError("invalid FPS")
    w,h=doc.get("width"),doc.get("height")
    if any(type(x) is not int or x<2 or x>4096 or x%2 for x in (w,h)):raise ValueError("invalid output dimensions")
    if not isinstance(doc.get("assets"),list) or not isinstance(doc.get("items"),list) or not 1<=len(doc["items"])<=100 or len(doc["assets"])>100:raise ValueError("1-100 items, max 100 assets")
    sizes=payload["sizes"];names=set();files={}
    if not isinstance(sizes,dict):raise ValueError("invalid media sizes")
    for a in doc["assets"]:
        aid=a["id"];name=a["name"]
        if type(aid) is not int or not 1<=aid<=9007199254740991 or str(aid) in files:raise ValueError("invalid asset id")
        if not isinstance(name,str) or not name or len(name)>240 or re.search(r'[/\\:\x00-\x1f<>|?*"]',name) or name[-1] in " ." or name.split(".")[0].upper() in {"CON","PRN","AUX","NUL",*("COM"+str(i) for i in range(1,10)),*("LPT"+str(i) for i in range(1,10))}:raise ValueError("invalid asset filename")
        if name.casefold() in names:raise ValueError("duplicate media filename; rename before export")
        names.add(name.casefold())
        size=sizes.get(str(aid))
        if type(size) is not int or not 0<size<=MAX_FILE:raise ValueError("invalid media size")
        files[str(aid)]=(name,size)
    if set(sizes)!=set(files) or sum(v[1] for v in files.values())>MAX_MEDIA:raise ValueError("media size limit")
    end=0
    for c in doc["items"]:
        if c.get("kind")=="screen" and payload["backend"]!="browser":raise ValueError("screen requires Chromium browser renderer")
        if c.get("kind")=="model" and payload["backend"]!="browser":raise ValueError("GLB requires Chromium browser renderer")
        if (c.get("kind")=="light" or c.get("material") is not None) and payload["backend"]!="browser":raise ValueError("lights and materials require Chromium browser renderer")
        start,length=c["start"],c["length"]
        if any(type(x) not in (int,float) or not math.isfinite(x) for x in (start,length)) or start<0 or length<=0 or start+length>14400:raise ValueError("invalid clip time")
        end=max(end,start+length)
    codec_options("."+payload["format"],payload.get("quality","standard"))
    frames=math.ceil(end*rate-1e-8)
    frame_range(rate,frames,payload.get("start"),payload.get("end"))
    return files,frames

class JobManager:
    def __init__(self, options=None):
        self.options=options or {}
        self.lock=threading.RLock()
        self.job=None
    def get(self,token):
        if not isinstance(token,str) or not self.job or not secrets.compare_digest(self.job["token"],token):raise ValueError("unknown render job")
        return self.job
    def active(self):
        with self.lock:
            return bool(self.job and self.job["state"] in ("uploading", "running", "cancelling"))
    def create(self,payload):
        files,frames=validate(payload)
        with self.lock:
            if self.job:raise ValueError("discard previous job first")
            if not shutil.which("ffmpeg") or not shutil.which("ffprobe"):raise ValueError("FFmpeg and ffprobe required")
            tmp=tempfile.TemporaryDirectory(prefix="tokie-gui-")
            try:
                root=Path(tmp.name);(root/"media").mkdir()
                (root/"project.tkie").write_text(json.dumps(payload["project"],ensure_ascii=False),encoding="utf-8")
                a,b=frame_range(payload["fps"],frames,payload.get("start"),payload.get("end"))
                j=dict(token=secrets.token_hex(24),tmp=tmp,root=root,files=files,uploaded=set(),state="uploading",phase="upload",frames=frames,output_frames=b-a,done=0,rate=payload["fps"],backend=payload["backend"],format=payload["format"],quality=payload.get("quality","standard"),caption3d=payload.get("caption3d","v6" if payload["backend"]=="browser" else "v1"),start=payload.get("start"),end=payload.get("end"),error="",proc=None,thread=None)
                self.job=j
                return self.status(j["token"])
            except Exception:
                tmp.cleanup();raise
    def upload(self,token,aid,size,stream):
        with self.lock:
            j=self.get(token)
            if j["state"]!="uploading" or aid not in j["files"] or aid in j["uploaded"]:raise ValueError("unexpected asset")
            name,expected=j["files"][aid]
            if size!=expected:raise ValueError("media size mismatch")
            path=j["root"]/"media"/name
            try:
                with path.open("xb") as out:
                    remaining=size
                    while remaining:
                        chunk=stream.read(min(1024*1024,remaining))
                        if not chunk:raise ValueError("incomplete upload")
                        out.write(chunk);remaining-=len(chunk)
                j["uploaded"].add(aid)
            except Exception:
                path.unlink(missing_ok=True);raise
            return self.status(token)
    def status(self,token):
        with self.lock:
            j=self.get(token)
            return {k:j[k] for k in ("token","state","phase","frames","done","error")}|{"uploaded":len(j["uploaded"]),"assets":len(j["files"]),"format":j["format"]}
    def start(self,token):
        with self.lock:
            j=self.get(token)
            if j["state"]!="uploading" or j["uploaded"]!=set(j["files"]):raise ValueError("media upload incomplete")
            j["state"]="running";j["phase"]="preparing"
            j["thread"]=threading.Thread(target=self.run,args=(j,),daemon=True)
            j["thread"].start()
            return self.status(token)
    def run(self,j):
        script="render_browser.py" if j["backend"]=="browser" else "render_project.py"
        out=j["root"]/("output."+j["format"])
        cmd=[sys.executable,str(ROOT/script),str(j["root"]/"project.tkie"),"--media-dir",str(j["root"]/"media"),"--output",str(out),"--fps",str(j["rate"])]
        if getattr(sys, "frozen", False):
            cmd=[str(Path(sys.executable).with_name("TokieWorker.exe")), "--run-render-module",
                 script.removesuffix(".py"), *cmd[2:]]
        cmd.extend(["--quality",j["quality"]])
        if j["backend"]=="browser":cmd.extend(["--caption3d",j["caption3d"]])
        if j["start"] is not None:cmd.extend(["--start",str(j["start"]),"--end",str(j["end"])])
        keys=("ag_psd","chromium") if j["backend"]=="browser" else ("font","bold_font")
        for k in keys:
            if self.options.get(k):cmd.extend(["--"+k.replace("_","-"),str(self.options[k])])
        env={**os.environ,"TOKIE_RENDER_PROGRESS":"1","PYTHONUNBUFFERED":"1"}
        tail=[]
        try:
            with self.lock:
                if j["state"]!="running":return
                j["proc"]=hidden_popen(cmd,stdout=subprocess.PIPE,stderr=subprocess.STDOUT,text=True,encoding="utf-8",errors="replace",env=env,start_new_session=(os.name!="nt"),creationflags=subprocess.CREATE_NEW_PROCESS_GROUP if os.name=="nt" else 0)
                proc=j["proc"]
            for line in proc.stdout:
                line=line.strip()
                with self.lock:
                    if line=="TOKIE_PHASE encode":
                        j["phase"]="encoding";j["frames"]=j["output_frames"];j["done"]=0
                    elif re.fullmatch(r"frames \d+/\d+",line):
                        j["phase"]="frames";j["done"]=min(j["frames"],int(line.split()[1].split("/")[0]))
                    elif line.startswith("out_time_us="):
                        try:j["done"]=max(j["done"],min(j["frames"],round(int(line.split("=")[1])*j["rate"]/1e6)))
                        except ValueError:pass
                    elif line:tail=(tail+[line[:500]])[-6:]
            code=proc.wait()
            with self.lock:
                if j["state"]=="cancelling":j["state"]="cancelled"
                elif code==0 and out.is_file() and out.stat().st_size>0:
                    j["state"]="done";j["phase"]="complete";j["frames"]=j["output_frames"];j["done"]=j["frames"]
                else:j["state"]="error";j["error"]="\n".join(tail)[-1800:] or f"renderer exit {code}"
        except Exception as exc:
            with self.lock:
                j["state"]="cancelled" if j["state"]=="cancelling" else "error"
                j["error"]=str(exc)[:1800]
        finally:
            with self.lock:j["proc"]=None
    def cancel(self,token):
        with self.lock:
            j=self.get(token)
            if j["state"]=="uploading":j["state"]="cancelled"
            elif j["state"]=="running":
                j["state"]="cancelling"
                proc=j["proc"]
                if proc is None:j["state"]="cancelled"
                elif proc.poll() is None:
                    try:
                        if os.name=="nt":
                            hidden_run(["taskkill","/PID",str(proc.pid),"/T","/F"],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL,timeout=10,check=True)
                        else:os.killpg(proc.pid,signal.SIGKILL)
                    except (OSError,subprocess.SubprocessError):
                        j["state"]="running"
                        raise ValueError("could not stop renderer process tree")
            return self.status(token)
    def discard(self,token):
        with self.lock:
            j=self.get(token)
            if j["state"] in ("running","cancelling") or j["proc"] is not None:raise ValueError("render still running")
            j["tmp"].cleanup();self.job=None
            return {"discarded":True}
    def download(self,token):
        j=self.get(token)
        if j["state"]!="done":raise ValueError("output not ready")
        return j["root"]/("output."+j["format"])
    def close(self):
        with self.lock:
            if not self.job:return
            j=self.job
            self.cancel(j["token"])
            t=j["thread"]
        if t:t.join(timeout=15)
        with self.lock:
            if j["state"] not in ("running","cancelling") and j["proc"] is None:self.discard(j["token"])
