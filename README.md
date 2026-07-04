# Draw.io for Kin

Draw.io for Kin brings the diagrams.net editor into the Kin Workspace as a
native repository application. It lets Kin users create flowcharts, system
maps, architecture sketches, UI plans, network diagrams, and other structured
visual documents without leaving the Kin desktop, webapp shell, or filesystem.

## Screenshot

Paste a screenshot here once the app is running in Kin:

<!--
Suggested GitHub image block:

<p align="center">
  <img src="docs/screenshot.png" alt="Draw.io running inside the Kin Workspace" width="900">
</p>
-->

> Screenshot placeholder: draw.io running in a Kin window, with Kin's titlebar,
> file menus, and a diagram open from `Home:`.

## Why this belongs in Kin

Kin is a personal computing environment, not just a launcher for web apps. It
has its own workspace, application model, windows, menus, shell, volumes, and
file APIs. A diagramming tool makes sense there because diagrams are working
documents: they are used to explain systems, plan interfaces, model networks,
and capture decisions while the rest of the work is happening.

This app fits Kin's design in a few practical ways:

- **Documents stay in Kin** - diagrams are opened from and saved back to Kin
  paths such as `Home:Documents/diagram.drawio`, not a third-party cloud drive.
- **It runs as a repository app** - draw.io appears in Kin's application model
  under `System:Applications/Graphics/`, launches in a managed workspace
  window, and participates in the same window lifecycle as other Kin apps.
- **It respects the workspace** - the editor is contained inside a Kin window
  and uses Kin menus for New, Open, Save, Save As, and export actions.
- **It works with Kin's file philosophy** - Kin exposes `Home:`, `System:`,
  `Shared:`, custom disks, Dormant drives, and FUSE access, so diagrams can live
  alongside the rest of a user's project files and shared material.
- **It keeps the user in control** - the draw.io webapp is served locally by
  Kin, cloud sync is disabled, and file IO goes through Kin's same-origin APIs.

The result is not "a website in a frame" as the product. The product is draw.io
adapted to Kin's runtime: local serving, Kin file dialogs, autosave, drag and
drop from the workspace, and export into Kin volumes.

## What is integrated

- Local draw.io / diagrams.net webapp bundle served from the Kin repository
- JSON embed protocol bridge between draw.io and the Kin wrapper
- Open and save for `.drawio`, `.dio`, `.xml`, and supported imported diagram
  formats
- Export to PNG and SVG
- Debounced autosave back to the current Kin path
- Chunked upload path for larger files
- Workspace drag-and-drop handling for supported diagram files
- Kin theme and language hints passed into draw.io where supported

## Repository layout

```text
kin-drawio/
|-- drawio/                                      # Upstream draw.io source as a submodule
|-- repository/Applications/Graphics/drawio/     # Kin repository app package
|-- specs/                                       # Architecture and protocol notes
|-- debian/                                      # Debian package metadata
|-- build-app.sh                                 # Build/install into a local Kin build
`-- make-debian.sh                               # Build a .deb package
```

## Build

```bash
./build-app.sh
./make-debian.sh
```

See [specs/README.md](specs/README.md) and
[specs/kin-drawio-architecture.md](specs/kin-drawio-architecture.md) for the
technical bridge, message flow, file API usage, and packaging details.
