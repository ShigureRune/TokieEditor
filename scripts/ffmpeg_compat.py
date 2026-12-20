"""Small, capability-based FFmpeg CLI compatibility helpers."""
from functools import lru_cache
import shutil
import subprocess
from win_process import hidden_run, hidden_popen
import tempfile
from pathlib import Path


@lru_cache(maxsize=8)
def supports_option(option, executable="ffmpeg"):
    path = shutil.which(executable) or executable
    try:
        result = hidden_run(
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


@lru_cache(maxsize=8)
def filter_complex_file_mode(executable="ffmpeg"):
    """Exercise both graph-file syntaxes with a real lavfi graph and null output."""
    binary = shutil.which(executable) or executable
    graph = "[0:v]null[vout]"
    errors = []
    with tempfile.TemporaryDirectory(prefix="tokie ffmpeg 機能確認 ") as directory:
        script = Path(directory) / "filter graph.txt"
        script.write_text(graph, encoding="utf-8")
        common = [binary, "-hide_banner", "-nostdin", "-v", "error",
                  "-f", "lavfi", "-i", "color=c=black:s=16x16:r=1:d=0.04"]
        for mode, option in (("slash", "-/filter_complex"), ("legacy", "-filter_complex_script")):
            command = common + [option, str(script), "-map", "[vout]", "-frames:v", "1", "-f", "null", "-"]
            try:
                result = hidden_run(command, stdout=subprocess.PIPE, stderr=subprocess.PIPE,
                                        text=True, timeout=15, check=False)
            except (OSError, subprocess.TimeoutExpired) as error:
                errors.append(f"{option}: {error}")
                continue
            if result.returncode == 0:
                return mode
            detail = (result.stderr or result.stdout or "").strip()
            errors.append(f"{option}: exit {result.returncode}: {detail[-1200:]}")
    raise RuntimeError("FFmpeg supports neither filter graph file syntax; " + " | ".join(errors))


def filter_complex_file_args(args, script_path, mode):
    """Use FFmpeg's -/option file syntax where supported; preserve old CLI fallback."""
    result = list(args)
    try:
        index = result.index("-filter_complex_script")
    except ValueError:
        return result
    if index + 1 >= len(result):
        raise ValueError("Missing filter graph file path")
    if mode not in ("slash", "legacy"):
        raise RuntimeError(f"Unsupported FFmpeg filter graph mode: {mode!r}")
    option = "-/filter_complex" if mode == "slash" else "-filter_complex_script"
    result[index:index + 2] = [option, str(script_path)]
    return result
