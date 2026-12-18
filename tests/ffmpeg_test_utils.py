"""FFmpeg helpers for browser integration tests."""
from functools import lru_cache
import subprocess
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "scripts"))
from ffmpeg_compat import supports_option


@lru_cache(maxsize=8)
def supports_fps_mode(executable="ffmpeg"):
    """Probe the installed binary so FFmpeg before -fps_mode stays supported."""
    return supports_option("-fps_mode", executable)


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
