"""Build-time only downloads: no runtime network dependency for the Windows editor."""
import hashlib
import os
import shutil
import subprocess
import sys
import tarfile
import tempfile
import urllib.request
import zipfile
from pathlib import Path

ROOT=Path(__file__).resolve().parent.parent
VENDOR=ROOT/"engine/vendor/offline"
RUNTIME=ROOT/"offline-runtime"
FFMPEG_URL="https://github.com/GyanD/codexffmpeg/releases/download/8.1.2/ffmpeg-8.1.2-full_build.zip"
FFMPEG_SHA256="b8cdefab5f50590a076c27c2b56b0294a0e6154faded28ba1ba05ebc4f801f57"

def npm_assets(package,version,files,dest,temporary):
    npm=shutil.which("npm.cmd" if os.name=="nt" else "npm")
    if not npm:raise RuntimeError("npm is required to prepare offline assets")
    subprocess.run([npm,"pack",package+"@"+version,"--pack-destination",str(temporary)],check=True)
    archive=temporary/(package+"-"+version+".tgz")
    dest.mkdir(parents=True,exist_ok=True)
    with tarfile.open(archive,"r:gz") as tf:
        for name in files:
            data=tf.extractfile("package/"+name)
            if data is None:raise RuntimeError("missing asset: "+name)
            with data,(dest/Path(name).name).open("wb") as out:shutil.copyfileobj(data,out)
        for member in tf.getmembers():
            if member.isfile() and Path(member.name).name.lower().startswith(("license","copying","notice")):
                if member.name.count("/")!=1:continue
                with tf.extractfile(member) as src,(dest/Path(member.name).name).open("wb") as dst:shutil.copyfileobj(src,dst)

def main():
    with tempfile.TemporaryDirectory(prefix="tokie-deps-") as folder:
        tmp=Path(folder)
        npm_assets("ag-psd","30.2.0",["dist/bundle.js","package.json"],VENDOR/"ag-psd",tmp)
        npm_assets("pyodide","0.29.4",["pyodide.mjs","pyodide.asm.js","pyodide.asm.wasm","python_stdlib.zip","pyodide-lock.json","package.json"],VENDOR/"pyodide",tmp)
        if os.name!="nt":return
        env={**os.environ,"PLAYWRIGHT_BROWSERS_PATH":str(RUNTIME/"browsers")}
        subprocess.run([sys.executable,"-m","playwright","install","chromium"],env=env,check=True)
        archive=tmp/"ffmpeg.zip"
        with urllib.request.urlopen(FFMPEG_URL,timeout=120) as response,archive.open("wb") as out:shutil.copyfileobj(response,out)
        with archive.open("rb") as f:
            if hashlib.file_digest(f,"sha256").hexdigest()!=FFMPEG_SHA256:raise RuntimeError("FFmpeg checksum mismatch")
        dest=RUNTIME/"ffmpeg"
        with zipfile.ZipFile(archive) as z:
            for name in z.namelist():
                p=Path(name)
                if p.name.lower() in ("ffmpeg.exe","ffprobe.exe") and p.parent.name=="bin":
                    target=dest/"bin"/p.name
                elif p.name.lower().startswith(("license","copying","readme")) and len(p.parts)==2:
                    target=dest/p.name
                else:continue
                target.parent.mkdir(parents=True,exist_ok=True)
                with z.open(name) as src,target.open("wb") as dst:shutil.copyfileobj(src,dst)
        for name in ("ffmpeg.exe","ffprobe.exe"):
            subprocess.run([str(dest/"bin"/name),"-version"],check=True)
        (dest/"SOURCE.txt").write_text("FFmpeg 8.1.2 Gyan build (GPL components). Binary: "+FFMPEG_URL+"\nBuild information: https://www.gyan.dev/ffmpeg/builds/\nFFmpeg source: https://ffmpeg.org/releases/ffmpeg-8.1.2.tar.xz\nSee included license and build configuration for redistribution requirements.\n",encoding="utf-8")

if __name__=="__main__":main()
