"""Windows desktop shell for the existing loopback editor."""
import os
import sys
import threading
from pathlib import Path


def profile_path():
    return Path(os.environ.get("LOCALAPPDATA") or Path.home() / "AppData" / "Local") / "TokieEditor" / "WebView2"


def default_desktop(frozen, platform):
    return frozen and platform == "win32"


def run_desktop(server, url):
    # Import only on the GUI path; headless and Linux use the existing bridge.
    import webview

    profile = profile_path()
    profile.mkdir(parents=True, exist_ok=True)
    webview.settings["ALLOW_DOWNLOADS"] = True
    window = webview.create_window(
        "時描 - TokieEditor", url=url, width=1440, height=900,
        min_size=(800, 500), resizable=True
    )
    closing = threading.Event()
    thread = threading.Thread(target=server.serve_forever, name="tokie-http", daemon=True)
    thread.start()

    def close_when_server_stops():
        # The existing updater stops the HTTP server before replacing the EXE.
        # Closing the desktop shell too lets the updater restart the process.
        thread.join()
        if not closing.is_set():
            window.destroy()

    try:
        webview.start(close_when_server_stops, gui="edgechromium",
                      private_mode=False, storage_path=str(profile))
    finally:
        closing.set()
        if thread.is_alive():
            server.shutdown()
        thread.join()


def report_start_error(exc):
    """A frozen windowed EXE has no terminal for its startup errors."""
    if sys.platform == "win32":
        import ctypes
        ctypes.windll.user32.MessageBoxW(
            None, "時描を起動できませんでした。\nWebView2 Runtime と、他の時描が起動していないか確認してください。\n\n" + str(exc),
            "TokieEditor", 0x10
        )
