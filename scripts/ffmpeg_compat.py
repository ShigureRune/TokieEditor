"""Small, capability-based FFmpeg CLI compatibility helpers."""
from functools import lru_cache
import shutil
import subprocess


@lru_cache(maxsize=8)
def supports_option(option, executable="ffmpeg"):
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
    return option in result.stdout


def filter_complex_file_args(args, script_path, has_slash_option):
    """Use FFmpeg's -/option file syntax where supported; preserve old CLI fallback."""
    result = list(args)
    try:
        index = result.index("-filter_complex_script")
    except ValueError:
        return result
    if index + 1 >= len(result):
        raise ValueError("Missing filter graph file path")
    result[index:index + 2] = ["-/filter_complex", str(script_path)] if has_slash_option else ["-filter_complex_script", str(script_path)]
    return result
