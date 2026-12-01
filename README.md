# Photo Booth 📸

A browser photo booth controlled with hand gestures — no buttons needed.

- 👌 **OK sign** (hold half a second) → 3-2-1 countdown → photo
- ⏎ **Enter** → same thing
- 👎 **Thumbs down** (hold half a second) → delete the last photo
- Every photo is a portrait card: your camera shows through a ready-made frame (`frame-default.png`) on a soft shadowed surface. Without a frame it falls back to the logos + a date/time ribbon
- A photo board shows everything taken; click a photo to open or download it
- **Collage** buttons build one big poster of all photos (with or without a logo in the middle)
- Photos are kept in the browser (they survive a refresh) and can be copied automatically into a folder (Chrome/Edge)

Hand tracking uses [MediaPipe](https://developers.google.com/mediapipe) from a CDN, so the first load needs internet.

## Two ways to use it

### 1. Online — nothing to install
Just open the GitHub Pages site. Camera, frame, board, collage, folder copy all work. You can also use a phone as the camera **without any server**:

1. Start the booth camera, then ⚙️ ← 🎮 ← **📱 كاميرا الموبايل (QR)**.
2. Scan the QR with the phone (same Wi-Fi, phone needs internet to open the page), tap **ابدأ**, allow the camera.
3. The phone shows a QR: hold it 20–30 cm in front of the laptop webcam. Done — the phone is now a camera, with a **📸 صوّر** button.

### 2. Optional local server — for photo sharing and offline events
Download **photo-booth-local.zip** from the [Releases](../../releases/latest) page, unzip, and double-click:

- **Mac:** `Start Photo Booth.command`
- **Windows:** `Start Photo Booth.bat`

It needs [Node.js](https://nodejs.org) (LTS) once. It opens the booth at `http://localhost:8765` and adds:

- **Give people their photo by QR:** click a photo to enlarge it, and a **QR appears beside it**. The person joins the booth's Wi-Fi, scans it, and their photo opens with a save button. Nothing needs internet.
  - The link has 20 random characters (it cannot be guessed) and nothing lists the photos. Wrong links are rate-limited per device.
  - Only the booth page on that computer can add or delete photos. Links expire after 6 hours (`SHARE_MINUTES=60 node lan-server.js` to change it). Deleting a photo also deletes its shared file (stored in `shared/`).
  - An open Wi-Fi is not encrypted; use a Wi-Fi password (shared as a QR) if that matters.
- **Phone camera, faster pairing:** a single QR (instead of two). The phone shows a one-time certificate warning because the server makes its own certificate: *Advanced → continue*.
- Works with no internet at all if the laptop and phones are on the same router.

Open the booth from `http://localhost:8765` (not from the IP address) so the server accepts the photos.
macOS may ask to allow incoming connections for Node — choose **Allow**. Guest Wi-Fi that blocks devices from seeing each other will not work; use a normal router or a phone hotspot.
On Windows the phone-camera pairing over the local server needs `openssl` (included with Git for Windows); photo sharing by QR works without it.

## Reuse it for another event

Edit [`config.js`](config.js): title, accent colour, the frame file and logo file names (put your files next to it). The whole page is coloured from the accent colour.

Frames: a PNG with a **transparent or white window in the middle**, ratio 2:3 (e.g. 1200×1800). Set `frame: ""` to use the logos instead.
Frames, logos and the page colour (taken from a logo or from the frame) can also be changed live from the ⚙️ settings panel — uploads are remembered in the browser.

The IT Team logo at the top-left is intentionally fixed.

## Run from the source

```bash
node lan-server.js      # full local server (open http://localhost:8765)
# or just a static server for the booth alone:
python3 -m http.server 8765
```

The camera needs `https://` or `localhost`.
