# Build on the target OS with: pyinstaller --clean tokieeditor.spec
from pathlib import Path
from PyInstaller.utils.hooks import collect_all

ROOT = Path(SPECPATH)
DATA_DIRS = ("engine", "ui", "assets", "presets") + (("offline-runtime",) if (ROOT / "offline-runtime").is_dir() else ())
datas = [(str(ROOT / name), name) for name in DATA_DIRS]
datas += [(str(ROOT / name), ".") for name in ("index.html", "manifest.webmanifest", "sw.js", "icon.svg")]
py7zr_datas, py7zr_binaries, py7zr_hiddenimports = collect_all("py7zr")
datas += py7zr_datas

a = Analysis(
    [str(ROOT / "scripts" / "speech_bridge.py")],
    pathex=[str(ROOT / "scripts")],
    binaries=py7zr_binaries,
    datas=datas,
    hiddenimports=py7zr_hiddenimports + ["render_browser", "render_project", "spatial_render", "PIL.Image", "PIL.ImageDraw", "PIL.ImageFont", "playwright.sync_api"],
    hookspath=[],
    hooksconfig={},
    runtime_hooks=[],
    excludes=[],
    noarchive=False,
)
pyz = PYZ(a.pure)
exe = EXE(
    pyz,
    a.scripts,
    a.binaries,
    a.datas,
    [],
    name="TokieEditor",
    debug=False,
    bootloader_ignore_signals=False,
    strip=False,
    upx=False,
    console=True,
)
