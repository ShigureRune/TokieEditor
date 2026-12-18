"""FFmpeg helpers for browser integration tests."""
from functools import lru_cache
import shutil
import subprocess


@lru_cache(maxsize=8)
def supports_fps_mode(executable="ffmpeg"):
    """Probe the installed binary so FFmpeg before -fps_mode stays supported."""
    path = shutil.which(executable) or executable
    try:
        result = subprocess.run(
            [path, "-hide_banner", "-h", "full"],
            stdout=subprocess.PIPE,
            stderr=subprocess.STDOUT,
            text=True,
            timeout=15,
            check=False,
        )
    except (OSError, subprocess.TimeoutExpired):
        return False
    return "-fps_mode" in result.stdout


def frame_sync_args(args, has_fps_mode):
    """Replace legacy output sync option without changing its output position."""
    result = list(args)
    try:
        index = result.index("-fps_mode")
    except ValueError:
        return result
    if index + 1 >= len(result) or result[index + 1] != "passthrough":
        raise ValueError("Expected -fps_mode passthrough frame sync setting")
    if not has_fps_mode:
        result[index:index + 2] = ["-vsync", "0"]
    return result


def decode_video_frames(args, timeout=None):
    """Decode frames without duplicating/dropping timestamps across FFmpeg versions."""
    argv = frame_sync_args(args, supports_fps_mode())
    return subprocess.check_output(argv, timeout=timeout)
