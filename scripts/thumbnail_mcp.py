"""Local stdio MCP server for editing a copy of a .tkie thumbnail document."""
import copy
import json
import math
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


def call(name, args):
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
