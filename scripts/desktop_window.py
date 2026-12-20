"""Windows desktop shell for the existing loopback editor."""
import os
import sys
import threading
from pathlib import Path

_window = None


def choose_aquestalk():
    if _window is None:
        raise RuntimeError("Windowsデスクトップ版で選択してください")
    import webview
    files = _window.create_file_dialog(webview.OPEN_DIALOG, allow_multiple=False,
                                       file_types=("AquesTalkPlayer (*.exe)",))
    return Path(files[0]).resolve() if files else None


def profile_path():
    return Path(os.environ.get("LOCALAPPDATA") or Path.home() / "AppData" / "Local") / "TokieEditor" / "WebView2"


def default_desktop(frozen, platform):
    return frozen and platform == "win32"


def run_desktop(server, url, on_close=None, needs_safety=lambda: False):
    global _window
    # Import only on the GUI path; headless and Linux use the existing bridge.
    from windows_downloads import prepare_windows_desktop
    prepare_windows_desktop()
    import webview
    import ctypes
    import logging
    from desktop_update import acknowledge
    from build_info import APP_VERSION
    from http.client import HTTPConnection
    from urllib.parse import urlsplit
    import json

    if sys.platform == "win32":
        ctypes.windll.shell32.SetCurrentProcessExplicitAppUserModelID("TokieEditor.Desktop")

    profile = profile_path()
    profile.mkdir(parents=True, exist_ok=True)
    webview.settings["ALLOW_DOWNLOADS"] = True
    window = webview.create_window(
        f"時描 TokieEditor v{APP_VERSION}", url=url, width=1440, height=900,
        min_size=(800, 500), resizable=True
    )
    _window = window
    close_check = threading.Lock()

    def check_close_in_background():
        frozen = False
        try:
            # WinForms calls closing handlers on its UI thread. JavaScript
            # evaluation must finish after that handler has returned.
            safety = window.evaluate_js("""(() => {
                const s = window.TokieUpdateSafety?.();
                if (s && s.unsaved === false && s.rendering === false) {
                    window.TokieUpdateApplying = true;
                    document.body.inert = true;
                }
                return s || null;
            })()""")
            frozen = isinstance(safety, dict) and safety.get("unsaved") is False and safety.get("rendering") is False
            if frozen and on_close(safety):
                window.destroy()
                return
        except Exception:
            logging.exception("Could not schedule update on exit")
        finally:
            close_check.release()
        if frozen:
            try:
                window.evaluate_js("window.TokieUpdateApplying = false; document.body.inert = false;")
            except Exception:
                logging.exception("Could not restore desktop interaction")
        if sys.platform == "win32":
            ctypes.windll.user32.MessageBoxW(None, "更新予約を適用できません。編集を保存し、書き出しを終了してから閉じてください。", "時描", 0x30)

    def closing_check():
        if not on_close or not needs_safety():
            return True
        if close_check.acquire(blocking=False):
            threading.Thread(target=check_close_in_background, name="desktop-close-check", daemon=True).start()
        return False
    if on_close:
        window.events.closing += closing_check
    def ready():
        try:
            def verify():
                try:
                    connection = HTTPConnection("127.0.0.1", server.server_address[1], timeout=10)
                    try:
                        connection.request("GET", "/api/update/status", headers={"Host": urlsplit(url).netloc})
                        response = connection.getresponse()
                        status = json.loads(response.read())
                        if response.status != 200:
                            raise RuntimeError(f"Desktop status HTTP {response.status}: {status}")
                    finally:
                        connection.close()
                    if status.get("currentVersion") != APP_VERSION:
                        raise RuntimeError(f"Desktop version mismatch: {status.get('currentVersion')} / {APP_VERSION}")
                    logging.info("Desktop window loaded, version %s", APP_VERSION)
                    acknowledge(APP_VERSION)
                    if sys.platform == "win32":
                        user32 = ctypes.windll.user32
                        user32.FindWindowW.restype = ctypes.c_void_p
                        hwnd = user32.FindWindowW(None, f"時描 TokieEditor v{APP_VERSION}")
                        if hwnd:
                            dark = ctypes.c_int(1)
                            ctypes.windll.dwmapi.DwmSetWindowAttribute(
                                ctypes.c_void_p(hwnd), 20, ctypes.byref(dark), ctypes.sizeof(dark))
                except Exception:
                    logging.exception("Desktop startup verification failed")
            threading.Thread(target=verify, daemon=True).start()
        except Exception:
            logging.exception("Desktop startup verification failed")
    window.events.loaded += ready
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
                      private_mode=False, storage_path=str(profile),
                      icon=str(Path(getattr(sys, "_MEIPASS", Path(__file__).resolve().parent.parent)) / "assets/tokie.ico"))
    finally:
        _window = None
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
