import unittest
import sys
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch

from ffmpeg_test_utils import frame_sync_args
sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "scripts"))
import ffmpeg_compat
from ffmpeg_compat import filter_complex_file_args, filter_complex_file_mode


class FrameSyncCompatibilityTests(unittest.TestCase):
    def test_modern_ffmpeg_uses_passthrough_at_original_output_position(self):
        args = ["ffmpeg", "-i", "input.mp4", "-map", "0:v:0", "-fps_mode", "passthrough", "-f", "rawvideo", "-"]
        self.assertEqual(frame_sync_args(args, True), args)

    def test_older_ffmpeg_falls_back_to_equivalent_legacy_passthrough(self):
        args = ["ffmpeg", "-i", "input.mp4", "-map", "0:v:0", "-fps_mode", "passthrough", "-f", "rawvideo", "-"]
        self.assertEqual(frame_sync_args(args, False), ["ffmpeg", "-i", "input.mp4", "-map", "0:v:0", "-vsync", "0", "-f", "rawvideo", "-"])

    def test_unrelated_command_is_preserved(self):
        args = ["ffmpeg", "-i", "input.mp4", "-frames:v", "1", "-f", "rawvideo", "-"]
        self.assertEqual(frame_sync_args(args, True), args)

    def test_filter_graph_file_option_selected_by_capability(self):
        graph = r"C:\作業 フォルダー\filters.txt"
        args = ["ffmpeg", "-i", "in.mp4", "-filter_complex_script", graph, "-map", "[vout]"]
        self.assertEqual(filter_complex_file_args(args, graph, "slash"), ["ffmpeg", "-i", "in.mp4", "-/filter_complex", graph, "-map", "[vout]"])
        self.assertEqual(filter_complex_file_args(args, graph, "legacy"), args)

    def test_filter_graph_path_with_spaces_and_japanese_is_one_argument(self):
        graph = r"C:\作業 フォルダー\filters.txt"
        args = filter_complex_file_args(["ffmpeg", "-filter_complex_script", graph], graph, "slash")
        self.assertEqual(args[-1], graph)
        self.assertEqual(len(args), 3)

    def test_unlisted_option_is_detected_by_executing_valid_graph(self):
        filter_complex_file_mode.cache_clear()
        with patch.object(ffmpeg_compat.shutil, "which", return_value="C:/FFmpeg/bin/ffmpeg.exe"), \
             patch.object(ffmpeg_compat.subprocess, "run", return_value=SimpleNamespace(returncode=0, stderr="", stdout="")) as run:
            self.assertEqual(filter_complex_file_mode("ffmpeg"), "slash")
            self.assertEqual(filter_complex_file_mode("ffmpeg"), "slash")
        self.assertEqual(run.call_count, 1)
        argv = run.call_args.args[0]
        self.assertEqual(argv[argv.index("-/filter_complex") + 1].split("/")[-1], "filter graph.txt")
        self.assertEqual(argv[-3:], ["-f", "null", "-"])
        filter_complex_file_mode.cache_clear()

    def test_old_ffmpeg_graph_syntax_is_used_when_new_option_fails(self):
        filter_complex_file_mode.cache_clear()
        with patch.object(ffmpeg_compat.shutil, "which", return_value="ffmpeg"), \
             patch.object(ffmpeg_compat.subprocess, "run", side_effect=[
                 SimpleNamespace(returncode=1, stderr="unknown option", stdout=""),
                 SimpleNamespace(returncode=0, stderr="", stdout=""),
             ]) as run:
            self.assertEqual(filter_complex_file_mode("ffmpeg"), "legacy")
        self.assertEqual(run.call_count, 2)
        self.assertIn("-/filter_complex", run.call_args_list[0].args[0])
        self.assertIn("-filter_complex_script", run.call_args_list[1].args[0])
        filter_complex_file_mode.cache_clear()

    def test_clear_error_when_neither_graph_syntax_works(self):
        filter_complex_file_mode.cache_clear()
        failure = SimpleNamespace(returncode=1, stderr="filter graph invalid", stdout="")
        with patch.object(ffmpeg_compat.shutil, "which", return_value="ffmpeg"), \
             patch.object(ffmpeg_compat.subprocess, "run", return_value=failure):
            with self.assertRaisesRegex(RuntimeError, "supports neither.*filter graph invalid"):
                filter_complex_file_mode("ffmpeg")
        filter_complex_file_mode.cache_clear()


if __name__ == "__main__":
    unittest.main()
