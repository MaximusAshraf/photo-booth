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

## Run locally

```bash
python3 -m http.server 8765
# open http://localhost:8765
```

The camera needs `https://` or `localhost`.
