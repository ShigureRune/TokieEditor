# Build on the target OS with: pyinstaller --clean tokieeditor.spec
from pathlib import Path
import sys
from PyInstaller.utils.hooks import collect_all
sys.path.insert(0, str(Path(SPECPATH) / "scripts"))
from build_info import APP_VERSION

version_resource = None
if sys.platform == "win32":
    from PyInstaller.utils.win32.versioninfo import (
        VSVersionInfo, FixedFileInfo, StringFileInfo, StringTable, StringStruct, VarFileInfo, VarStruct
    )
    parts = tuple(map(int, APP_VERSION.split("-")[0].split("+")[0].split("."))) + (0,)
    version_resource = VSVersionInfo(
        ffi=FixedFileInfo(filevers=parts, prodvers=parts, mask=0x3f, flags=0,
                          OS=0x40004, fileType=1, subtype=0, date=(0, 0)),
        kids=[StringFileInfo([StringTable("041104B0", [
            StringStruct("CompanyName", "TokieEditor"),
            StringStruct("FileDescription", "時描 - TokieEditor"),
            StringStruct("FileVersion", APP_VERSION),
            StringStruct("ProductName", "時描 - TokieEditor"),
            StringStruct("ProductVersion", APP_VERSION),
            StringStruct("OriginalFilename", "TokieEditor.exe"),
        ])]), VarFileInfo([VarStruct("Translation", [0x411, 1200])])]
    )

ROOT = Path(SPECPATH)
DATA_DIRS = ("engine", "ui", "assets", "presets")
datas = [(str(ROOT / name), name) for name in DATA_DIRS]
datas += [(str(ROOT / name), ".") for name in ("index.html", "manifest.webmanifest", "sw.js", "icon.svg")]
py7zr_datas, py7zr_binaries, py7zr_hiddenimports = collect_all("py7zr")
datas += py7zr_datas

a = Analysis(
    [str(ROOT / "scripts" / "speech_bridge.py")],
    pathex=[str(ROOT / "scripts")],
    binaries=py7zr_binaries,
    datas=datas,
    hiddenimports=py7zr_hiddenimports + ["render_browser", "render_project"],
    hookspath=[],
    hooksconfig={},
    runtime_hooks=[str(ROOT / "scripts/windows/desktop_bootstrap.py")] if sys.platform == "win32" else [],
    excludes=[],
    noarchive=False,
)
pyz = PYZ(a.pure)
exe = EXE(
    pyz,
    a.scripts,
    [],
    name="TokieEditor",
    exclude_binaries=True,
    icon=str(ROOT / "assets/tokie.ico") if sys.platform == "win32" else None,
    version=version_resource,
    debug=False,
    bootloader_ignore_signals=False,
    strip=False,
    upx=True,
    console=sys.platform != "win32",
)
worker = EXE(pyz, a.scripts, [], name="TokieWorker", console=True,
             exclude_binaries=True, debug=False, strip=False, upx=False)
app = COLLECT(exe, worker, a.binaries, a.datas, strip=False, upx=False, name="TokieEditor")
