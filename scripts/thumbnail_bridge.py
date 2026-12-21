"""Opt-in, authenticated local bridge to the open thumbnail editor."""
import base64
import binascii
import hmac
import re
import secrets
import threading
import time


class ThumbnailBridge:
    def __init__(self, token, operations=("status", "apply", "resample")):
        self.token = token if isinstance(token, str) and len(token) >= 32 else None
        self.operations = operations
        self.lock = threading.Lock()
        self.pending = {}

    def authorized(self, token):
        return bool(self.token and isinstance(token, str) and hmac.compare_digest(self.token.encode(), token.encode()))

    def handle(self, request, timeout=15):
        if not isinstance(request, dict):
            raise ValueError("Invalid request")
        action = request.get("action")
        if action == "submit":
            command = request.get("command")
            if not isinstance(command, dict) or command.get("op") not in self.operations:
                raise ValueError("Invalid command")
            ident = secrets.token_urlsafe(24)
            event = threading.Event()
            entry = {"command": command, "event": event, "sent": False,
                     "deadline": time.monotonic() + (300 if command["op"] in ("apply_json", "command") else 120 if command["op"] in ("edit", "history") else 90 if command["op"] == "frame" else timeout)}
            with self.lock:
                if len(self.pending) >= 8 or (command["op"] == "frame" and any(
                        e["command"]["op"] == "frame" for e in self.pending.values())):
                    raise ValueError("Bridge is busy")
                self.pending[ident] = entry
            event.wait(max(0, entry["deadline"] - time.monotonic()))
            with self.lock:
                self.pending.pop(ident, None)
                if "result" not in entry:
                    raise ValueError("Open the thumbnail editor and connect the bridge")
                return {"result": entry["result"]}
        if action == "poll":
            with self.lock:
                for ident, entry in self.pending.items():
                    if not entry["sent"]:
                        entry["sent"] = True
                        return {"request": {"id": ident, "command": entry["command"]}}
            return {"request": None}
        if action == "ready":
            ident = request.get("id")
            with self.lock:
                entry = self.pending.get(ident) if isinstance(ident, str) else None
                if (not entry or not entry["sent"] or entry["command"]["op"] not in ("edit", "history", "apply_json", "command")
                        or "result" in entry or entry["deadline"] - time.monotonic() < 10):
                    raise ValueError("Edit request expired")
            return {"ok": True}
        if action == "chunk":
            ident, chunk = request.get("id"), request.get("chunk")
            if (not isinstance(chunk, str) or not 0 < len(chunk) <= 65536
                    or len(chunk) % 4 or not re.fullmatch(r"[A-Za-z0-9+/]*={0,2}", chunk)):
                raise ValueError("Invalid image chunk")
            with self.lock:
                entry = self.pending.get(ident) if isinstance(ident, str) else None
                if not entry or not entry["sent"] or entry["command"]["op"] != "frame" or "result" in entry:
                    raise ValueError("Request expired")
                chunks = entry.setdefault("chunks", [])
                if (chunks and chunks[-1].endswith("=")) or entry.get("size", 0) + len(chunk) > 48 * 1024 * 1024:
                    raise ValueError("Image exceeds limit or has invalid padding")
                chunks.append(chunk)
                entry["size"] = entry.get("size", 0) + len(chunk)
            return {"ok": True}
        if action == "complete":
            ident = request.get("id")
            with self.lock:
                entry = self.pending.get(ident) if isinstance(ident, str) else None
                if not entry or not entry["sent"] or "result" in entry:
                    raise ValueError("Request expired")
                result = request.get("result")
                if entry["command"]["op"] == "frame" and isinstance(result, dict) and result.get("image") is True:
                    encoded = "".join(entry.get("chunks", []))
                    try:
                        data = base64.b64decode(encoded, validate=True)
                    except (ValueError, binascii.Error):
                        raise ValueError("Invalid PNG")
                    if not data.startswith(b"\x89PNG\r\n\x1a\n"):
                        raise ValueError("Invalid PNG")
                    result = {"png": encoded}
                entry["result"] = result
                entry["event"].set()
            return {"ok": True}
        raise ValueError("Unknown action")
