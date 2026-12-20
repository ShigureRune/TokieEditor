"""Persist the user-selected AquesTalkPlayer path without bundling the player."""
import json
import os
from pathlib import Path


def settings_path():
    base = Path(os.environ.get("LOCALAPPDATA") or Path.home() / "AppData/Local")
    return base / "TokieEditor" / "speech-settings.json"


def validate_player(path):
    path = Path(path).expanduser().resolve()
    if path.name.lower() != "aquestalkplayer.exe" or not path.is_file():
        raise ValueError("AquesTalkPlayer.exe を選択してください")
    return path


def load_player():
    try:
        data = json.loads(settings_path().read_text(encoding="utf-8"))
        return validate_player(data["aquestalkPlayer"])
    except (OSError, ValueError, KeyError, TypeError):
        return None


def validate_presets(presets):
    if not isinstance(presets, dict) or set(presets) != {"reimu", "marisa"}:
        raise ValueError("プリセット名を入力してください")
    for name in presets.values():
        if not isinstance(name, str) or not name.strip() or len(name) > 100 or any(c in name for c in "\x00\r\n"):
            raise ValueError("プリセット名が不正です")
    return {key: value.strip() for key, value in presets.items()}


def load_presets():
    try:
        return validate_presets(json.loads(settings_path().read_text(encoding="utf-8"))["presets"])
    except (OSError, ValueError, KeyError, TypeError):
        return None


def save_presets(presets):
    presets = validate_presets(presets)
    target = settings_path()
    target.parent.mkdir(parents=True, exist_ok=True)
    try:
        data = json.loads(target.read_text(encoding="utf-8"))
        if not isinstance(data, dict):
            data = {}
    except (OSError, ValueError):
        data = {}
    data["presets"] = presets
    temporary = target.with_suffix(".json.part")
    temporary.write_text(json.dumps(data, ensure_ascii=False), encoding="utf-8")
    temporary.replace(target)
    return presets


def save_player(path):
    path = validate_player(path)
    target = settings_path()
    target.parent.mkdir(parents=True, exist_ok=True)
    try:
        data = json.loads(target.read_text(encoding="utf-8"))
        if not isinstance(data, dict):
            data = {}
    except (OSError, ValueError):
        data = {}
    data["aquestalkPlayer"] = str(path)
    temporary = target.with_suffix(".json.part")
    temporary.write_text(json.dumps(data, ensure_ascii=False), encoding="utf-8")
    temporary.replace(target)
    return path
