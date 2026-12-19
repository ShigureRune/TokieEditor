"""Persistent desktop diagnostics, including uncaught exceptions."""
import logging
from logging.handlers import RotatingFileHandler
import os
from pathlib import Path
import sys
import threading

_initialized = False


def initialize():
    global _initialized
    if _initialized:
        return
    base = Path(os.environ.get("LOCALAPPDATA") or Path.home() / "AppData/Local") / "TokieEditor"
    base.mkdir(parents=True, exist_ok=True)
    handler = RotatingFileHandler(base / "desktop.log", maxBytes=5 * 1024 * 1024,
                                  backupCount=5, encoding="utf-8")
    logging.basicConfig(level=logging.INFO, handlers=[handler], force=True,
                        format="%(asctime)s %(levelname)s %(message)s")
    def unhandled(kind, value, traceback):
        logging.critical("Unhandled exception", exc_info=(kind, value, traceback))
    sys.excepthook = unhandled
    threading.excepthook = lambda args: unhandled(args.exc_type, args.exc_value, args.exc_traceback)
    _initialized = True
