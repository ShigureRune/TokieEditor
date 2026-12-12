"""Resolve packaged dependencies without downloading at runtime."""
import os
import sys
from pathlib import Path

def configure_runtime(root):
    root=Path(root)
    result={}
    runtime=root/"offline-runtime"
    bin_dir=runtime/"ffmpeg"/"bin"
    if bin_dir.is_dir():
        os.environ["PATH"]=str(bin_dir)+os.pathsep+os.environ.get("PATH","")
    browsers=runtime/"browsers"
    if browsers.is_dir():
        os.environ["PLAYWRIGHT_BROWSERS_PATH"]=str(browsers)
        from playwright.sync_api import sync_playwright
        with sync_playwright() as pw:
            executable=Path(pw.chromium.executable_path)
        if not executable.is_file():
            raise RuntimeError("Bundled Chromium executable is missing")
        result["chromium"]=executable
    psd=root/"engine/vendor/offline/ag-psd/bundle.js"
    if psd.is_file():result["ag_psd"]=psd
    if sys.platform=="win32":
        fonts=Path(os.environ.get("WINDIR",r"C:\Windows"))/"Fonts"
        for key,names in (("font",("meiryo.ttc","YuGothR.ttc","arial.ttf")),("bold_font",("meiryob.ttc","YuGothB.ttc","arialbd.ttf"))):
            for name in names:
                p=fonts/name
                if p.is_file():result[key]=p;break
    return result

def render_worker(args, defaults=None):
    if not args or args[0] not in ("ffmpeg","browser"):
        raise SystemExit("invalid renderer")
    backend=args[0]
    sys.argv=[sys.argv[0],*args[1:]]
    for key in (("ag_psd","chromium") if backend=="browser" else ("font","bold_font")):
        flag="--"+key.replace("_","-")
        if defaults and defaults.get(key) and flag not in sys.argv:
            sys.argv.extend([flag,str(defaults[key])])
    if backend=="browser":
        from render_browser import main
    else:
        from render_project import main
    main()
