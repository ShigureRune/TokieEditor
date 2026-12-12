"""Smoke test the actual Windows EXE, using only loopback and local dependencies."""
import json
import os
import subprocess
import sys
import tempfile
import time
import urllib.request
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT=Path(__file__).resolve().parent.parent
ORIGIN="http://127.0.0.1:8765"
def main():
    exe=Path(sys.argv[1]).resolve()
    os.environ["PLAYWRIGHT_BROWSERS_PATH"]=str(ROOT/"offline-runtime/browsers")
    with tempfile.TemporaryDirectory() as folder:
        d=Path(folder)
        server=subprocess.Popen([str(exe),"--no-browser"],stdout=None,stderr=None)
        try:
            for _ in range(180):
                if server.poll() is not None:raise RuntimeError("EXE stopped")
                try:
                    with urllib.request.urlopen(ORIGIN+"/api/render/capabilities",timeout=1) as res:
                        assert json.load(res)["enabled"]
                    break
                except OSError:time.sleep(1)
            else:raise RuntimeError("EXE did not start")
            with sync_playwright() as pw:
                browser=pw.chromium.launch(headless=True)
                try:
                    ctx=browser.new_context(service_workers="block")
                    blocked=[]
                    def route(r):
                        if r.request.url==ORIGIN+"/__smoke__":r.fulfill(status=200,content_type="text/html",body="<!doctype html><html><head></head><body></body></html>")
                        elif r.request.url.startswith(ORIGIN+"/"):r.continue_()
                        else:blocked.append(r.request.url);r.abort()
                    ctx.route("**/*",route)
                    page=ctx.new_page()
                    page.goto(ORIGIN+"/__smoke__")
                    page.add_script_tag(url=ORIGIN+"/engine/vendor/offline/ag-psd/bundle.js")
                    assert page.evaluate("typeof agPsd.readPsd==='function'")
                    assert page.evaluate("""async base=>{const {loadPyodide}=await import(base+'pyodide.mjs');const py=await loadPyodide({indexURL:base});return py.runPython('import json; json.loads("[42]")[0]')}""",ORIGIN+"/engine/vendor/offline/pyodide/")==42
                    assert not blocked,blocked
                finally:browser.close()
            print("Packaged editor, local PSD library and Python runtime passed; testing frozen video renderer.",flush=True)
            doc={"schema":"tokie-project/1","name":"Offline smoke","width":160,"height":90,"fps":5,"layerCount":4,"position":0,"initialProjection":"orthographic","assets":[],"items":[{"id":1,"kind":"text","text":"字幕","name":"字幕","asset":None,"start":0,"length":0.4,"offset":0,"fadeIn":0,"fadeOut":0,"layer":0,"props":{"fontSize":32},"animation":{},"effects":{},"material":{"text3D":True,"bevelEnabled":True,"bevelSize":1,"bevelThickness":2}}]}
            project=d/"project.tkie";project.write_text(json.dumps(doc,ensure_ascii=False),encoding="utf-8")
            out=d/"smoke.mp4"
            subprocess.run([str(exe),"--tokie-render-worker","browser",str(project),"--media-dir",str(d),"--output",str(out),"--fps","5"],check=True,timeout=240)
            assert out.stat().st_size>0
        finally:
            subprocess.run(["taskkill","/PID",str(server.pid),"/T","/F"],capture_output=True,timeout=20)
    print("Windows offline smoke passed")

if __name__=="__main__":main()
