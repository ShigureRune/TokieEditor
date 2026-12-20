"""PyInstaller runtime hook for early Windows GUI crash diagnostics."""
import os
from pathlib import Path
import sys

if sys.platform == "win32" and Path(sys.executable).name.lower() == "tokieeditor.exe":
    from desktop_log import initialize
    initialize()
    if sys.stdout is None or sys.stderr is None:
        base = Path(os.environ.get("LOCALAPPDATA") or Path.home() / "AppData/Local") / "TokieEditor"
        stream = (base / "desktop-output.log").open("a", encoding="utf-8", buffering=1)
        if sys.stdout is None:
            sys.stdout = stream
        if sys.stderr is None:
            sys.stderr = stream
