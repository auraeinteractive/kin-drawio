import * as KinUI from '../kin_ui/kin-ui.js';
import {
    kinWorkspaceOpenFileDialog,
    kinWorkspaceAlert
} from '../kin_ui/workspace-dialogs.js';

const ORIGIN = window.location.origin;
const DRAWIO_WEBAPP_PATH = '/repository/Applications/Graphics/drawio/drawio-webapp';
const UPLOAD_THRESHOLD = 20 * 1024 * 1024;
const DEFAULT_WINDOW_TITLE = 'draw.io';
const DOCUMENT_WINDOW_TITLE_PREFIX = 'DrawIO';

const DRAWIO_DIALOG_EXTS = [
    'drawio', 'dio', 'xml', 'vsdx', 'vdx', 'png', 'svg'
];

const BLANK_DIAGRAM_XML = '<mxGraphModel dx="1000" dy="700" grid="1" gridSize="10" guides="1" tooltips="1" connect="1" arrows="1" fold="1" page="1" pageScale="1" pageWidth="827" pageHeight="1169" math="0" shadow="0"><root><mxCell id="0"/><mxCell id="1" parent="0"/></root></mxGraphModel>';

const DRAWIO_LANGS = {
    am: true, ar: true, bg: true, bn: true, bs: true, ca: true, cs: true, da: true,
    de: true, el: true, eo: true, es: true, et: true, eu: true, fa: true, fi: true,
    fil: true, fr: true, gl: true, gu: true, he: true, hi: true, hr: true, hu: true,
    i18n: true, id: true, it: true, ja: true, kl: true, kn: true, ko: true, lt: true,
    lv: true, ml: true, mr: true, ms: true, my: true, nl: true, no: true, pl: true,
    pt: true, 'pt-br': true, ro: true, ru: true, si: true, sk: true, sl: true,
    sr: true, sv: true, sw: true, ta: true, te: true, th: true, tr: true, uk: true,
    vi: true, zh: true, 'zh-tw': true
};

function getInstanceId() {
    try {
        return new URL(window.location.href).searchParams.get('kin_app_instance') || '';
    } catch (_e) { return ''; }
}

function getOpenPath() {
    try {
        return new URL(window.location.href).searchParams.get('kin_open_path') || '';
    } catch (_e) { return ''; }
}

function getQueryParam(name) {
    try {
        return new URL(window.location.href).searchParams.get(name) || '';
    } catch (_e) { return ''; }
}

const INSTANCE_ID = getInstanceId();
const INITIAL_PATH = getOpenPath();
let currentKinLanguage = getQueryParam('kin_language');
let currentKinTheme = getQueryParam('kin_theme');
let currentDrawioParams = null;

function postToParent(msg) {
    try {
        if (typeof window !== 'undefined' && parent && parent !== window)
            parent.postMessage(msg, '*');
    } catch (_e) { }
}

function extFromPath(path) {
    const p = String(path || '');
    const base = p.split(/[/:]/).pop() || p;
    const dot = base.lastIndexOf('.');
    return dot >= 0 ? base.slice(dot + 1).toLowerCase() : '';
}

function basenameFromPath(path) {
    const p = String(path || '');
    const base = p.split(/[/:]/).pop() || p;
    return base || 'untitled.drawio';
}

function base64FromBytes(bytes) {
    const chunk = 0x8000;
    let bin = '';
    for (let i = 0; i < bytes.length; i += chunk)
        bin += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
    return btoa(bin);
}

function encodeBytesToBase64(arrayBuffer) {
    return base64FromBytes(new Uint8Array(arrayBuffer));
}

function drawioErrorText(e, fallback) {
    if (e && e.message && String(e.message).trim().length)
        return String(e.message);
    if (typeof e === 'string' && e.trim().length)
        return e.trim();
    return fallback || 'Operation failed';
}

function drawioLanguageFromKin(language) {
    var raw = String(language || '').trim().toLowerCase().replace(/_/g, '-');
    if (!raw) return '';
    if (raw === 'nb' || raw === 'nb-no' || raw === 'nn' || raw === 'nn-no') return 'no';
    if (raw === 'pt-br') return 'pt-br';
    if (raw === 'zh-tw' || raw === 'zh-hant') return 'zh-tw';
    if (raw === 'zh-cn' || raw === 'zh-hans') return 'zh';
    if (raw.indexOf('en') === 0) return 'en';
    if (DRAWIO_LANGS[raw]) return raw;
    var base = raw.split('-')[0];
    return DRAWIO_LANGS[base] ? base : '';
}

function isDarkKinTheme(theme) {
    var raw = String(theme || '').trim().toLowerCase();
    return raw === 'dark'
        || raw === 'dark-glass'
        || raw.indexOf('kin-dark') === 0
        || raw.endsWith('-dark')
        || raw.indexOf('dark') >= 0;
}

function effectiveDrawioParams() {
    return {
        lang: drawioLanguageFromKin(currentKinLanguage),
        dark: isDarkKinTheme(currentKinTheme) ? '1' : '0'
    };
}

function drawioUrl() {
    currentDrawioParams = effectiveDrawioParams();
    var u = new URL(ORIGIN + DRAWIO_WEBAPP_PATH + '/index.html');
    u.searchParams.set('embed', '1');
    u.searchParams.set('proto', 'json');
    u.searchParams.set('local', '1');
    u.searchParams.set('ui', 'sketch');
    u.searchParams.set('dark', currentDrawioParams.dark);
    if (currentDrawioParams.lang)
        u.searchParams.set('lang', currentDrawioParams.lang);
    return u.href;
}

function reloadDrawioIfParamsChanged() {
    if (!bridge || !bridge.iframe) return;
    var next = effectiveDrawioParams();
    if (currentDrawioParams
        && currentDrawioParams.lang === next.lang
        && currentDrawioParams.dark === next.dark)
        return;
    bridge.ready = false;
    bridge.iframe.src = drawioUrl();
}

async function apiReadBytes(path) {
    const kinPath = String(path || '');
    const r = await fetch('/api/file/raw', {
        method: 'POST',
        credentials: 'include',
        headers: { 'content-type': 'application/json; charset=UTF-8' },
        body: JSON.stringify({
            path: kinPath,
            download: true,
            filename: basenameFromPath(kinPath) || undefined
        })
    });
    if (!r.ok) {
        const errBuf = await r.arrayBuffer().catch(() => new ArrayBuffer(0));
        let msg = new TextDecoder().decode(errBuf) || 'Read failed (' + r.status + ')';
        const ct = (r.headers.get('content-type') || '').toLowerCase();
        if (ct.includes('application/json') || String(msg).trimStart().startsWith('{"response"')) {
            try {
                const j = JSON.parse(msg);
                if (j && j.message) msg = String(j.message);
            } catch (_e) { }
        }
        throw new Error(msg);
    }
    const ct = (r.headers.get('content-type') || '').toLowerCase();
    if (ct.includes('application/json')) {
        const errBuf = await r.arrayBuffer();
        let msg = new TextDecoder().decode(errBuf) || 'Read failed';
        try {
            const j = JSON.parse(msg);
            if (j && j.message) msg = String(j.message);
        } catch (_e) { }
        throw new Error(msg);
    }
    const buf = await r.arrayBuffer();
    if (!buf.byteLength) throw new Error('File is empty');
    return buf;
}

async function apiWriteBinary(path, base64) {
    const r = await fetch('/api/file/write_binary', {
        method: 'POST',
        credentials: 'include',
        headers: { 'content-type': 'application/json; charset=UTF-8' },
        body: JSON.stringify({ path, data_base64: base64 })
    });
    const j = await r.json().catch(() => ({}));
    if (j.response !== 'success') throw new Error(j.message || 'Write failed');
}

async function apiUploadBytes(path, bytes) {
    const name = basenameFromPath(path);
    let uploadId = '';
    try {
        const beginResponse = await fetch('/api/file/upload_begin', {
            method: 'POST',
            credentials: 'include',
            headers: { 'content-type': 'application/json; charset=UTF-8' },
            body: JSON.stringify({ path, name, size: bytes.byteLength })
        });
        const beginResult = await beginResponse.json();
        if (!beginResponse.ok || !beginResult || beginResult.response !== 'success' || !beginResult.upload_id)
            throw new Error(beginResult && beginResult.message ? beginResult.message : 'Upload begin failed');
        uploadId = beginResult.upload_id;
        const chunkSize = Math.max(256 * 1024, Math.min(beginResult.chunk_size || (8 * 1024 * 1024), 16 * 1024 * 1024));
        let offset = Number(beginResult.offset || 0);
        const blob = new Blob([bytes]);
        while (offset < bytes.byteLength) {
            const end = Math.min(offset + chunkSize, bytes.byteLength);
            const res = await fetch(
                '/api/file/upload_chunk?upload_id=' + encodeURIComponent(uploadId)
                + '&offset=' + encodeURIComponent(String(offset)),
                {
                    method: 'POST',
                    credentials: 'include',
                    headers: { 'content-type': 'application/octet-stream' },
                    body: blob.slice(offset, end)
                }
            );
            const json = await res.json().catch(() => null);
            if (!res.ok || !json || json.response !== 'success')
                throw new Error(json && json.message ? json.message : 'Chunk upload failed');
            offset = Number(json.offset || end);
        }
        const finishResponse = await fetch('/api/file/upload_finish', {
            method: 'POST',
            credentials: 'include',
            headers: { 'content-type': 'application/json; charset=UTF-8' },
            body: JSON.stringify({ upload_id: uploadId })
        });
        const finishResult = await finishResponse.json();
        if (!finishResponse.ok || !finishResult || finishResult.response !== 'success')
            throw new Error(finishResult && finishResult.message ? finishResult.message : 'Upload commit failed');
        uploadId = '';
    } finally {
        if (uploadId) {
            fetch('/api/file/upload_abort', {
                method: 'POST',
                credentials: 'include',
                headers: { 'content-type': 'application/json; charset=UTF-8' },
                body: JSON.stringify({ upload_id: uploadId })
            }).catch(() => { });
        }
    }
}

async function apiWriteBytes(path, arrayBuffer) {
    const bytes = new Uint8Array(arrayBuffer);
    if (bytes.byteLength >= UPLOAD_THRESHOLD)
        await apiUploadBytes(path, bytes);
    else
        await apiWriteBinary(path, base64FromBytes(bytes));
}

let bridge = null;
let currentPath = '';
let currentXml = '';
let saveDebounceTimer = null;

function workspaceRequestId() {
    return 'drawio-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2);
}

function windowTitleForPath(path) {
    var p = String(path || '');
    return p ? DOCUMENT_WINDOW_TITLE_PREFIX + ': ' + basenameFromPath(p) : DEFAULT_WINDOW_TITLE;
}

function setWorkspaceTitle(title) {
    if (!INSTANCE_ID) return;
    postToParent({
        kinWorkspace: true,
        version: 2,
        kinApiRequest: true,
        action: 'setTitle',
        requestId: workspaceRequestId(),
        instanceId: INSTANCE_ID,
        title: String(title || DEFAULT_WINDOW_TITLE)
    });
}

function setCurrentPath(path) {
    currentPath = String(path || '');
    setWorkspaceTitle(windowTitleForPath(currentPath));
}

class DrawioBridge {
    constructor(iframe) {
        this.iframe = iframe;
        this.ready = false;
        this._pendingExport = null;
    }

    get dw() {
        return this.iframe && this.iframe.contentWindow;
    }

    handleMessage(evt) {
        if (!evt) return;
        var data = evt.data;
        if (typeof data === 'string') {
            try { data = JSON.parse(data); } catch (e) { return; }
        }
        if (typeof data !== 'object' || data === null) return;
        if (evt.source !== this.iframe.contentWindow) return;

        if (data.event === 'init') {
            this.ready = true;
            if (currentXml) {
                this.loadXml(currentXml);
            }
            return;
        }

        if (data.event === 'autosave' && typeof data.xml === 'string') {
            currentXml = data.xml;
            if (currentPath)
                this._debouncedSave();
            return;
        }

        if (data.event === 'export' && (typeof data.data === 'string' || typeof data.xml === 'string')) {
            if (this._pendingExport) {
                this._pendingExport.resolve(data);
                this._pendingExport = null;
            }
            return;
        }
    }

    _debouncedSave() {
        if (saveDebounceTimer) clearTimeout(saveDebounceTimer);
        saveDebounceTimer = setTimeout(() => {
            saveDebounceTimer = null;
            this._writeCurrentXml().catch(function (e) {
                console.error('drawio: autosave failed', e);
            });
        }, 500);
    }

    async _writeCurrentXml() {
        if (!currentPath || !currentXml) return;
        var encoder = new TextEncoder();
        var buf = encoder.encode(currentXml).buffer;
        await apiWriteBytes(currentPath, buf);
    }

    sendAction(action) {
        var w = this.dw;
        if (!w) return Promise.reject(new Error('Draw.io not loaded'));
        w.postMessage(JSON.stringify(action), '*');
    }

    loadXml(xml) {
        currentXml = xml;
        this.sendAction({ action: 'load', xml: xml, autosave: 1 });
    }

    requestExport(format) {
        return new Promise(function (resolve, reject) {
            var timeout = setTimeout(function () {
                if (bridge._pendingExport) {
                    bridge._pendingExport = null;
                    reject(new Error('Export timed out'));
                }
            }, 60000);
            bridge._pendingExport = {
                resolve: function (resp) {
                    clearTimeout(timeout);
                    resolve(resp);
                },
                reject: function (err) {
                    clearTimeout(timeout);
                    reject(err);
                }
            };
            bridge.sendAction({ action: 'export', format: format });
        });
    }

    setStatus(message) {
        this.sendAction({ action: 'status', message: String(message) });
    }
}

async function openFileAtPath(path) {
    var buf = await apiReadBytes(path);
    var decoder = new TextDecoder();
    var xml = decoder.decode(buf);
    bridge.loadXml(xml);
    setCurrentPath(path);
}

function loadBlankDiagram() {
    setCurrentPath('');
    currentXml = BLANK_DIAGRAM_XML;
    if (bridge && bridge.ready) {
        bridge.loadXml(BLANK_DIAGRAM_XML);
    } else {
        var _retries = 0;
        var _timer = setInterval(function () {
            _retries++;
            if (bridge && bridge.ready) {
                bridge.loadXml(BLANK_DIAGRAM_XML);
                clearInterval(_timer);
            } else if (_retries > 75) {
                clearInterval(_timer);
                console.warn('drawio: timed out waiting for bridge init');
            }
        }, 200);
    }
}

async function openFileDialog() {
    var out = await kinWorkspaceOpenFileDialog({
        mode: 'load',
        preferredExtensions: DRAWIO_DIALOG_EXTS
    });
    var p = out.path || (Array.isArray(out.paths) ? out.paths[0] : '');
    if (!p) return;
    await openFileAtPath(p);
}

async function saveCurrent(path) {
    var resp = await bridge.requestExport('xml');
    currentXml = exportedXmlFromResponse(resp);
    var encoder = new TextEncoder();
    var buf = encoder.encode(currentXml).buffer;
    await apiWriteBytes(path, buf);
    setCurrentPath(path);
}

function exportedXmlFromResponse(resp) {
    var xml = resp && typeof resp.xml === 'string' ? resp.xml
        : resp && typeof resp.data === 'string' ? resp.data
            : '';
    if (!xml)
        throw new Error('Draw.io did not return diagram XML');
    return xml;
}

async function saveFile() {
    if (!currentPath)
        return saveAsFile();
    await saveCurrent(currentPath);
}

async function saveAsFile() {
    var suggested = currentPath ? basenameFromPath(currentPath) : 'untitled.drawio';
    var out = await kinWorkspaceOpenFileDialog({
        mode: 'save',
        defaultFilename: suggested,
        preferredExtensions: DRAWIO_DIALOG_EXTS
    });
    var p = out.path;
    if (!p) return;
    await saveCurrent(p);
}

async function exportDiagram(format, ext) {
    var suggested = currentPath
        ? basenameFromPath(currentPath).replace(/\.[^.]+$/, '.' + ext)
        : 'diagram.' + ext;
    var out = await kinWorkspaceOpenFileDialog({
        mode: 'save',
        defaultFilename: suggested,
        preferredExtensions: [ext]
    });
    var p = out.path;
    if (!p) return;
    var resp = await bridge.requestExport(format);
    var dataUri = resp.data;
    var buf;
    if (format === 'xml') {
        var encoder = new TextEncoder();
        buf = encoder.encode(dataUri).buffer;
    } else {
        buf = dataUriToBytes(dataUri);
    }
    await apiWriteBytes(p, buf);
}

function dataUriToBytes(dataUri) {
    var match = dataUri.match(/^data:[^;]+;base64,(.+)$/);
    if (!match) throw new Error('Invalid data URI');
    var binary = atob(match[1]);
    var bytes = new Uint8Array(binary.length);
    for (var i = 0; i < binary.length; i++)
        bytes[i] = binary.charCodeAt(i);
    return bytes.buffer;
}

async function handleMenuCommand(cmd) {
    try {
        if (cmd === 'file.new') {
            if (!bridge) {
                console.warn('drawio: cannot create new diagram, bridge not ready');
                return;
            }
            loadBlankDiagram();
        } else if (cmd === 'file.open' || cmd === 'file.load')
            await openFileDialog();
        else if (cmd === 'file.save')
            await saveFile();
        else if (cmd === 'file.saveAs')
            await saveAsFile();
        else if (cmd === 'file.exportPng')
            await exportDiagram('png', 'png');
        else if (cmd === 'file.exportSvg')
            await exportDiagram('svg', 'svg');
        else if (cmd === 'file.quit' || cmd === 'file.close')
            postToParent({ kinRepositoryCloseSelf: true });
    } catch (e) {
        if (e && e.message === 'cancel') return;
        await kinWorkspaceAlert(drawioErrorText(e, 'Operation failed'), { title: 'draw.io' });
    }
}

function registerMenus() {
    if (!INSTANCE_ID) return;
    postToParent({
        kinAppRegisterMenus: true,
        instanceId: INSTANCE_ID,
        menus: {
            File: [
                { name: 'New', command: 'file.new' },
                { name: 'Open…', command: 'file.open' },
                { name: 'Save', command: 'file.save' },
                { name: 'Save As…', command: 'file.saveAs' },
                { separator: true },
                { name: 'Export as PNG…', command: 'file.exportPng' },
                { name: 'Export as SVG…', command: 'file.exportSvg' },
                { separator: true },
                { name: 'Quit', command: 'file.quit' }
            ]
        }
    });
}

function onDrawioMessage(evt) {
    if (bridge) bridge.handleMessage(evt);
}

function onWorkspaceMessage(evt) {
    if (!evt.data) return;
    if (evt.data.kinMenuCommand === true) {
        void handleMenuCommand(evt.data.command);
        return;
    }
    if (evt.origin !== ORIGIN) return;
    if (evt.data.kinRepositoryTheme === true) {
        currentKinTheme = String(evt.data.themeId || '');
        reloadDrawioIfParamsChanged();
        return;
    }
    if (evt.data.kinLanguageChanged === true) {
        currentKinLanguage = String(evt.data.languagePreference || evt.data.language || '');
        reloadDrawioIfParamsChanged();
        return;
    }
    if (dropTarget)
        dropTarget.handleWorkspaceMessage(evt.data);
}

function isLikelyKinPath(path) {
    return typeof path === 'string' && /^[A-Za-z][A-Za-z0-9_ -]*:/.test(path.trim());
}

function transferTypes(dataTransfer) {
    try {
        return Array.from(dataTransfer && dataTransfer.types || []);
    } catch (_e) {
        return [];
    }
}

function extractDroppedKinPaths(dataTransfer) {
    var paths = [];
    try {
        var rawItems = dataTransfer && dataTransfer.getData('application/x-kin-items');
        if (rawItems) {
            var parsed = JSON.parse(rawItems);
            if (Array.isArray(parsed)) {
                for (var i = 0; i < parsed.length; i++) {
                    var row = parsed[i];
                    if (typeof row === 'string' && isLikelyKinPath(row))
                        paths.push(row.trim());
                    else if (row && row.path != null) {
                        var kind = row.kind != null ? String(row.kind).toLowerCase() : '';
                        if (kind === 'folder' || kind === 'disk' || kind === 'volume') continue;
                        var p = String(row.path).trim();
                        if (isLikelyKinPath(p)) paths.push(p);
                    }
                }
            }
        }
    } catch (_e) { }
    if (paths.length === 0) {
        try {
            var rawJson = dataTransfer && dataTransfer.getData('application/x-kin-paths');
            if (rawJson) {
                var parsed = JSON.parse(rawJson);
                if (Array.isArray(parsed)) {
                    for (var i = 0; i < parsed.length; i++) {
                        if (isLikelyKinPath(parsed[i]))
                            paths.push(String(parsed[i]).trim());
                    }
                }
            }
        } catch (_e) { }
    }
    if (paths.length === 0) {
        try {
            var rawText = dataTransfer && dataTransfer.getData('text/plain') || '';
            var lines = rawText.split(/\r?\n/);
            for (var i = 0; i < lines.length; i++) {
                var line = lines[i].trim();
                if (isLikelyKinPath(line)) paths.push(line);
            }
        } catch (_e) { }
    }
    var unique = [];
    var seen = {};
    for (var i = 0; i < paths.length; i++) {
        if (!seen[paths[i]]) {
            seen[paths[i]] = true;
            unique.push(paths[i]);
        }
    }
    return unique;
}

function supportedDropPaths(paths) {
    return (Array.isArray(paths) ? paths : [])
        .map(function (p) { return String(p || '').trim(); })
        .filter(function (p) { return p.length && DRAWIO_DIALOG_EXTS.indexOf(extFromPath(p)) >= 0; });
}

async function openPathsAtPaths(paths) {
    var supported = supportedDropPaths(paths);
    if (!supported.length) {
        await kinWorkspaceAlert('Drop contains no files draw.io can open.', { title: 'draw.io' });
        return;
    }
    if (!bridge || !bridge.ready) {
        await kinWorkspaceAlert('draw.io is still loading.', { title: 'draw.io' });
        return;
    }
    var lastError = null;
    for (var i = 0; i < supported.length; i++) {
        try {
            await openFileAtPath(supported[i]);
        } catch (e) {
            lastError = e;
        }
    }
    if (lastError && supported.length === 1) {
        await kinWorkspaceAlert(drawioErrorText(lastError, 'Could not open file'), { title: 'draw.io' });
    }
}

var dropTarget = null;

function installKinDropTarget(container) {
    var overlay = document.createElement('div');
    overlay.className = 'kin-drawio-drop-overlay';
    overlay.hidden = true;
    overlay.innerHTML = '<div class="kin-drawio-drop-overlay__label">Drop to open in draw.io</div>';
    Object.assign(overlay.style, {
        position: 'absolute',
        inset: '0',
        zIndex: '20',
        display: 'none',
        alignItems: 'center',
        justifyContent: 'center',
        background: 'rgba(12, 18, 28, 0.72)',
        border: '2px dashed rgba(245, 211, 107, 0.88)',
        boxSizing: 'border-box',
        pointerEvents: 'auto'
    });
    var label = overlay.firstElementChild;
    if (label) {
        Object.assign(label.style, {
            padding: '12px 18px',
            borderRadius: '8px',
            background: 'rgba(0, 0, 0, 0.55)',
            color: '#f5f5f5',
            font: '600 14px/1.3 system-ui, sans-serif',
            pointerEvents: 'none'
        });
    }

    var dragDepth = 0;
    var hintPaths = null;

    function matchesInstance(data) {
        var iid = data && data.instanceId != null ? String(data.instanceId) : '';
        return !iid.length || iid === INSTANCE_ID;
    }

    function isExternalKinDrag(e) {
        var types = transferTypes(e.dataTransfer);
        return types.indexOf('application/x-kin-paths') >= 0
            || types.indexOf('application/x-kin-items') >= 0
            || types.indexOf('text/plain') >= 0;
    }

    function setVisible(visible) {
        overlay.hidden = !visible;
        overlay.style.display = visible ? 'flex' : 'none';
    }

    function showHint(paths) {
        hintPaths = Array.isArray(paths) ? paths.slice() : null;
        setVisible(true);
    }

    function hide() {
        hintPaths = null;
        dragDepth = 0;
        setVisible(false);
    }

    function doDrop(e) {
        var paths = extractDroppedKinPaths(e.dataTransfer);
        var usePaths = paths.length ? paths : (hintPaths || []);
        e.preventDefault();
        e.stopPropagation();
        hide();
        if (!usePaths.length) return;
        void openPathsAtPaths(usePaths);
    }

    overlay.addEventListener('dragenter', function (e) {
        if (!isExternalKinDrag(e) && !hintPaths) return;
        e.preventDefault();
        dragDepth += 1;
        setVisible(true);
    });
    overlay.addEventListener('dragover', function (e) {
        if (!isExternalKinDrag(e) && !hintPaths) return;
        e.preventDefault();
        if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy';
        setVisible(true);
    });
    overlay.addEventListener('dragleave', function (e) {
        if (e.relatedTarget && overlay.contains(e.relatedTarget)) return;
        dragDepth = Math.max(0, dragDepth - 1);
        if (dragDepth === 0 && !hintPaths) setVisible(false);
    });
    overlay.addEventListener('drop', doDrop);

    container.addEventListener('dragenter', function (e) {
        if (!container.contains(e.target) && e.target !== container) return;
        if (!isExternalKinDrag(e) && !hintPaths) return;
        e.preventDefault();
        dragDepth += 1;
        setVisible(true);
    }, true);
    container.addEventListener('dragover', function (e) {
        if (!container.contains(e.target) && e.target !== container) return;
        if (!isExternalKinDrag(e) && !hintPaths) return;
        e.preventDefault();
        if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy';
        setVisible(true);
    }, true);
    container.addEventListener('dragleave', function (e) {
        if (!container.contains(e.target) && e.target !== container) return;
        if (e.relatedTarget && container.contains(e.relatedTarget)) return;
        dragDepth = Math.max(0, dragDepth - 1);
        if (dragDepth === 0 && !hintPaths) setVisible(false);
    }, true);
    container.addEventListener('drop', doDrop, true);

    container.appendChild(overlay);

    return {
        handleWorkspaceMessage: function (data) {
            if (!data || typeof data !== 'object') return;
            if (data.kinDragSessionHint === true && matchesInstance(data)) {
                var paths = Array.isArray(data.paths) ? data.paths.slice() : [];
                if (supportedDropPaths(paths).length) showHint(paths);
                else hide();
                return;
            }
            if (data.kinAppDropPaths === true && matchesInstance(data)) {
                var paths = Array.isArray(data.paths) ? data.paths.slice() : [];
                hide();
                void openPathsAtPaths(paths);
                return;
            }
            if (data.kinDragEnd === true && matchesInstance(data))
                hide();
        }
    };
}

async function main() {
    var host = document.getElementById('host');
    if (!host) {
        document.body.replaceChildren();
        host = document.createElement('div');
        host.id = 'host';
        document.body.appendChild(host);
    }

    var res = await fetch(new URL('./ui.json', import.meta.url), { cache: 'no-store' });
    var spec = await res.json();
    var ui = await (KinUI.createAppAsync || KinUI.createApp)({ root: host, spec: spec });

    var container = ui.getById('iframe-host');
    if (!container) return;

    container.style.position = 'relative';
    container.style.height = '100vh';
    container.style.width = '100%';

    var iframe = document.createElement('iframe');
    iframe.src = drawioUrl();
    iframe.style.width = '100%';
    iframe.style.height = '100%';
    iframe.style.border = 'none';
    iframe.style.position = 'absolute';
    iframe.style.top = '0';
    iframe.style.left = '0';
    container.appendChild(iframe);

    dropTarget = installKinDropTarget(container);

    bridge = new DrawioBridge(iframe);

    window.addEventListener('message', onDrawioMessage);
    window.addEventListener('message', onWorkspaceMessage);

    registerMenus();
    setWorkspaceTitle(windowTitleForPath(currentPath));

    await new Promise(function (resolve) {
        var loaded = false;

        function onInit(evt) {
            if (!bridge || !evt) return;
            var data = evt.data;
            if (typeof data === 'string') {
                try { data = JSON.parse(data); } catch (e) { return; }
            }
            if (typeof data !== 'object' || data === null) return;
            if (evt.source !== bridge.iframe.contentWindow) return;
            if (data.event === 'init') {
                loaded = true;
                window.removeEventListener('message', onInit);
                resolve();
            }
        }

        window.addEventListener('message', onInit);

        iframe.addEventListener('load', function () {
            setTimeout(function () {
                if (loaded) return;
                window.removeEventListener('message', onInit);
                resolve();
            }, 15000);
        }, { once: true });
    });

    if (INITIAL_PATH && DRAWIO_DIALOG_EXTS.indexOf(extFromPath(INITIAL_PATH)) >= 0) {
        try {
            await openFileAtPath(INITIAL_PATH);
        } catch (e) {
            if (!currentXml)
                loadBlankDiagram();
            await kinWorkspaceAlert(drawioErrorText(e, 'Could not open file'), { title: 'draw.io' });
        }
    } else if (!currentXml) {
        loadBlankDiagram();
    }
}

main().catch(function (e) {
    console.error(e);
});
