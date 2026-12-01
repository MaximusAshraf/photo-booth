#!/bin/bash
# Double-click to start the booth: local server + phone-camera support, then open the page.
cd "$(dirname "$0")"
( sleep 1.5; open "http://localhost:8765" ) &
node lan-server.js
