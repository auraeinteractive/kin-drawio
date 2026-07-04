# Kin Draw.io Architecture

## Overview

Kin Draw.io is a [Kin](https://os-kin.com) workspace application that wraps draw.io (diagrams.net) in an iframe with deep integration into the Kin filesystem via the draw.io JSON embed postMessage protocol.

## Directory Layout

```
kin-drawio/
├── drawio/                                        # Upstream draw.io source (read-only, via git)
├── repository/Applications/Graphics/drawio/
│   ├── manifest.json                              # Kin app metadata
│   ├── ui.json                                    # KinUI layout (Application > Column > ScrollRegion)
│   ├── main.js                                    # Bootstrap — creates kin.classes.Window
│   ├── app.js                                     # Core bridge — ~400 lines
│   ├── icon.png                                   # App icon (from draw.io apple-touch-icon)
│   └── drawio-webapp/                             # Copy of drawio/src/main/webapp/ (stripped of Java backend)
│       ├── index.html
│       ├── js/ (app.min.js, bootstrap.js, PreConfig.js, ...)
│       ├── styles/, images/, shapes/, stencils/, templates/, ...
│       └── ...
├── build/                                         # Local build output (rsynced from repository/)
├── dist/                                          # .deb package output
├── debian/
│   └── changelog                                  # Package version
├── specs/                                         # Architecture and protocol docs
├── AGENTS.md                                      # Agent instructions
├── build-app.sh                                   # Dev install script
└── make-debian.sh                                 # .deb package builder
```

## Runtime Architecture

```
┌─────────────────────────────────────────────────────┐
│  Kin Workspace                                      │
│  ┌───────────────────────────────────────────────┐  │
│  │  Kin Window (app.js runs here as ES module)    │  │
│  │                                                 │  │
│  │  ┌─────────────────────────────────────────┐   │  │
│  │  │  ScrollRegion (ui.json)                │   │  │
│  │  │  ┌───────────────────────────────────┐ │   │  │
│  │  │  │  <iframe>                         │ │   │  │
│  │  │  │  src: drawio-webapp/index.html    │ │   │  │
│  │  │  │  ?embed=1&proto=json&local=1      │ │   │  │
│  │  │  │  &ui=sketch                       │ │   │  │
│  │  │  │                                    │ │   │  │
│  │  │  │  draw.io in embed mode ──postMessage──┐  │  │
│  │  │  │  {event:"init"} ←─────┐              │ │  │  │
│  │  │  │  {event:"autosave"} ←─┤              │ │  │  │
│  │  │  │  {action:"load"} ────→┤ DrawioBridge │ │  │  │
│  │  │  │  {action:"export"} ──→┤              │ │  │  │
│  │  │  └───────────────────────┴──────────────┘ │  │  │
│  │  └─────────────────────────────────────────┘   │  │
│  │                                                 │  │
│  │  Kin API calls:                                 │  │
│  │  POST /api/file/raw        (read)              │  │
│  │  POST /api/file/write_binary  (write)          │  │
│  │  POST /api/file/upload_*    (chunked upload)   │  │
│  └───────────────────────────────────────────────┘  │
│                                                     │
│  Parent communication:                              │
│  postToParent({ kinAppRegisterMenus: true, ... })  │
│  ← { kinMenuCommand: true, command: "file.open" }  │
│  ← { kinDragSessionHint: true, paths: [...] }      │
│  ← { kinAppDropPaths: true, paths: [...] }         │
└─────────────────────────────────────────────────────┘
```

## Message Flow

### Opening a File

1. User clicks File > Open (or drags a file)
2. `app.js` calls `kinWorkspaceOpenFileDialog()` → returns selected path
3. `apiReadBytes(path)` → `POST /api/file/raw` → `ArrayBuffer`
4. `TextDecoder().decode(buffer)` → XML string
5. `bridge.sendAction({action:"load", xml: xml, autosave: 1})`
6. draw.io loads the diagram, responds `{event:"load", xml: xml}`
7. `currentPath` is set

### New Blank Diagram

On a normal app launch without `kin_open_path`, the wrapper waits for draw.io's
`{event:"init"}` message, then sends a minimal blank `<mxGraphModel>` via
`{action:"load", xml, autosave:1}`. This is required for draw.io embed mode
to enable the page canvas, shape picker, format sidebar, and editor actions.

If an initial file path is provided, the wrapper loads that file instead. If the
initial file fails to open and no diagram has been loaded yet, it falls back to
the same blank document so the editor remains usable.

### Saving a File

**Autosave** (triggered on every edit):
1. draw.io sends `{event:"autosave", xml: "..."}`
2. `app.js` stores XML in `currentXml`, starts 500ms debounce timer
3. On timer fire: `TextEncoder().encode(xml)` → `apiWriteBytes(path, buffer)`
4. Writes to the current file path

**Manual Save** (File > Save):
1. If no currentPath, delegates to Save As
2. Otherwise: requests a fresh XML export from draw.io via `{action:"export", format:"xml"}`
3. Encodes XML and writes to the current path

**Save As** (File > Save As):
1. Calls `kinWorkspaceOpenFileDialog({mode:'save', defaultFilename:'untitled.drawio'})`
2. Requests fresh export via `{action:"export", format:"xml"}`
3. Encodes XML and writes to the chosen path
4. Updates `currentPath` to the new path

### Exporting

1. File > Export as PNG/SVG
2. Save dialog opens for the export file path
3. `bridge.requestExport(format)` → `{action:"export", format: format}`
4. draw.io responds `{event:"export", data: dataUri, format: format}`
5. For XML: data is raw XML string
6. For PNG/SVG: data is a base64 data URI → decoded → written to file

## File API

All file operations go through Kin's HTTP API (same origin).

| Endpoint | Method | Body | Returns |
|----------|--------|------|---------|
| `/api/file/raw` | POST | `{path, download:true, filename}` | `ArrayBuffer` (file bytes) |
| `/api/file/write_binary` | POST | `{path, data_base64}` | `{response:"success"}` |
| `/api/file/upload_begin` | POST | `{path, name, size}` | `{response:"success", upload_id, chunk_size, offset}` |
| `/api/file/upload_chunk` | POST | `Blob` (raw bytes) | `{response:"success", offset}` |
| `/api/file/upload_finish` | POST | `{upload_id}` | `{response:"success"}` |
| `/api/file/upload_abort` | POST | `{upload_id}` | — |

Chunked upload is used for files > 20 MB (threshold matches Photopea's approach).

## Bridge Class: DrawioBridge

The `DrawioBridge` class manages all postMessage communication with the draw.io iframe.

### Events from draw.io (received)

| Event | Data | Action |
|-------|------|--------|
| `init` | `{event:"init"}` | Mark bridge as ready; resolve the init promise |
| `autosave` | `{event:"autosave", xml, patch, checksum}` | Store XML in `currentXml`; debounced write to current path |
| `export` | `{event:"export", data, format, xml}` | Resolve pending export promise with the data |
| `load` | `{event:"load", xml, message}` | Diagram was loaded successfully |
| `exit` | `{event:"exit", ...}` | User clicked exit (ignored in embed mode) |

### Actions to draw.io (sent)

| Action | Data | Effect |
|--------|------|--------|
| `load` | `{action:"load", xml, autosave}` | Load a diagram into the editor |
| `export` | `{action:"export", format}` | Request diagram export (xml/png/svg) |
| `status` | `{action:"status", message}` | Set the status bar text |

### Bridge State

- `ready: boolean` — true after `init` event received
- `currentXml: string` — latest diagram XML from autosave
- `currentPath: string` — current file path (empty for new unsaved diagrams)
- `_pendingExport: {resolve, reject} | null` — pending export promise

## Drag-and-Drop

Follows the same pattern as Photopea's `KinPhotopeaDropTarget`:

1. Listens for `dragenter`/`dragover`/`dragleave`/`drop` on the iframe container
2. Extracts Kin paths from `application/x-kin-items`, `application/x-kin-paths`, or `text/plain` data types
3. Filters to supported extensions (`.drawio`, `.dio`, `.xml`, `.vsdx`, `.vdx`, `.png`)
4. Shows a visual overlay ("Drop to open in draw.io") with dashed border
5. On drop, reads and opens each supported file sequentially

Also listens for workspace-level drag hints (`kinDragSessionHint`, `kinAppDropPaths`, `kinDragEnd` messages from parent).

## Custom PreConfig.js

The upstream `js/PreConfig.js` is replaced with a Kin-specific version:

```javascript
window.DRAWIO_PUBLIC_BUILD = true;   // Skip license checks
window.EXPORT_URL = null;            // Use client-side export
window.PLANT_URL = null;             // Disable PlantUML
window.DRAWIO_BASE_URL = ...;        // Auto-detected from serving path
urlParams['sync'] = 'manual';        // Disable cloud sync
```

## Menu Registration

File menu is registered with the Kin workspace via `postToParent`:

- File > New (`file.new`, resets to a blank diagram)
- File > Open (`file.open`, loads an existing Kin file)
- File > Save (`file.save`)
- File > Save As (`file.saveAs`)
- ― separator ―
- Export as PNG (`file.exportPng`)
- Export as SVG (`file.exportSvg`)
- ― separator ―
- File > Quit (`file.quit`, closes the repository window via `kinRepositoryCloseSelf`)

Commands from the workspace arrive as `{kinMenuCommand: true, command: "file.open"}` messages.

## Packaging

Two build targets:

### `./build-app.sh` (dev)

1. Reads `KIN_BUILD_PATH` from `.config.ini`
2. Rsyncs `repository/Applications/Graphics/drawio/` to the Kin build tree
3. Supports first-run prompt and config persistence

### `./make-debian.sh` (production)

1. Reads version from `debian/changelog`
2. Stages to `/opt/kin/modules/kin-drawio/`
3. `postinst` copies app to `/usr/lib/kin/repository/Applications/Graphics/drawio/`
4. Output: `dist/kin-drawio_<version>_<arch>.deb`
5. Depends: `kin (>= 2.0)`
