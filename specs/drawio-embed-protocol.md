# Draw.io Embed Protocol Reference

This document describes the draw.io JSON postMessage protocol used by Kin Draw.io. Draw.io exposes this protocol when loaded with `?embed=1&proto=json&local=1&ui=sketch`.

## Activation

The embed mode is activated by URL parameters on the draw.io page:

```
index.html?embed=1&proto=json&local=1&ui=sketch
```

| Parameter | Value | Effect |
|-----------|-------|--------|
| `embed` | `1` | Enables embed mode; installs postMessage handler in EditorUi |
| `proto` | `json` | Uses structured JSON messages instead of raw XML strings |
| `local` | `1` | Disables all cloud storage integrations (Drive, Dropbox, GitHub, etc.) |
| `ui` | `sketch` | Uses the sketch/clean UI theme |
| `sync` | `manual` | Disables automatic cloud sync (set via PreConfig.js) |

## Message Handling

Messages are sent via `window.postMessage()`. Draw.io validates the message source against `window.parent` (the embedding window). Since Kin Draw.io runs in the parent frame of the draw.io iframe, this check passes automatically.

## Protocol: Host → Draw.io (Actions)

### `load`

Load a diagram into the editor.

```json
{
  "action": "load",
  "xml": "<mxGraphModel>...</mxGraphModel>",
  "autosave": false
}
```

- `xml`: The complete diagram XML (mxGraphModel format)
- `autosave`: When false, the loaded diagram is not considered dirty

Response: `{event:"load", xml:"...", message:"..."}`

### `export`

Export the current diagram in the requested format.

```json
{
  "action": "export",
  "format": "xml"
}
```

- `format`: `"xml"`, `"png"`, `"svg"`, `"pdf"`

Response: `{event:"export", data:"...", format:"xml", xml:"..."}`
- For `format:"xml"`: `xml` is the raw XML string
- For `format:"png"`/`"svg"`: `data` is a base64 data URI (`data:image/png;base64,...`)

### `status`

Update the status bar text.

```json
{
  "action": "status",
  "message": "Saving..."
}
```

No response expected.

### `template`

Open the template chooser dialog.

```json
{
  "action": "template"
}
```

Response: `{event:"template", xml:"...", title:"..."}`

### `prompt`

Show a prompt dialog.

```json
{
  "action": "prompt",
  "title": "...",
  "message": "...",
  "ok": "...",
  "cancel": "...",
  "defaultValue": "..."
}
```

Response: `{event:"prompt", value:"...", message:"..."}` (or `{event:"prompt-cancel"}`)

### `snapshot`

Request a diagram snapshot (export without triggering save).

```json
{
  "action": "snapshot",
  "format": "png",
  "xml": "..."
}
```

Response: `{event:"export", data:"...", format:"png", xml:"..."}`

### `configure`

Switch to configure mode.

```json
{
  "action": "configure"
}
```

Response: `{event:"configure"}`

### `merge`

Merge XML into the current document.

```json
{
  "action": "merge",
  "xml": "..."
}
```

Response: `{event:"merge", ...}`

### `dialog`

Show a custom dialog.

```json
{
  "action": "dialog",
  "title": "...",
  "message": "...",
  "button": "..."
}
```

### `textContent`

Get text content of the diagram.

```json
{
  "action": "textContent"
}
```

Response: `{event:"textContent", data:"..."}`

## Protocol: Draw.io → Host (Events)

### `init`

Sent when draw.io has finished initializing and is ready to receive actions.

```json
{
  "event": "init"
}
```

### `autosave`

Sent when the diagram changes. Contains the full current diagram state.

```json
{
  "event": "autosave",
  "xml": "<mxGraphModel>...</mxGraphModel>",
  "patch": "...",
  "checksum": "...",
  "title": "...",
  "modified": true
}
```

- `xml`: Full current diagram XML (suitable for writing to a `.drawio` file)
- `patch`: Incremental diff patch (for real-time sync)
- `checksum`: Integrity checksum

### `export`

Response to an `export` action.

```json
{
  "event": "export",
  "data": "...",
  "format": "xml",
  "xml": "..."
}
```

### `load`

Sent after a diagram has been loaded.

```json
{
  "event": "load",
  "xml": "...",
  "message": "..."
}
```

### `exit`

Sent when the user clicks the exit button in embed mode.

```json
{
  "event": "exit",
  "exit": true,
  "modified": false
}
```

### `resize`

Sent when the diagram container resizes.

```json
{
  "event": "resize",
  "rect": { "x": 0, "y": 0, "width": 800, "height": 600 },
  "fullscreen": false
}
```

### `configure`

Sent when entering configure mode.

```json
{
  "event": "configure"
}
```

### `openLink`

Sent when the user opens a hyperlink on a shape.

```json
{
  "event": "openLink",
  "href": "https://...",
  "target": "_blank"
}
```

## File Format: .drawio

The native draw.io format is XML with an `<mxGraphModel>` root element:

```xml
<mxGraphModel>
  <root>
    <mxCell id="0" />
    <mxCell id="1" parent="0" />
    <mxCell id="2" value="Hello" style="rounded=1;whiteSpace=wrap;html=1;" vertex="1" parent="1">
      <mxGeometry x="120" y="80" width="120" height="60" as="geometry" />
    </mxCell>
  </root>
</mxGraphModel>
```

The file is typically saved with a `.drawio` extension. The XML content is written directly without wrapping or encoding. Mult-page diagrams include multiple `<mxCell>` groups within the same `<root>` element.

## Security

- Draw.io validates that message sources match `window.parent`
- No origin validation is performed on outgoing messages (uses `'*'` as target)
- The Kin bridge validates that messages come from the draw.io iframe (`evt.source === iframe.contentWindow`)
- Cloud storage integrations are disabled via `local=1` URL parameter

## References

- [draw.io embed documentation](https://www.drawio.com/doc/faq/embed-mode)
- [draw.io URL parameters](https://www.drawio.com/doc/faq/supported-url-parameters)
- [Kin Draw.io Architecture](./kin-drawio-architecture.md)
