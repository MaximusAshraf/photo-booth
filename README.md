# Photo Booth 📸

A browser photo booth that takes your picture with hand gestures — no buttons needed.

- 👌 **OK sign** (hold half a second) → 3-2-1 countdown → photo
- ⏎ **Enter** → same thing
- 👎 **Thumbs down** (hold half a second) → delete the last photo
- Every photo is a portrait card: your camera shows through a ready-made frame (`frame-default.png`), on a soft shadowed surface. Without a frame it falls back to the committee logos + a date/time ribbon
- A photo board shows everything taken; click a photo to open or download it
- **Collage** button builds one big poster of all photos with a logo in the middle

Everything runs locally in the browser (camera frames never leave your device).
Hand tracking uses [MediaPipe](https://developers.google.com/mediapipe) loaded from a CDN, so the first load needs internet.

## Reuse it for another event

Edit [`config.js`](config.js): title, accent colour, the frame file and logo file names (put your files next to it). The whole page is coloured from the accent colour.

Frames: a PNG with a **transparent or white window in the middle**, ratio 2:3 (e.g. 1200×1800). Set `frame: ""` to use the logos instead.
Frames, logos and the page colour (taken from a logo or from the frame) can also be changed live from the ⚙️ settings panel — uploads are remembered in the browser.

The IT Team logo at the top-left is intentionally fixed.

## Use your phone as the camera (over the Wi-Fi, nothing to install)

1. Start the local server (double-click **Start Photo Booth.command**, or run `node lan-server.js`). It needs [Node.js](https://nodejs.org).
2. Open `http://localhost:8765` on the Mac, then ⚙️ ← 🎮 ← **📱 كاميرا الموبايل (QR)**.
3. Scan the QR with the phone (same Wi-Fi). The phone browser shows a one-time certificate warning (the server makes its own certificate): *Advanced → continue*. Tap **ابدأ البث** and allow the camera.
4. The phone appears in the camera list and the booth switches to it automatically.

The video goes straight from the phone to the Mac (WebRTC). The server only relays the small "hello" messages, and nothing leaves your network.
Phones need `https` for the camera, which is why the server also listens on `https://<mac-ip>:8443`. The first time, macOS may ask to allow incoming connections for Node — choose **Allow**.
Guest/venue Wi-Fi that blocks devices from seeing each other will not work; use a normal router or your phone's hotspot.
This only works with `lan-server.js` running (not on GitHub Pages).

## Use your phone as the camera WITHOUT any server (two QR codes)

Works from the GitHub page itself (or from `localhost`). Nothing to install on the phone or the laptop.

1. Start the booth camera (**شغّل الكاميرا**), then ⚙️ ← 🎮 ← **📱 كاميرا الموبايل (QR)**.
2. Scan the QR on the screen with the phone's camera and open the link (phone and laptop on the same Wi-Fi; the phone needs internet to load the page).
3. Tap **ابدأ** on the phone and allow the camera.
4. The phone now shows a **QR**: hold it about 20–30 cm in front of the laptop's webcam until the booth picks it up.
5. Done — the phone becomes a camera in the booth, with a **📸 صوّر** button on the phone.

Under the hood this is WebRTC. The two QR codes only carry the little the other side cannot guess (ICE login, certificate fingerprint, addresses), so they stay small and scannable.

## Run locally

```bash
node lan-server.js
# open http://localhost:8765
```

(`python3 -m http.server 8765` also works for the booth alone, without the phone camera.)

The camera needs `https://` or `localhost`.
