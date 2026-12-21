"""Local stdio MCP server for editing a copy of a .tkie thumbnail document."""
import copy
import json
import math
import os
import urllib.request
import urllib.error
from pathlib import Path
import sys

LIMIT = 32 * 1024 * 1024
SCHEMA = "tokie-project/1"
FIELDS = {"x": (-100000, 100000), "y": (-100000, 100000),
          "z": (-100000, 100000), "scale": (0, 10000),
          "rotation": (-36000, 36000), "opacity": (0, 100)}


def load(path):
    p = Path(path)
    if p.stat().st_size > LIMIT:
        raise ValueError("Project exceeds 32 MiB")
    doc = json.loads(p.read_text(encoding="utf-8"))
    if doc.get("schema") != SCHEMA or not isinstance(doc.get("thumbnailDocument"), dict):
        raise ValueError("A .tkie project with a thumbnail is required")
    return doc


def target(doc, variant=None):
    if variant is None:
        return doc["thumbnailDocument"]
    matches = [v["document"] for v in doc.get("thumbnailVariants", []) if v["name"] == variant]
    if len(matches) != 1:
        raise ValueError("Unknown thumbnail variant")
    return matches[0]


def edit(doc, operations, variant=None):
    result = copy.deepcopy(doc)
    scene = target(result, variant)
    if scene.get("schema") != SCHEMA or not isinstance(scene.get("items"), list):
        raise ValueError("Invalid thumbnail")
    if not isinstance(operations, list) or not 1 <= len(operations) <= 100:
        raise ValueError("Provide 1–100 operations")
    items = {c["id"]: c for c in scene["items"]}
    for op in operations:
        if not isinstance(op, dict) or set(op) - {"id", "text", "props", "addText"}:
            raise ValueError("Unknown operation")
        if "addText" in op:
            if set(op) != {"addText"} or not isinstance(op["addText"], str) or len(op["addText"]) > 1024:
                raise ValueError("Invalid text")
            ident = max([*items, *(a["id"] for a in scene.get("assets", []))], default=0) + 1
            if ident >= 2**53 - 100000 or len(items) >= 10000:
                raise ValueError("Item limit")
            occupied = {c["layer"] for c in items.values()}
            layer = next((n for n in range(scene["layerCount"]) if n not in occupied), None)
            if layer is None:
                raise ValueError("No free layer")
            item = dict(id=ident, kind="text", text=op["addText"], name=op["addText"][:80],
                        asset=None, start=scene["position"], length=1, offset=0,
                        fadeIn=0, fadeOut=0, layer=layer, props={}, animation={}, effects={})
            scene["items"].append(item)
            items[ident] = item
            continue
        item = items.get(op.get("id"))
        if item is None:
            raise ValueError("Unknown thumbnail item")
        if "text" in op:
            if item["kind"] != "text" or not isinstance(op["text"], str) or len(op["text"]) > 1024:
                raise ValueError("Invalid text")
            item["text"] = op["text"]
        if "props" in op:
            props = op["props"]
            if not isinstance(props, dict) or set(props) - FIELDS.keys():
                raise ValueError("Unsupported property")
            for key, value in props.items():
                lo, hi = FIELDS[key]
                if type(value) not in (float, int) or not math.isfinite(value) or not lo <= value <= hi:
                    raise ValueError("Invalid property: " + key)
            item.setdefault("props", {}).update(props)
    return result


TOOLS = [
    {"name":"tokie_preview_json", "description":"Validate existing Tokie JSON edit commands without applying them.",
     "inputSchema":{"type":"object","properties":{"commands":{"type":"array","items":{"type":"object"},"minItems":1}},
                    "required":["commands"],"additionalProperties":False}},
    {"name":"tokie_apply_json", "description":"Apply existing Tokie JSON commands after confirmation in the editor.",
     "inputSchema":{"type":"object","properties":{"commands":{"type":"array","items":{"type":"object"},"minItems":1}},
                    "required":["commands"],"additionalProperties":False}},
    {"name":"tokie_run_command", "description":"Run an existing Tokie slash command. Mutating commands require editor confirmation.",
     "inputSchema":{"type":"object","properties":{"source":{"type":"string","maxLength":1000000}},
                    "required":["source"],"additionalProperties":False}},
    {"name":"tokie_seek", "description":"Move the main timeline playhead to a time in seconds.",
     "inputSchema":{"type":"object","properties":{"time":{"type":"number","minimum":0}},
                    "required":["time"],"additionalProperties":False}},
    {"name":"tokie_history", "description":"Request undo or redo of a batch edit with confirmation in Tokie.",
     "inputSchema":{"type":"object","properties":{"direction":{"type":"string","enum":["undo","redo"]}},
                    "required":["direction"],"additionalProperties":False}},
    {"name":"tokie_preview_edit", "description":"Validate a limited, ID-targeted main timeline edit without applying it.",
     "inputSchema":{"type":"object","properties":{"commands":{"type":"array","minItems":1,"maxItems":20,
       "items":{"type":"object"}}},"required":["commands"],"additionalProperties":False}},
    {"name":"tokie_apply_edit", "description":"Request a validated timeline edit. The user must confirm in Tokie.",
     "inputSchema":{"type":"object","properties":{"commands":{"type":"array","minItems":1,"maxItems":20,
       "items":{"type":"object"}}},"required":["commands"],"additionalProperties":False}},
    {"name": "tokie_get_frame", "description": "Capture a fixed PNG frame from the connected main editor.",
     "inputSchema": {"type":"object","properties":{"time":{"type":"number","minimum":0}},
                     "additionalProperties":False}},
    {"name": "tokie_get_project", "description": "Inspect connected project dimensions, position and counts.",
     "inputSchema": {"type":"object","properties":{},"additionalProperties":False}},
    {"name": "tokie_get_items", "description": "Read paginated main timeline item settings.",
     "inputSchema": {"type":"object","properties":{"offset":{"type":"integer","minimum":0},
      "limit":{"type":"integer","minimum":1,"maximum":50},"kind":{"type":"string","maxLength":32}},"additionalProperties":False}},
    {"name": "tokie_status", "description": "Inspect the connected main editor.",
     "inputSchema": {"type": "object", "properties": {}, "additionalProperties": False}},
    {"name": "thumbnail_inspect", "description": "Inspect the thumbnail in a local .tkie file.",
     "inputSchema": {"type": "object", "properties": {"path": {"type": "string"}, "variant": {"type": "string"}}, "required": ["path"], "additionalProperties": False}},
    {"name": "thumbnail_edit_copy", "description": "Edit only the thumbnail and save to a NEW .tkie file. Original files are never overwritten.",
     "inputSchema": {"type": "object", "properties": {"path": {"type": "string"}, "output": {"type": "string"},
                     "variant": {"type": "string"}, "operations": {"type": "array", "items": {"type": "object"}}},
                     "required": ["path", "output", "operations"], "additionalProperties": False}},
    {"name": "thumbnail_create_variant", "description": "Save a named thumbnail variation into a NEW .tkie file.",
     "inputSchema": {"type": "object", "properties": {"path": {"type": "string"}, "output": {"type": "string"},
                     "name": {"type": "string"}, "operations": {"type": "array", "items": {"type": "object"}}},
                     "required": ["path", "output", "name"], "additionalProperties": False}},
]


TOOLS.extend([
    {"name": "thumbnail_live_status", "description": "Inspect the connected thumbnail editor.",
     "inputSchema": {"type": "object", "properties": {}, "additionalProperties": False}},
    {"name": "thumbnail_live_edit", "description": "Apply Tokie thumbnail JSON commands to the open editor.",
     "inputSchema": {"type": "object", "properties": {"commands": {"type": "array", "items": {"type": "object"}}},
                     "required": ["commands"], "additionalProperties": False}},
    {"name": "thumbnail_live_resample", "description": "Resample an item from the original timeline at a time in seconds.",
     "inputSchema": {"type": "object", "properties": {"id": {"type": "integer"}, "time": {"type": "number"}},
                     "required": ["id", "time"], "additionalProperties": False}},
])


def live_call(command, editor=False):
    token = os.environ.get("TOKIE_MCP_TOKEN" if editor else "TOKIE_THUMBNAIL_BRIDGE_TOKEN", "")
    if len(token) < 32:
        raise ValueError("Configure the local thumbnail bridge token first")
    port = int(os.environ.get("TOKIE_PORT", "8765"))
    if not 1 <= port <= 65535:
        raise ValueError("Invalid local port")
    payload = json.dumps({"action": "submit", "command": command}, ensure_ascii=False, allow_nan=False).encode("utf8")
    if len(payload) > (8 * 1024 * 1024 if editor else 262144):
        raise ValueError("Command exceeds bridge limit")
    route = "editor-bridge" if editor else "thumbnail-bridge"
    header = "X-Tokie-Editor-Token" if editor else "X-Tokie-Thumbnail-Token"
    request = urllib.request.Request(f"http://127.0.0.1:{port}/api/{route}", data=payload,
                                     headers={"Content-Type": "application/json", header: token})
    # Never send the token through a proxy or follow redirects.
    class NoRedirect(urllib.request.HTTPRedirectHandler):
        def redirect_request(self, *args, **kwargs):
            return None
    opener = urllib.request.build_opener(urllib.request.ProxyHandler({}), NoRedirect())
    try:
        with opener.open(request, timeout=310 if command.get("op") in ("apply_json", "command") else 130 if command.get("op") in ("edit", "history") else 100 if command.get("op") == "frame" else 20) as response:
            result = json.load(response)["result"]
    except urllib.error.HTTPError as exc:
        raise ValueError("Local bridge rejected the request") from exc
    except urllib.error.URLError as exc:
        raise ValueError("Local bridge is unavailable") from exc
    if isinstance(result, dict) and "error" in result:
        raise ValueError(result["error"])
    return result


def call(name, args):
    if name in ("tokie_preview_json", "tokie_apply_json"):
        if not isinstance(args, dict) or set(args) != {"commands"} or not isinstance(args["commands"], list) or not args["commands"]:
            raise ValueError("Provide a nonempty JSON command array")
        source = json.dumps(args["commands"], ensure_ascii=False, allow_nan=False, separators=(",", ":"))
        if len(source) > 1000000:
            raise ValueError("JSON exceeds the editor limit")
        return live_call({"op":"preview_json" if name == "tokie_preview_json" else "apply_json", "source":source}, editor=True)
    if name == "tokie_run_command":
        if (not isinstance(args, dict) or set(args) != {"source"} or not isinstance(args["source"], str)
                or not args["source"].strip().startswith("/") or len(args["source"]) > 1000000):
            raise ValueError("Provide a Tokie slash command")
        return live_call({"op":"command", "source":args["source"].strip()}, editor=True)
    if name == "tokie_seek":
        if not isinstance(args, dict) or set(args) != {"time"}:
            raise ValueError("Provide time")
        at = args["time"]
        if type(at) not in (int, float) or not 0 <= at <= 9007199254740991 or not math.isfinite(at):
            raise ValueError("Invalid time")
        return live_call({"op":"seek","time":at}, editor=True)
    if name == "tokie_history":
        if not isinstance(args, dict) or set(args) != {"direction"} or args["direction"] not in ("undo", "redo"):
            raise ValueError("Provide undo or redo")
        return live_call({"op":"history","direction":args["direction"]}, editor=True)
    if name in ("tokie_preview_edit", "tokie_apply_edit"):
        if not isinstance(args, dict) or set(args) != {"commands"}:
            raise ValueError("Provide commands")
        commands = args["commands"]
        if not isinstance(commands, list) or not 1 <= len(commands) <= 20 or len(json.dumps(commands, allow_nan=False)) > 16000:
            raise ValueError("Provide 1–20 commands within 16000 characters")
        return live_call({"op":"preview_edit" if name == "tokie_preview_edit" else "edit",
                          "commands":commands}, editor=True)
    if name == "tokie_get_frame":
        if not isinstance(args, dict) or set(args) - {"time"}:
            raise ValueError("Invalid arguments")
        at = args.get("time")
        if "time" in args and (type(at) not in (int, float) or not 0 <= at <= 9007199254740991 or not math.isfinite(at)):
            raise ValueError("Invalid frame time")
        return live_call({"op":"frame", **({"time":at} if "time" in args else {})}, editor=True)

    if name in ("tokie_get_project", "tokie_get_items"):
        if not isinstance(args, dict):
            raise ValueError("Invalid arguments")
        if name == "tokie_get_project":
            if args: raise ValueError("No arguments expected")
            return live_call({"op":"project"}, editor=True)
        if set(args) - {"offset", "limit", "kind"}:
            raise ValueError("Unknown argument")
        offset, limit, kind = args.get("offset", 0), args.get("limit", 20), args.get("kind")
        if type(offset) is not int or offset < 0 or offset > 9007199254740991 or type(limit) is not int or not 1 <= limit <= 50:
            raise ValueError("Invalid pagination")
        if kind is not None and (not isinstance(kind, str) or len(kind) > 32):
            raise ValueError("Invalid kind")
        return live_call({"op":"items","offset":offset,"limit":limit,"kind":kind}, editor=True)

    if name == "tokie_status":
        if args:
            raise ValueError("No arguments expected")
        return live_call({"op": "status"}, editor=True)
    if name == "thumbnail_live_status":
        return live_call({"op": "status"})
    if name == "thumbnail_live_edit":
        commands = args.get("commands")
        if not isinstance(commands, list) or not 1 <= len(commands) <= 100:
            raise ValueError("Provide 1–100 commands")
        return live_call({"op": "apply", "commands": commands})
    if name == "thumbnail_live_resample":
        ident, at = args.get("id"), args.get("time")
        if type(ident) is not int or type(at) not in (float, int) or not math.isfinite(at):
            raise ValueError("Invalid item or time")
        return live_call({"op": "resample", "id": ident, "time": at})
    doc = load(args["path"])
    if name == "thumbnail_inspect":
        scene = target(doc, args.get("variant"))
        return {"items": [{k: c.get(k) for k in ("id", "kind", "text", "layer", "start")} for c in scene["items"]],
                "variants": [v["name"] for v in doc.get("thumbnailVariants", [])]}
    if name == "thumbnail_create_variant":
        label = args["name"].strip()
        variants = doc.setdefault("thumbnailVariants", [])
        if not label or len(label) > 40 or len(variants) >= 8 or any(v["name"] == label for v in variants):
            raise ValueError("Invalid or duplicate variant name, or variant limit reached")
        scene = edit(doc, args["operations"])["thumbnailDocument"] if args.get("operations") else copy.deepcopy(doc["thumbnailDocument"])
        variants.append({"name": label, "document": scene})
        result = doc
    elif name == "thumbnail_edit_copy":
        result = edit(doc, args["operations"], args.get("variant"))
    else:
        raise ValueError("Unknown tool")
    data = json.dumps(result, ensure_ascii=False, allow_nan=False).encode("utf-8")
    if len(data) > LIMIT:
        raise ValueError("Project exceeds 32 MiB")
    output = Path(args["output"])
    if output.suffix.lower() != ".tkie":
        raise ValueError("Output must be a new .tkie file")
    with output.open("xb") as f:
        f.write(data)
    return {"output": str(output)}


def main():
    # MCP stdio is UTF-8 even when Windows uses a different system code page.
    if hasattr(sys.stdin, "reconfigure"):
        sys.stdin.reconfigure(encoding="utf-8")
    for line in sys.stdin:
        try:
            req = json.loads(line)
            if "id" not in req:
                continue
            method, params = req.get("method"), req.get("params") or {}
            if method == "initialize":
                version = params.get("protocolVersion")
                result = {"protocolVersion": version if version in ("2024-11-05", "2025-03-26", "2025-06-18") else "2024-11-05",
                          "capabilities": {"tools": {}}, "serverInfo": {"name": "tokie-thumbnail", "version": "1.0"}}
            elif method == "ping":
                result = {}
            elif method == "tools/list":
                result = {"tools": TOOLS}
            elif method == "tools/call":
                try:
                    value = call(params["name"], params.get("arguments") or {})
                    if params["name"] == "tokie_get_frame" and isinstance(value, dict) and "png" in value:
                        result = {"content": [{"type":"image", "mimeType":"image/png", "data":value["png"]}]}
                    else:
                        result = {"content": [{"type": "text", "text": json.dumps(value, ensure_ascii=False)}]}
                except (ValueError, KeyError, OSError, TypeError) as e:
                    result = {"isError": True, "content": [{"type": "text", "text": str(e)}]}
            else:
                print(json.dumps({"jsonrpc": "2.0", "id": req["id"], "error": {"code": -32601, "message": "Method not found"}}), flush=True)
                continue
            response = {"jsonrpc": "2.0", "id": req["id"], "result": result}
        except (ValueError, TypeError, KeyError):
            response = {"jsonrpc": "2.0", "id": None, "error": {"code": -32700, "message": "Invalid request"}}
        print(json.dumps(response, ensure_ascii=True), flush=True)


if __name__ == "__main__":
    main()
