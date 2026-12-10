"""Small stdio MCP server for controlling an already-running TokieEditor."""
import json
import math
import mimetypes
import os
from pathlib import Path
import sys
import urllib.error
import urllib.parse
import urllib.request

from tokie_mcp_bridge import ORIGIN, MAX_JSON, BridgeError, load_or_create_auth_token, resolve_media_path


SERVER_NAME = "tokie-editor"
SERVER_VERSION = "0.1.0"
PROTOCOL_VERSIONS = ("2025-06-18", "2025-03-26", "2024-11-05")
TOOLS = [
    {
        "name": "tokie_status",
        "description": "TokieEditorの接続状態と、開いているプロジェクトの概要を取得します。",
        "inputSchema": {"type": "object", "properties": {}, "additionalProperties": False},
        "annotations": {"readOnlyHint": True},
    },
    {
        "name": "tokie_project",
        "description": "開いているTokieプロジェクトの解像度、FPS、尺、素材数などを取得します。",
        "inputSchema": {"type": "object", "properties": {}, "additionalProperties": False},
        "annotations": {"readOnlyHint": True},
    },
    {
        "name": "tokie_list_items",
        "description": "現在のタイムライン素材を一覧します。種類、名前、字幕キーワードで絞り込めます。",
        "inputSchema": {
            "type": "object",
            "properties": {
                "kind": {"type": "string", "enum": ["all", "video", "audio", "image", "text", "psd", "particle", "light"]},
                "keyword": {"type": "string", "maxLength": 200},
                "offset": {"type": "integer", "minimum": 0, "maximum": 10000},
                "limit": {"type": "integer", "minimum": 1, "maximum": 200},
            },
            "additionalProperties": False,
        },
        "annotations": {"readOnlyHint": True},
    },
    {
        "name": "tokie_get_item",
        "description": "IDを指定してタイムライン素材の設定を取得します。",
        "inputSchema": {"type": "object", "properties": {"id": {"type": "integer", "minimum": 1}}, "required": ["id"], "additionalProperties": False},
        "annotations": {"readOnlyHint": True},
    },
    {
        "name": "tokie_preview_edit",
        "description": "TokieのJSON一括編集を検証し、変更点をプレビューします。適用する前に必ずこのツールを使います。",
        "inputSchema": {"type": "object", "properties": {"edit_json": {"type": "string", "maxLength": MAX_JSON}}, "required": ["edit_json"], "additionalProperties": False},
        "annotations": {"readOnlyHint": True},
    },
    {
        "name": "tokie_apply_edit",
        "description": "直前の未変更プレビューを適用します。preview_editが返したpreview_idを渡します。Undo履歴に記録されます。",
        "inputSchema": {"type": "object", "properties": {"preview_id": {"type": "string", "minLength": 10, "maxLength": 100}}, "required": ["preview_id"], "additionalProperties": False},
        "annotations": {"destructiveHint": False},
    },
    {
        "name": "tokie_import_media",
        "description": "Downloads/Videos/Desktop/Documents内の動画・音声・画像をTokieへ読み込み、指定時刻とレイヤーに追加します。",
        "inputSchema": {
            "type": "object",
            "properties": {
                "path": {"type": "string", "minLength": 1, "maxLength": 2048},
                "start_seconds": {"type": "number", "minimum": 0, "maximum": 14400},
                "layer": {"type": "integer", "minimum": 0, "maximum": 511},
            },
            "required": ["path"],
            "additionalProperties": False,
        },
        "annotations": {"destructiveHint": False},
    },
    {
        "name": "tokie_set_playhead",
        "description": "Tokieの再生位置を秒単位で移動します。",
        "inputSchema": {"type": "object", "properties": {"seconds": {"type": "number", "minimum": 0, "maximum": 14400}}, "required": ["seconds"], "additionalProperties": False},
        "annotations": {"readOnlyHint": False},
    },
    {
        "name": "tokie_undo",
        "description": "Tokieの直前の一括編集をUndoします。",
        "inputSchema": {"type": "object", "properties": {}, "additionalProperties": False},
        "annotations": {"destructiveHint": False},
    },
    {
        "name": "tokie_redo",
        "description": "TokieでUndoした一括編集をRedoします。",
        "inputSchema": {"type": "object", "properties": {}, "additionalProperties": False},
        "annotations": {"destructiveHint": False},
    },
    {
        "name": "tokie_render_video",
        "description": "開いているTokieプロジェクトをローカル書き出しし、Videos/TokieEditorへ新規ファイルとして保存します。",
        "inputSchema": {
            "type": "object",
            "properties": {
                "format": {"type": "string", "enum": ["mp4", "webm"]},
                "fps": {"type": "number", "minimum": 1, "maximum": 120},
                "quality": {"type": "string", "enum": ["fast", "standard", "high"]},
                "backend": {"type": "string", "enum": ["auto", "ffmpeg", "browser"]},
                "filename": {"type": "string", "minLength": 1, "maxLength": 110},
            },
            "additionalProperties": False,
        },
        "annotations": {"destructiveHint": False},
    },
]
TOOL_BY_NAME = {tool["name"]: tool for tool in TOOLS}


def _http_json(path, payload, timeout=120):
    token = load_or_create_auth_token()
    data = json.dumps(payload, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
    if len(data) > MAX_JSON:
        raise BridgeError("MCP要求が大きすぎます。")
    request = urllib.request.Request(
        ORIGIN + path,
        data=data,
        headers={"Authorization": "Bearer " + token, "Content-Type": "application/json"},
        method="POST",
    )
    try:
        with urllib.request.urlopen(request, timeout=timeout) as response:
            result = json.loads(response.read(MAX_JSON + 1).decode("utf-8"))
            if len(json.dumps(result, ensure_ascii=False).encode("utf-8")) > MAX_JSON:
                raise BridgeError("Tokie応答が大きすぎます。")
            return result
    except urllib.error.HTTPError as exc:
        try:
            detail = json.loads(exc.read(MAX_JSON).decode("utf-8")).get("error", "Tokie MCP接続に失敗しました。")
        except Exception:
            detail = "Tokie MCP接続に失敗しました。"
        raise BridgeError(str(detail)) from exc
    except (urllib.error.URLError, TimeoutError, OSError) as exc:
        raise BridgeError("TokieEditorのローカルサーバーへ接続できません。TokieEditorを起動してください。") from exc


def _upload_media(path, size):
    token = load_or_create_auth_token()
    mime = mimetypes.guess_type(path.name)[0] or "application/octet-stream"
    encoded_name = urllib.parse.quote(path.name, safe="")
    request = urllib.request.Request(
        ORIGIN + "/api/mcp/blob",
        data=path.read_bytes(),
        headers={
            "Authorization": "Bearer " + token,
            "Content-Type": "application/octet-stream",
            "Content-Length": str(size),
            "X-Tokie-Mcp-Filename": encoded_name,
            "X-Tokie-Mcp-Mime": mime,
        },
        method="POST",
    )
    try:
        with urllib.request.urlopen(request, timeout=180) as response:
            return json.loads(response.read(MAX_JSON + 1).decode("utf-8"))
    except urllib.error.HTTPError as exc:
        try:
            detail = json.loads(exc.read(MAX_JSON).decode("utf-8")).get("error", "素材をTokieへ転送できませんでした。")
        except Exception:
            detail = "素材をTokieへ転送できませんでした。"
        raise BridgeError(str(detail)) from exc
    except (urllib.error.URLError, TimeoutError, OSError) as exc:
        raise BridgeError("TokieEditorのローカルサーバーへ接続できません。") from exc


def _validate_tool_arguments(name, args):
    if not isinstance(args, dict):
        raise BridgeError("tool arguments must be an object")
    definition = TOOL_BY_NAME.get(name)
    if not definition:
        raise BridgeError("unknown Tokie tool")
    schema = definition["inputSchema"]
    required = set(schema.get("required", []))
    properties = schema.get("properties", {})
    if set(args) - set(properties) or required - set(args):
        raise BridgeError("ツール引数の項目を確認してください。")
    for key, value in args.items():
        field = properties[key]
        if field.get("type") == "string" and not isinstance(value, str):
            raise BridgeError(f"{key} は文字列で指定してください。")
        if field.get("type") == "integer" and type(value) is not int:
            raise BridgeError(f"{key} は整数で指定してください。")
        if field.get("type") == "number" and (type(value) not in (int, float) or not math.isfinite(value)):
            raise BridgeError(f"{key} は有限の数値で指定してください。")
        if field.get("enum") and value not in field["enum"]:
            raise BridgeError(f"{key} の値を確認してください。")
        if isinstance(value, (int, float)) and not isinstance(value, bool):
            if value < field.get("minimum", -math.inf) or value > field.get("maximum", math.inf):
                raise BridgeError(f"{key} の範囲を確認してください。")
        if isinstance(value, str) and (len(value) < field.get("minLength", 0) or len(value) > field.get("maxLength", 10000000)):
            raise BridgeError(f"{key} の文字数を確認してください。")


def call_tool(name, args):
    _validate_tool_arguments(name, args)
    if name == "tokie_import_media":
        path, size = resolve_media_path(args["path"])
        uploaded = _upload_media(path, size)
        forwarded = {
            "blobId": uploaded["blobId"],
            "name": path.name,
            "mimeType": mimetypes.guess_type(path.name)[0] or "application/octet-stream",
        }
        if "start_seconds" in args:
            forwarded["start_seconds"] = args["start_seconds"]
        if "layer" in args:
            forwarded["layer"] = args["layer"]
        return _http_json("/api/mcp/call", {"tool": name, "arguments": forwarded}, timeout=180)
    if name == "tokie_render_video":
        filename = args.get("filename")
        if filename is not None:
            extension = "." + args.get("format", "mp4")
            if Path(filename).suffix.lower() != extension:
                raise BridgeError(f"filenameの拡張子は{extension}にしてください。")
        return _http_json("/api/mcp/call", {"tool": name, "arguments": args}, timeout=1300)
    return _http_json("/api/mcp/call", {"tool": name, "arguments": args})


def _success(request_id, result):
    return {"jsonrpc": "2.0", "id": request_id, "result": result}


def _error(request_id, code, message):
    return {"jsonrpc": "2.0", "id": request_id, "error": {"code": code, "message": str(message)[:1000]}}


def _dispatch(message):
    if not isinstance(message, dict) or message.get("jsonrpc") != "2.0" or not isinstance(message.get("method"), str):
        return _error(message.get("id") if isinstance(message, dict) else None, -32600, "Invalid Request")
    method = message["method"]
    params = message.get("params") or {}
    request_id = message.get("id")
    if request_id is None:
        return None
    if method == "initialize":
        requested = params.get("protocolVersion") if isinstance(params, dict) else None
        version = requested if requested in PROTOCOL_VERSIONS else PROTOCOL_VERSIONS[0]
        return _success(request_id, {
            "protocolVersion": version,
            "capabilities": {"tools": {"listChanged": False}},
            "serverInfo": {"name": SERVER_NAME, "version": SERVER_VERSION},
            "instructions": "TokieEditorをPC上で起動してから、プロジェクトを読み書きしてください。編集はpreview_editの後にapply_editを使います。",
        })
    if method == "ping":
        return _success(request_id, {})
    if method == "tools/list":
        return _success(request_id, {"tools": TOOLS})
    if method == "tools/call":
        try:
            if not isinstance(params, dict) or set(params) - {"name", "arguments", "_meta"}:
                raise BridgeError("tools/callの引数が不正です。")
            name = params.get("name")
            args = params.get("arguments", {})
            result = call_tool(name, args)
            return _success(request_id, {"content": [{"type": "text", "text": json.dumps(result, ensure_ascii=False)}]})
        except (BridgeError, ValueError, OSError, KeyError, TypeError) as exc:
            return _success(request_id, {"content": [{"type": "text", "text": str(exc)[:1000]}], "isError": True})
    if method in ("resources/list", "prompts/list"):
        key = "resources" if method == "resources/list" else "prompts"
        return _success(request_id, {key: []})
    if method == "logging/setLevel":
        return _success(request_id, {})
    if method == "shutdown":
        return _success(request_id, {})
    return _error(request_id, -32601, "Method not found")


def run_stdio():
    """Serve newline-delimited JSON-RPC, keeping stdout exclusively for MCP."""
    for line in sys.stdin.buffer:
        if len(line) > 2 * MAX_JSON:
            sys.stderr.write("Tokie MCP: oversized request ignored\n")
            continue
        message = None
        try:
            message = json.loads(line.decode("utf-8"))
            response = _dispatch(message)
        except (UnicodeDecodeError, json.JSONDecodeError):
            response = _error(None, -32700, "Parse error")
        except Exception as exc:
            sys.stderr.write("Tokie MCP: " + str(exc)[:300] + "\n")
            request_id = message.get("id") if isinstance(message, dict) else None
            response = _error(request_id, -32603, "Internal error")
        if response is not None:
            sys.stdout.buffer.write(json.dumps(response, ensure_ascii=False, separators=(",", ":")).encode("utf-8") + b"\n")
            sys.stdout.buffer.flush()


if __name__ == "__main__":
    run_stdio()
