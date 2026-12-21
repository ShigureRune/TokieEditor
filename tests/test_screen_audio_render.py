import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "scripts"))
import screen_audio_render


class ScreenAudioCompatibilityTests(unittest.TestCase):
    def test_mux_uses_detected_filter_file_option(self):
        route = dict(key="route", asset=1, start=0, length=1, offset=0, gain=1, pan=0)
        for mode, option in (("slash", "-/filter_complex"), ("legacy", "-filter_complex_script")):
            with self.subTest(mode=mode), tempfile.TemporaryDirectory() as directory:
                output = Path(directory) / "mixed.mp4"
                with patch.object(screen_audio_render, "has_audio", return_value=True), \
                     patch.object(screen_audio_render, "filter_complex_file_mode", return_value=mode), \
                     patch.object(screen_audio_render, "hidden_run") as run:
                    self.assertTrue(screen_audio_render.mux_screen_audio(
                        "video.mp4", output, [[route]], 8, 1, {1: "tone.wav"}))
                command = run.call_args.args[0]
                self.assertEqual(command[command.index(option) + 1], str(output.with_suffix(".filters.txt")))
                self.assertIn("[out]", command)
                self.assertTrue(output.with_suffix(".filters.txt").is_file())


if __name__ == "__main__":
    unittest.main()
