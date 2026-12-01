#!/bin/bash
# Double-click to start the optional local server (phone camera over Wi-Fi + sharing photos by QR), then open the booth.
cd "$(dirname "$0")"
if ! command -v node >/dev/null 2>&1; then
  osascript -e 'display dialog "Node.js is not installed. Install it from nodejs.org (the LTS version), then double-click this file again." buttons {"Open nodejs.org","Cancel"} default button 1' >/dev/null 2>&1 && open "https://nodejs.org"
  exit 1
fi
( sleep 1.5; open "http://localhost:8765" ) &
node lan-server.js
