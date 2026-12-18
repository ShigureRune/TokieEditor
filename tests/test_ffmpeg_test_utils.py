import unittest

from ffmpeg_test_utils import frame_sync_args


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


if __name__ == "__main__":
    unittest.main()
