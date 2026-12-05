#!/bin/bash
# Builds the standalone apps (nothing to install for the people who use them):
#   dist/Photo-Booth-Mac-AppleSilicon.zip   dist/Photo-Booth-Mac-Intel.zip   dist/Photo-Booth-Windows.zip
# Run on a Mac:  bash tools/package.sh [all|mac-arm|windows|mac-intel]
# Needs: curl, python3 + Pillow (for the icon), and internet (it downloads the official Node.js build and checks its SHA-256).
set -euo pipefail
cd "$(dirname "$0")/.."
ROOT="$PWD"; DIST="$ROOT/dist"; WORK="$DIST/work"; NODE_VERSION="${NODE_VERSION:-24.14.0}"
mkdir -p "$DIST" "$WORK"

fetch_node() {            # $1 = darwin-arm64 | darwin-x64 | win-x64  ->  $WORK/node-$1/node(.exe)
  local plat="$1" out="$WORK/node-$1" ext="tar.gz" base="https://nodejs.org/dist/v$NODE_VERSION"
  [ "$plat" = "win-x64" ] && ext="zip"
  local file="node-v$NODE_VERSION-$plat.$ext"
  rm -rf "$out"; mkdir -p "$out"; cd "$out"
  curl -fsS -O "$base/SHASUMS256.txt"; curl -fsS -O "$base/$file"
  grep " $file\$" SHASUMS256.txt > want.txt; shasum -a 256 -c want.txt          # refuse anything that does not match nodejs.org's checksum
  if [ "$ext" = "zip" ]; then unzip -q -j "$file" "node-v$NODE_VERSION-$plat/node.exe"; else tar -xzf "$file" --strip-components=2 "node-v$NODE_VERSION-$plat/bin/node"; fi
  rm -f "$file"; cd "$ROOT"
}

copy_app_files() {        # $1 = destination folder
  mkdir -p "$1"
  rsync -a --exclude='dist' --exclude='cert' --exclude='shared' --exclude='tools' --exclude='frame-tests' --exclude='frame-habib-girgis*.png' --exclude='.git*' --exclude='date-styles.html' --exclude='*.command' --exclude='*.bat' --exclude='README.md' "$ROOT/" "$1/"
}

make_icon() {             # $1 = output .icns
  local set="$WORK/AppIcon.iconset"; rm -rf "$set"; mkdir -p "$set"
  python3 - "$ROOT/logo-jomaa.png" "$WORK/icon-1024.png" <<'PY'
import sys
from PIL import Image, ImageDraw
logo = Image.open(sys.argv[1]).convert("RGBA"); S = 1024
bg = Image.new("RGBA", (S, S), (0, 0, 0, 0)); d = ImageDraw.Draw(bg)
d.rounded_rectangle((60, 60, S - 60, S - 60), radius=210, fill=(255, 255, 255, 255))
logo.thumbnail((int(S * 0.66), int(S * 0.66))); bg.alpha_composite(logo, ((S - logo.width) // 2, (S - logo.height) // 2))
bg.save(sys.argv[2])
PY
  for s in 16 32 64 128 256 512; do sips -z $s $s "$WORK/icon-1024.png" --out "$set/icon_${s}x${s}.png" >/dev/null; sips -z $((s*2)) $((s*2)) "$WORK/icon-1024.png" --out "$set/icon_${s}x${s}@2x.png" >/dev/null; done
  iconutil -c icns "$set" -o "$1"; rm -rf "$set" "$WORK/icon-1024.png"
}

build_mac() {             # $1 = arm | intel
  local arch="$1" plat="darwin-arm64" name="AppleSilicon"
  [ "$arch" = "intel" ] && { plat="darwin-x64"; name="Intel"; }
  echo "== Mac ($name)"
  fetch_node "$plat"
  local app="$WORK/mac-$arch/Photo Booth.app"; rm -rf "$WORK/mac-$arch"
  mkdir -p "$app/Contents/MacOS" "$app/Contents/Resources"
  copy_app_files "$app/Contents/Resources/app"
  mv "$WORK/node-$plat/node" "$app/Contents/Resources/node"; rm -rf "$WORK/node-$plat"
  make_icon "$app/Contents/Resources/AppIcon.icns"
  cat > "$app/Contents/Info.plist" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>CFBundleName</key><string>Photo Booth</string>
  <key>CFBundleDisplayName</key><string>Photo Booth</string>
  <key>CFBundleIdentifier</key><string>app.photobooth.local</string>
  <key>CFBundleExecutable</key><string>PhotoBooth</string>
  <key>CFBundleIconFile</key><string>AppIcon</string>
  <key>CFBundlePackageType</key><string>APPL</string>
  <key>CFBundleShortVersionString</key><string>1.0</string>
  <key>CFBundleVersion</key><string>1</string>
  <key>LSMinimumSystemVersion</key><string>11.0</string>
  <key>NSHighResolutionCapable</key><true/>
</dict></plist>
PLIST
  cat > "$app/Contents/MacOS/PhotoBooth" <<'SH'
#!/bin/bash
# Starts the local server that comes inside this app, and opens the booth in the browser.
HERE="$(cd "$(dirname "$0")/.." && pwd)"
export PB_DATA="$HOME/Library/Application Support/Photo Booth"
export PB_OPEN=1
mkdir -p "$PB_DATA"
exec "$HERE/Resources/node" "$HERE/Resources/app/lan-server.js" >> "$PB_DATA/log.txt" 2>&1
SH
  chmod +x "$app/Contents/MacOS/PhotoBooth" "$app/Contents/Resources/node"
  codesign --force --deep --sign - "$app" >/dev/null 2>&1                      # ad-hoc signature (required to run on Apple Silicon)
  cat > "$WORK/mac-$arch/READ ME FIRST.txt" <<'TXT'
PHOTO BOOTH
1) Drag "Photo Booth" to your Applications folder (or just leave it here).
2) Double-click it. The first time macOS says it cannot verify the app:
   right-click the app > Open > Open   (or System Settings > Privacy & Security > "Open Anyway").
3) Your browser opens the booth. Allow the camera. Quit the app from the Dock (right-click > Quit) to stop it.
If asked "Allow incoming network connections", choose Allow (needed for phones on the Wi-Fi).

ابدأ: اضغط مرتين على Photo Booth. أول مرة اضغط كليك يمين > Open > Open. بيفتح المتصفح لوحده.
TXT
  rm -f "$DIST/Photo-Booth-Mac-$name.zip"
  (cd "$WORK/mac-$arch" && ditto -c -k --sequesterRsrc --keepParent "Photo Booth.app" "$DIST/Photo-Booth-Mac-$name.zip" && zip -q -j "$DIST/Photo-Booth-Mac-$name.zip" "READ ME FIRST.txt")
  rm -rf "$WORK/mac-$arch"
  ls -lh "$DIST/Photo-Booth-Mac-$name.zip"
}

build_windows() {
  echo "== Windows"
  fetch_node win-x64
  local dir="$WORK/win/Photo Booth"; rm -rf "$WORK/win"; mkdir -p "$dir"
  copy_app_files "$dir/app"
  mv "$WORK/node-win-x64/node.exe" "$dir/node.exe"; rm -rf "$WORK/node-win-x64"
  printf '@echo off\r\ncd /d "%%~dp0"\r\ntitle Photo Booth\r\nset PB_DATA=%%~dp0data\r\nset PB_OPEN=1\r\necho.\r\necho  Photo Booth is running. Your browser will open by itself.\r\necho  Close this window to stop it.\r\necho.\r\n"%%~dp0node.exe" "%%~dp0app\\lan-server.js"\r\npause\r\n' > "$dir/Photo Booth.bat"
  printf 'PHOTO BOOTH\r\n1) Double-click "Photo Booth.bat".\r\n2) If Windows says "Windows protected your PC": More info > Run anyway.\r\n3) If asked about the firewall, choose Allow (needed for phones on the Wi-Fi).\r\n4) Your browser opens the booth. Allow the camera. Close the black window to stop.\r\n\r\nابدأ: اضغط مرتين على Photo Booth.bat. لو ظهرت رسالة حماية: More info ثم Run anyway.\r\n' > "$dir/READ ME FIRST.txt"
  rm -f "$DIST/Photo-Booth-Windows.zip"
  (cd "$WORK/win" && zip -qr "$DIST/Photo-Booth-Windows.zip" "Photo Booth")
  rm -rf "$WORK/win"
  ls -lh "$DIST/Photo-Booth-Windows.zip"
}

case "${1:-all}" in
  mac-arm) build_mac arm ;;
  mac-intel) build_mac intel ;;
  windows) build_windows ;;
  all) build_mac arm; build_windows ;;                       # Intel Macs are no longer released (ask for: mac-intel)
  *) echo "usage: $0 [all|mac-arm|mac-intel|windows]"; exit 1 ;;
esac
rm -rf "$WORK"
