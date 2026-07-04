#!/bin/bash
# Build kin-drawio_<version>_<arch>.deb into dist/
# Installs draw.io diagramming app for Kin OS.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")" && pwd)"

if ! command -v fakeroot >/dev/null 2>&1; then
	echo "install fakeroot: sudo apt install fakeroot" >&2
	exit 1
fi
if ! command -v dpkg-deb >/dev/null 2>&1; then
	echo "install dpkg-deb (dpkg package)" >&2
	exit 1
fi

if [[ -f "$ROOT/debian/changelog" ]]; then
    VERSION="$(head -1 "$ROOT/debian/changelog" | sed -n 's/.*(\([^)]*\)).*/\1/p')"
fi
if [[ -z "${VERSION:-}" ]]; then
    VERSION="0.0.0-1"
fi

if command -v dpkg-architecture >/dev/null 2>&1; then
	ARCH="$(dpkg-architecture -qDEB_HOST_ARCH)"
else
	ARCH="$(uname -m)"
	case "$ARCH" in
	x86_64) ARCH=amd64 ;;
	aarch64) ARCH=arm64 ;;
	esac
fi

STAGE="$(mktemp -d "${TMPDIR:-/tmp}/kin-drawio-deb.XXXXXX")"
cleanup() {
	rm -rf "$STAGE"
}
trap cleanup EXIT

MODULE_DIR="$STAGE/opt/kin/modules/kin-drawio"
mkdir -p "$MODULE_DIR"

# Copy repository app
mkdir -p "$MODULE_DIR/repository"
rsync -a "$ROOT/repository/" "$MODULE_DIR/repository/"

mkdir -p "$STAGE/DEBIAN"

cat >"$STAGE/DEBIAN/postinst" <<'POSTINST'
#!/bin/bash
set -e

case "$1" in
    configure) ;;
    abort-upgrade|abort-deconfigure|abort-remove) exit 0 ;;
    *) exit 0 ;;
esac

mkdir -p /opt/kin/modules
chown kin:kin /opt/kin/modules 2>/dev/null || true

# Copy Kin app into the runtime repository
if [ -d /opt/kin/modules/kin-drawio/repository/Applications ]; then
    mkdir -p /usr/lib/kin/repository/Applications
    cp -a /opt/kin/modules/kin-drawio/repository/Applications/. /usr/lib/kin/repository/Applications/
    rm -rf /usr/lib/kin/repository/Applications/Graphic/drawio 2>/dev/null || true
    rmdir /usr/lib/kin/repository/Applications/Graphic 2>/dev/null || true
    rm -rf /usr/lib/kin/drawio 2>/dev/null || true
fi

echo "kin-drawio: installed draw.io diagramming app"
POSTINST
chmod 755 "$STAGE/DEBIAN/postinst"

cat >"$STAGE/DEBIAN/prerm" <<'PRERM'
#!/bin/bash
set -e

if [ "$1" = remove ] || [ "$1" = deconfigure ]; then
    rm -rf /usr/lib/kin/repository/Applications/Graphics/drawio 2>/dev/null || true
    rm -rf /usr/lib/kin/repository/Applications/Graphic/drawio 2>/dev/null || true
    rm -rf /usr/lib/kin/drawio 2>/dev/null || true
fi
exit 0
PRERM
chmod 755 "$STAGE/DEBIAN/prerm"

SIZE="$(du -sk "$MODULE_DIR" 2>/dev/null | cut -f1)"
SIZE="${SIZE:-0}"

cat >"$STAGE/DEBIAN/control" <<EOF
Package: kin-drawio
Version: $VERSION
Section: misc
Priority: optional
Architecture: $ARCH
Maintainer: Kin <packages@os-kin.com>
Installed-Size: $SIZE
Depends: kin (>= 2.0)
Description: draw.io diagramming app for Kin OS
 Browser-based diagramming with direct Kin filesystem access.
 Installs to /opt/kin/modules/kin-drawio/ and copies the draw.io
 workspace app into /usr/lib/kin/repository/Applications/Graphics/drawio/.
 .
 Supports .drawio, .vsdx, .vdx, .xml, .png formats with export
 to PNG and SVG via the draw.io JSON embed protocol.
EOF

mkdir -p "$ROOT/dist"
OUT="$ROOT/dist/kin-drawio_${VERSION}_${ARCH}.deb"
fakeroot dpkg-deb --root-owner-group --build "$STAGE" "$OUT"
echo "Built $OUT"
