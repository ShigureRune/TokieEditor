# TokieEditor MCP for Codex

The desktop build can expose its open project to a local Codex MCP client. Codex starts the bundled executable with `--mcp`; the running Tokie page and the MCP process communicate through the loopback-only desktop bridge. The GitHub Pages build does not expose MCP.

## Setup

1. Start TokieEditor on the PC and leave its editor tab open. The address should be `http://127.0.0.1:8765/`.
2. Add the matching stdio server entry to the local Codex MCP configuration, then restart Codex.

Windows example:

```toml
[mcp_servers.tokie]
command = "C:\\Apps\\TokieEditor\\TokieEditor.exe"
args = ["--mcp"]
```

Linux example:

```toml
[mcp_servers.tokie]
command = "/home/you/Apps/TokieEditor"
args = ["--mcp"]
```

For a source checkout, use Python instead:

```toml
[mcp_servers.tokie]
command = "python"
args = ["/path/to/TokieEditor/scripts/speech_bridge.py", "--mcp"]
```

When connected, the Tokie tab shows **Tokie MCP 待機中**. If it says **Tokie MCP 未接続**, reload the editor tab. MCP calls fail with a clear message when Tokie is closed.

## Available tools

- `tokie_status`, `tokie_project`, `tokie_list_items`, `tokie_get_item` inspect the open timeline.
- `tokie_preview_edit` validates an edit and returns its planned changes. Apply only with the returned `preview_id` using `tokie_apply_edit`; previews expire after five minutes and are rejected if the project changes first.
- `tokie_import_media` imports one local video, audio, image, or PSD file onto the timeline.
- `tokie_set_playhead`, `tokie_undo`, `tokie_redo` control navigation and the existing batch-edit history.
- `tokie_render_video` renders the open project and saves a new MP4 or WebM file to `~/Videos/TokieEditor` (Windows: the user's `Videos\TokieEditor` folder). It never overwrites an existing file.

Example subtitle edit:

```json
[
  {
    "add": [
      {
        "text": "26.4で知らないと損する小技！",
        "start": 0,
        "length": 2.5,
        "layer": 4,
        "props": {"fontSize": 64, "color": "#ffffff"}
      }
    ]
  }
]
```

Pass that JSON to `tokie_preview_edit`, inspect the reported additions and overlaps, then pass the returned `preview_id` to `tokie_apply_edit`. SRT can be added through the existing `addSrt` edit form.

## Local file and render limits

`tokie_import_media` reads only from `Downloads`, `Videos`, `Desktop`, and `Documents` by default. To allow another folder, set `TOKIE_MCP_MEDIA_DIRS` in the Codex server environment to one or more paths separated by the operating system's path separator (`;` on Windows, `:` on Linux). Media files are limited to 256 MiB each. The MCP service transfers them directly to the local Tokie process.

Video rendering uses local FFmpeg and ffprobe, which must be installed and available in `PATH`. The desktop build enables the local render job manager by default; `--no-render` disables it. Source runs need `python scripts/speech_bridge.py --render`. Projects that require the Chromium renderer also need a local Playwright/Chromium setup; it is not bundled with the desktop build.

For Japanese subtitle rendering with the FFmpeg backend, provide Japanese fonts with `--font` and `--bold-font` when starting a source build. The Chromium backend needs Playwright and Chromium; PSD projects additionally need the matching `ag-psd` `bundle.js` via `--ag-psd`. GLB model video rendering is not implemented yet, so projects containing GLB model clips cannot currently be exported through MCP. The MCP connection and timeline editing can still work with those projects.

## Security boundary

The bridge listens only on `127.0.0.1:8765`. MCP requests require a random bearer token stored in the current user's Tokie configuration directory (`%APPDATA%\TokieEditor\mcp-token` on Windows or `~/.config/tokieeditor/mcp-token` on Linux). The page session is accepted only from Tokie's own local origin. The MCP server has no arbitrary JavaScript, shell, or filesystem-read tool; media access is limited to the folders above and recognized media extensions. Rendered files are written only to the TokieEditor output folder.
