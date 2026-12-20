"""Handle Windows download marks on the three pinned desktop assemblies only."""
import hashlib
import os
from pathlib import Path
import stat
import sys


# SHA-256 of the assemblies in the pinned pythonnet/pywebview build dependencies.
DESKTOP_ASSEMBLIES = {
    "pythonnet/runtime/Python.Runtime.dll": "2ebd4492e28442ef1f1af587afe5b3a090c2ebfa220758ded4f1450f2a27f13a",
    "webview/lib/Microsoft.Web.WebView2.Core.dll": "8219a3135436c147f8eb02fb831e99596103eebc18b6d7b794ca93f4c67018a2",
    "webview/lib/Microsoft.Web.WebView2.WinForms.dll": "c48f8d729dc531288d2c53a6241effe7922ed1b947850b2442008a945c098c48",
}


def has_download_mark(path):
    try:
        with open(str(path) + ":Zone.Identifier", "rb"):
            return True
    except FileNotFoundError:
        return False


def remove_download_mark(path):
    os.remove(str(path) + ":Zone.Identifier")


def prepare_desktop_assemblies(root, consent):
    """Verify every marked file before asking permission or changing any stream."""
    root = Path(root).absolute()
    marked = []
    for relative, expected in DESKTOP_ASSEMBLIES.items():
        path = root / relative
        # Never follow junctions or symlinks in the packaged path.
        for component in (path, *path.parents):
            info = component.lstat()
            if stat.S_ISLNK(info.st_mode) or getattr(info, "st_file_attributes", 0) & 0x400:
                raise RuntimeError("デスクトップ用DLLの配置先が安全ではありません。")
            if component == root:
                break
        if has_download_mark(path):
            if hashlib.sha256(path.read_bytes()).hexdigest() != expected:
                raise RuntimeError("デスクトップ用DLLの検証に失敗しました。公式配布版を再取得してください。")
            marked.append(path)
    if marked:
        if not consent():
            raise RuntimeError("DLLの読み込みを中止しました。ZIPのプロパティから許可して再展開することもできます。")
        for path in marked:
            # Recheck immediately before changing the alternate data stream.
            relative = path.relative_to(root).as_posix()
            if hashlib.sha256(path.read_bytes()).hexdigest() != DESKTOP_ASSEMBLIES[relative]:
                raise RuntimeError("DLLが変更されたため読み込みを中止しました。")
            remove_download_mark(path)


def prepare_windows_desktop():
    if sys.platform != "win32" or not getattr(sys, "frozen", False):
        return
    import ctypes

    def consent():
        return ctypes.windll.user32.MessageBoxW(
            None,
            "Windowsが展開したDLLにインターネット由来の制限を付けています。\n"
            "同梱DLLのハッシュを確認しました。時描の起動に必要なDLLだけ制限を解除しますか？",
            "時描 デスクトップ起動", 0x24,
        ) == 6  # MB_YESNO | MB_ICONQUESTION, IDYES

    prepare_desktop_assemblies(Path(sys._MEIPASS), consent)
