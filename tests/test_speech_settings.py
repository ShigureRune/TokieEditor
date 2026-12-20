import os
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
import speech_settings
import speech_bridge
from voicevox_manager import VoicevoxManager


class SpeechSettingsTests(unittest.TestCase):
    def test_player_and_presets_survive_each_other(self):
        with tempfile.TemporaryDirectory() as directory, patch.dict(os.environ, {"LOCALAPPDATA": directory}):
            player = Path(directory) / "AquesTalkPlayer.exe"
            player.touch()
            names = {"reimu": "霊夢", "marisa": "魔理沙"}
            speech_settings.save_presets(names)
            self.assertEqual(speech_settings.save_player(player), player.resolve())
            self.assertEqual(speech_settings.load_player(), player.resolve())
            self.assertEqual(speech_settings.load_presets(), names)
            speech_settings.save_presets({"reimu": "デフォルト", "marisa": "まりさ"})
            self.assertEqual(speech_settings.load_player(), player.resolve())
            player.unlink()
            self.assertIsNone(speech_settings.load_player())

    def test_rejects_invalid_settings(self):
        with tempfile.TemporaryDirectory() as directory:
            with self.assertRaises(ValueError):
                speech_settings.validate_player(Path(directory) / "other.exe")
        with self.assertRaises(ValueError):
            speech_settings.validate_presets({"reimu": "", "marisa": "a"})

    def test_external_voicevox_can_connect_without_managed_install(self):
        with tempfile.TemporaryDirectory() as directory, patch.dict(os.environ, {"LOCALAPPDATA": directory}):
            manager = VoicevoxManager()
            manager.installed = None
            with patch.object(manager, "_local_speakers", return_value=[{"name": "test"}]):
                result = manager.start()
            self.assertTrue(result["running"])
            self.assertTrue(result["externallyManaged"])
            self.assertIsNone(manager.process)

    def test_missing_voicevox_reports_actionable_error(self):
        with tempfile.TemporaryDirectory() as directory, patch.dict(os.environ, {"LOCALAPPDATA": directory}):
            manager = VoicevoxManager()
            with patch.object(manager, "_local_speakers", side_effect=OSError()), self.assertRaisesRegex(RuntimeError, "起動"):
                manager.start()

    def test_aquestalk_uses_sjis_and_selected_preset(self):
        def run(command, **kwargs):
            source = Path(command[command.index("/F") + 1])
            output = Path(command[command.index("/W") + 1])
            self.assertEqual(source.read_bytes(), "こんにちは\r\n時描".encode("cp932"))
            self.assertEqual(command[command.index("/P") + 1], "まりさ")
            self.assertFalse(kwargs["shell"])
            output.write_bytes(b"RIFF" + bytes(4) + b"WAVE" + bytes(32))
            return type("Result", (), {"returncode": 0})()

        with patch.object(speech_bridge, "hidden_run", side_effect=run):
            wav = speech_bridge.synthesize(Path("AquesTalkPlayer.exe"), "まりさ", "こんにちは\n時描")
        self.assertEqual(wav[:4], b"RIFF")
        with self.assertRaisesRegex(ValueError, "SJIS"):
            speech_bridge.synthesize(Path("AquesTalkPlayer.exe"), "まりさ", "😀")
