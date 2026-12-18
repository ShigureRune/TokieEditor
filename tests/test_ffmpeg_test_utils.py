import unittest
import sys
from pathlib import Path

from ffmpeg_test_utils import frame_sync_args
sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "scripts"))
from ffmpeg_compat import filter_complex_file_args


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
        self.assertEqual(filter_complex_file_args(args, graph, True), ["ffmpeg", "-i", "in.mp4", "-/filter_complex", graph, "-map", "[vout]"])
        self.assertEqual(filter_complex_file_args(args, graph, False), args)

    def test_filter_graph_path_with_spaces_and_japanese_is_one_argument(self):
        graph = r"C:\作業 フォルダー\filters.txt"
        args = filter_complex_file_args(["ffmpeg", "-filter_complex_script", graph], graph, True)
        self.assertEqual(args[-1], graph)
        self.assertEqual(len(args), 3)


if __name__ == "__main__":
    unittest.main()
