"""Opt-in, authenticated local bridge to the open thumbnail editor."""
import hmac
import secrets
import threading


class ThumbnailBridge:
    def __init__(self, token):
        self.token = token if isinstance(token, str) and len(token) >= 32 else None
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
            if not isinstance(command, dict) or command.get("op") not in ("status", "apply", "resample"):
                raise ValueError("Invalid command")
            ident = secrets.token_urlsafe(24)
            event = threading.Event()
            entry = {"command": command, "event": event, "sent": False}
            with self.lock:
                if len(self.pending) >= 8:
                    raise ValueError("Bridge is busy")
                self.pending[ident] = entry
            event.wait(timeout)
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
        if action == "complete":
            ident = request.get("id")
            with self.lock:
                entry = self.pending.get(ident) if isinstance(ident, str) else None
                if not entry or not entry["sent"] or "result" in entry:
                    raise ValueError("Request expired")
                entry["result"] = request.get("result")
                entry["event"].set()
            return {"ok": True}
        raise ValueError("Unknown action")
