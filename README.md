# Photo Booth 📸

A browser photo booth controlled with hand gestures — no buttons needed.

- 👌 **OK sign** (hold half a second) → 3-2-1 countdown → photo
- ⏎ **Enter** → same thing
- 👎 **Thumbs down** (hold half a second) → delete the last photo
- Every photo is a portrait card: your camera shows through a ready-made frame (`frame-default.png`) on a soft shadowed surface. Without a frame it falls back to the logos + a date/time ribbon
- A photo board shows everything taken; click a photo to open or download it
- **Saved photos** sit on white paper with a soft shadow around the frame; the settings offer light grey or light blue paper if a frame has white snow on its edge.
- **Live collage tile**: pick a style in "مربع الكولاج" above the board and a second big tile shows that collage, redrawn after every photo (in the tree, new photos fly into place and the others glide).
- **Tree video** (🎬 in the collage window, with the tree style): the photos fly in one by one and each grows its branches and lights, with the camera close to the places being filled, the last one (number 1 of "top of the tree") lands slowly over a view of the three highest rows and the star shines above it, then the view opens to the whole tree, then the greeting and the logo. Records an MP4/WebM with a Christmas song (the apps include one; from source, without `christmas-music.mp3`, synthesized Jingle Bells play), your own audio/video file, or no sound
- **The tree grows with the photos**: one photo is one tier, more photos add tiers, and it always takes as much of the poster as it can
- **Top of the tree**: in the collage window, "⭐ مين فوق الشجرة" picks which photos sit at the top, in the order tapped (kept after a page refresh).
- **Collage** (🎨 on the board) builds one big poster of all photos, from a handful up to 500+. Styles are switched inside the collage window: scrapbook, tidy wall, one featured piece (the logo or any photo), clothesline (with the logo in the middle too), logo grid, rows, and a **🎄 Christmas tree poster** (every photo in the booth frame stacked as a tree, gold star and pot, "Merry Christmas" greeting, logo top-right with a size slider and an optional white circle, meeting name from the settings). The logo in the middle can be turned off and sized (1 / 4 / 6 / 9 / 16 / 24 photos; the 6 and 24 sizes are square). The poster can be shaped for a Facebook post (4:5), square, wide (1.91:1) or a story (9:16)
- **Add photos from this computer:** 📤 puts picked photos into the frame like a shot; 📥 adds finished cards as they are; or just drop files on the board
- **Share** 📤 opens the system share sheet (AirDrop, Nearby Share, apps) where the browser supports it (https or localhost)
- **Split cards:** The little layout buttons under the card (also on the phone page, or ⚙️) put 2, 3 or 4 shots in one card (3 can be stacked, or have its top or bottom row split in two; 4 is a 2×2 grid). Each shot gets its own 3-2-1 (with the ⏱ toggle off, each press takes just one shot, and the last one saves the card), and the finished card is saved as one photo. Photos from the phone's own camera app fill the cells one by one
- The phone page has a ⏱ toggle: on = 3-2-1 before each shot, off = it shoots at once. The split choice and the toggle sit under the card and on the phone page, and stay in sync (hand gestures always count down)
- **Promo on the find page:** ⭐ on an enlarged photo adds it to a promo shown by the logos on `find.html` (4 animated styles, chosen in ⚙️). Nothing is picked = the page looks as before
- The find page and the photo page have a QR / copy-link / share block to pass the find link on, and buttons give tap feedback even when the tap is cancelled
- 👎 deleting by gesture can be turned off in ⚙️, and locks itself a minute after the last photo
- Photos are kept in the browser (they survive a refresh) and can be copied automatically into a folder (Chrome/Edge)

Hand tracking uses [MediaPipe](https://developers.google.com/mediapipe) from a CDN, so the first load needs internet.

## Two ways to use it

### 1. Online — nothing to install
Just open the GitHub Pages site. Camera, frame, board, collage, folder copy all work. You can also use a phone as the camera **without any server**:

1. Start the booth camera, then ⚙️ ← 🎮 ← **📱 كاميرا الموبايل (QR)**.
2. Scan the QR with the phone (same Wi-Fi, phone needs internet to open the page), tap **ابدأ**, allow the camera.
3. The phone shows a QR: hold it 20–30 cm in front of the laptop webcam. Done — the phone is now a camera, with a **📸 صوّر** button.

### 2. Optional standalone app — nothing to install, works offline
Download from the [Releases](../../releases/latest) page and open it (the apps include everything, even Node.js and the hand-tracking files):

| Computer | File | How to open |
|---|---|---|
| Mac (Apple chip: M1/M2/M3/M4) | `Photo-Booth-Mac-AppleSilicon.zip` | unzip, double-click **Photo Booth** |

| Windows | `Photo-Booth-Windows.zip` | unzip, double-click **Photo Booth.bat** |

The first time, the system warns that the app is from an unknown developer (it is not code-signed): on Mac right-click the app → **Open** → Open (or System Settings → Privacy & Security → *Open Anyway*); on Windows *More info* → **Run anyway**. Then your browser opens the booth by itself. To stop it: quit the app from the Dock (Mac) or close the black window (Windows). Allow incoming connections if the firewall asks (needed for phones on the Wi-Fi).

The app adds:

- **Give people their photo by QR:** click a photo to enlarge it, and a **QR appears beside it**. The person joins the booth's Wi-Fi, scans it, and their photo opens with a save button. Nothing needs internet.
  - The link has 20 random characters (it cannot be guessed) and nothing lists the photos. Wrong links are rate-limited per device.
  - Only the booth page on that computer can add or delete photos. Links expire after 6 hours (`SHARE_MINUTES=60` to change it). Deleting a photo also deletes its shared file.
  - An open Wi-Fi is not encrypted; use a Wi-Fi password (shared as a QR) if that matters.
- **Find your photo by selfie 🔎:** with the app/server running, every photo is also fingerprinted (the same face models as the Together 11 gallery: Human + ArcFace MobileFaceNet, 512 numbers per face, loaded from the laptop, no internet). In ⚙️ → 💾 there is a **QR for `find.html`**. A visitor scans it on the booth's Wi-Fi, takes a selfie (or picks a photo), and gets the photos that show their face, with an arrow on their face and a save button.
  - **Download all:** the results page has a ⬇️ button that saves every matched photo at once (the phone's share sheet, so they land in the gallery) and a 🗜️ button that gives them as one ZIP file.
  - The selfie is turned into numbers **on the phone**; only those numbers go to the laptop (never the picture) and they are not stored. Searches are rate-limited per device.
  - The phone downloads the face model (about 28 MB) from the laptop the first time. Needs a phone with WebAssembly SIMD (any recent Android/iPhone).
  - Photos taken before this feature are fingerprinted when the booth opens (⚙️ → 💾 → *فهرس الصور من الأول* does it again).
  - The face models are InsightFace/ArcFace weights (non-commercial research licence) and Human (MIT).
- **Full quality phone photos:** the live video from a phone is only for show. At the moment of the shot the phone's own camera takes the photo (up to 12 MP on Android Chrome; a clean camera frame where the browser has no photo mode) and uploads it, trying again until the booth confirms it. A waiting tile holds its place on the board. Can be switched off in the settings.
- **Android camera app:** shoot with the phone's normal camera and every new photo lands on the board by itself, in the frame. In the phone window choose "تطبيق أندرويد", scan the QR, install once (`app/booth-camera.apk`), press start. The notification has pause and stop buttons, and the app also stops by itself: when the booth presses "إنهاء التصوير", when the booth is closed, or after half an hour without photos (it asks first). Only camera photos taken while it is on are sent. A "delete the booth's photos" button moves the phone's copies to the trash (Android asks first): only photos this app sent and the booth confirmed it stored. "Automatic deletion" does the same by itself after each upload (off by default; needs Android's "all files access", Android 11+). An optional floating circle over the camera shows the last uploaded photo, how many are waiting and lost connections: tap = reconnect, long press = pause, drop it on the ✕ = finish. When the phone finishes processing a photo later (some do it only when the gallery is opened), the better version takes the place of the first one in the same card.
- **Empty frame = QR:** while the camera is off, the frame on the big screen shows the "find your photos" QR. The **🔳 اعرض الـ QR** button at the top shows it while the camera is running too; hand gestures pause meanwhile, and a countdown brings the camera back until the photo is taken.
- **Phone camera, faster pairing:** a single QR (instead of two). The phone shows a one-time certificate warning because the app makes its own certificate: *Advanced → continue*. If the laptop moves to another network, the QR codes update by themselves (or press **🔄 تحديث الشبكة** under the QR); scan again.
- **Up to 3 phones at once:** in the phone dialog (fast mode) pick *موبايل ١ / ٢ / ٣* and scan that number's QR. Phone 1 is the live camera shown on the booth as before; phones 2 and 3 are extra shooters: each has its own 📸 button and countdown, and makes its own finished card (tagged م٢ / م٣ on the board), so several people can be photographed at the same time and everything lands on the same laptop
- **With 2+ phones connected the hand gestures switch off by themselves** (so a hand in one phone can't shoot or delete someone else's photo) and come back when only one phone is left.
- **Phone = camera app:** full-screen preview (the selfie camera is mirrored like a mirror), a big round shutter, flip, lens, ⏱ and split chips on top, and a thumbnail of the last photo. Tap it to open **صوري**: every photo that phone shot, enlarge, swipe, and 🗑 delete (it deletes from the booth too; a phone can only delete its own photos). Cards are tagged م1 / م2 / م3 on the board.
- **Phone's own camera app (best quality):** on the phone page there is **📷 صوّر بكاميرا الموبايل الأصلية**. It opens the normal camera app (portrait mode, HDR…), and the photo is sent over the Wi-Fi to the booth, which puts it in the frame and on the board. Works without the certificate warning. You can keep the laptop webcam running as a live preview (untick *تفعيل الإيماءات* for preview only) while the phone takes the real shots. Don't use the same phone as the live camera at the same time: Android pauses it while its camera app is open.
- **No internet needed** once the app is on the laptop: hand tracking and the QR libraries are bundled.

Guest/venue Wi-Fi that blocks devices from seeing each other will not work; use a normal router or a phone hotspot.
Photos taken in the app are stored in the browser; shared copies and the certificate live in `~/Library/Application Support/Photo Booth` (Mac) or the `data` folder next to the `.bat` (Windows).

## Reuse it for another event

Edit [`config.js`](config.js): title, accent colour, the frame file and logo file names (put your files next to it). The whole page is coloured from the accent colour.

Frames: a PNG with a **transparent or white window in the middle**, ratio 2:3 (e.g. 1200×1800). Set `frame: ""` to use the logos instead.
Frames, logos and the page colour (taken from a logo or from the frame) can also be changed live from the ⚙️ settings panel — uploads are remembered in the browser.

The IT Team logo at the top-left is intentionally fixed.

## Run from the source / build the apps

```bash
node lan-server.js      # full local server (open http://localhost:8765)
# or just a static server for the booth alone:
python3 -m http.server 8765

bash tools/package.sh   # builds dist/Photo-Booth-Mac-*.zip and dist/Photo-Booth-Windows.zip (downloads Node.js, checks its SHA-256)
```

The camera needs `https://` or `localhost`.
