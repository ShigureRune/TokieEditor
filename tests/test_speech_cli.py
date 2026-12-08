"""No vendor binaries needed for these unit tests."""
import sys
import unittest
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "scripts"))
import speech_cli
import speech_bridge

class SpeechTests(unittest.TestCase):
    def test_voicevox(self):
        wav = b"RIFF" + bytes(4) + b"WAVE" + bytes(32)
        with patch.object(speech_cli, "local_request", side_effect=[b'{}', wav]) as req:
            self.assertEqual(speech_cli.voicevox("3", "こんにちは"), wav)
            self.assertTrue(req.call_args_list[0].args[0].startswith("/audio_query?"))
            self.assertEqual(req.call_args_list[1].args[0], "/synthesis?speaker=3")
    def test_validation(self):
        for voice in ["-1", "abc", ""]:
            with self.assertRaises(ValueError):
                speech_cli.voicevox(voice, "test")
        with self.assertRaises(ValueError):
            speech_cli.validate_text(" ")
        with self.assertRaises(RuntimeError):
            speech_cli.validate_wav(b"bad")
        with self.assertRaises(ValueError):
            speech_cli.yukkuri_linux("test", "unused", "converter")
    def test_static_allowlist(self):
        self.assertIsNotNone(speech_bridge.static_file("/index.html"))
        self.assertIsNone(speech_bridge.static_file("/scripts/speech_cli.py"))
        self.assertIsNone(speech_bridge.static_file("/../README.md"))

if __name__ == "__main__":
    unittest.main()
