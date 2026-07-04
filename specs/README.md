# Kin Draw.io Specs

This directory is the working specification set for Kin Draw.io, the draw.io diagramming app integrated into Kin OS. Agents should treat these files as the source of truth before changing the architecture, bridge protocol, save/open behavior, or packaging.

## Specs

- [Kin Draw.io Architecture](./kin-drawio-architecture.md)
- [Draw.io Embed Protocol](./drawio-embed-protocol.md)

## Current Scope

Kin Draw.io wraps the draw.io (diagrams.net) diagramming editor as a Kin workspace application. It serves the draw.io webapp locally from the Kin HTTP server and communicates via the draw.io JSON embed postMessage protocol. Files are read/written through Kin's filesystem API endpoints (`/api/file/*`).

Key design decisions:
- **Local serving** — draw.io webapp is copied alongside the app and served by Kin's HTTP server; no external dependency on `app.diagrams.net`.
- **Sketch UI** — draw.io runs in `ui=sketch` mode for a cleaner embedded appearance.
- **JSON protocol** — uses `embed=1&proto=json` for structured postMessage communication.
- **Autosave via debounce** — draw.io fires `autosave` events on every change; the bridge debounces writes (500ms) to avoid excessive Kin API calls.
- **Chunked upload** — files larger than 20 MB use the same chunked upload protocol as Photopea (`upload_begin`/`upload_chunk`/`upload_finish`).

## Supported Formats

| Extension | Open | Save | Notes |
|-----------|------|------|-------|
| `.drawio` | yes | yes | Native XML format, raw file content is the diagram XML |
| `.dio` | yes | yes | Legacy draw.io alias |
| `.xml` | yes | yes | Generic mxGraphModel XML |
| `.vsdx` | yes | no | Visio import (handled by draw.io client-side) |
| `.vdx` | yes | no | Visio 2003-2010 import |
| `.png` | yes | yes | PNG with embedded drawio XML metadata |
| `.svg` | no | yes | Export-only via draw.io's `export` action |
| `.pdf` | no | yes* | Export requires draw.io server-side converter |

## Non-Goals

- Do not reintroduce Java servlet backend (WAR deployment, proxy, export servlets).
- Do not add cloud storage integrations (Google Drive, Dropbox, GitHub, etc.).
- Do not modify the upstream draw.io source files in `drawio/`.
- Do not add standalone static dev servers; draw.io is served by Kin's HTTP service.

## Build Commands

```bash
./build-app.sh                         # Build + install to dev Kin build
./make-debian.sh                       # Build .deb package
```
