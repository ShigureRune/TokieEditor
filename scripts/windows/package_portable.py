"""Package the PyInstaller onedir output as a portable Windows archive."""
import json
from pathlib import Path
import shutil
import subprocess
import sys
import zipfile

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "scripts"))
from build_info import APP_VERSION
from desktop_update import MARKER
from portable_index import append_index


def package():
    app = ROOT / "dist/TokieEditor"
    if not (app / "TokieEditor.exe").is_file() or not (app / "_internal").is_dir():
        raise RuntimeError("PyInstaller onedir output is missing")
    licenses = app / "licenses"
    subprocess.run([sys.executable, str(ROOT / "scripts/windows/collect-license-metadata.py"),
                    "--output", str(licenses), "pyinstaller", "pywebview", "py7zr", "Pillow"], check=True)
    for name in ("engine/vendor/three-r170/LICENSE",
                 "engine/vendor/three-r170/examples/jsm/libs/fflate-LICENSE",
                 "engine/vendor/poly2tri-v6-LICENSE.txt", "engine/vendor/clipper-v6-JSBN-LICENSE.txt",
                 "engine/vendor/clipper-v6-LICENSE.txt"):
        source = ROOT / name
        shutil.copy2(source, licenses / source.name if source.name != "LICENSE" else licenses / "three-r170-LICENSE")
    (app / MARKER).write_text(json.dumps({"format": "onedir-v1", "version": APP_VERSION}), encoding="utf-8")
    (app / "VERSION.txt").write_text(APP_VERSION + "\n", encoding="ascii")
    (app / "README.txt").write_text(
        "時描 - TokieEditor\nTokieEditor.exe を起動してください。_internal と各ファイルを同じフォルダーに保持してください。\n"
        "Microsoft Edge WebView2 Runtime が必要です。書き出しには対応する FFmpeg 等の設定が必要です。\n"
        "設定とログは %LOCALAPPDATA%\\TokieEditor に保存します。\n", encoding="utf-8")
    from desktop_update import file_hash
    inventory = {"TokieEditor/" + p.relative_to(app).as_posix(): file_hash(p)
                 for p in sorted(app.rglob("*")) if p.is_file() and p.name != ".tokie-installed-index.json"}
    (app / ".tokie-installed-index.json").write_text(json.dumps(inventory, separators=(",", ":")), encoding="utf-8")
    archive = ROOT / "dist/TokieEditor-Windows.zip"
    with zipfile.ZipFile(archive, "w", zipfile.ZIP_DEFLATED, compresslevel=6) as out:
        for path in sorted(app.rglob("*")):
            if path.is_file():
                out.write(path, "TokieEditor/" + path.relative_to(app).as_posix())
    append_index(archive, APP_VERSION)
    return archive


if __name__ == "__main__":
    print(package())
